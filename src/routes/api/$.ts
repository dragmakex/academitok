/**
 * Pattern: Layer Composition + ManagedRuntime + Middleware
 * Purpose: Effect runtime integration for TanStack Start with HMR-safe disposal,
 * Layer memoization, signal handling, and RPC middleware
 * See: docs/architecture/effect-simple-made-easy-mapping.md
 */

import { DomainRpc, RpcRateLimit } from "@/api/domain-rpc"
import { pingReaderStateRepository } from "@/db/reader-state-repository"
import { AuthLive } from "@/features/auth/application"
import {
  getPaperBibtex,
  getSavedBibtex,
  PapersApplicationLive,
} from "@/features/papers/application"
import { ObservabilityLive } from "@/lib/observability"
import {
  initPyroscopeServer,
  shutdownPyroscopeServer,
} from "@/lib/pyroscope-server"
import { ReaderId, readerIdFromCookieHeader } from "@/lib/reader-id"
import { SentryLive } from "@/lib/sentry-effect"
import { initServer } from "@/lib/server-init"
import { createFileRoute } from "@tanstack/react-router"
import type { Cause } from "effect/Cause"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import {
  Headers,
  HttpRouter,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http"
import * as Layer from "effect/Layer"
import * as Logger from "effect/Logger"
import * as ManagedRuntime from "effect/ManagedRuntime"
import * as Option from "effect/Option"
import { RpcMiddleware, RpcSerialization, RpcServer } from "effect/rpc"
import { createPaperRpcHandlers } from "./-lib/papers-rpc-live"
import {
  rateLimited,
  RateLimiterLive,
  RpcRateLimitLive,
} from "./-lib/rate-limit"

/**
 * RPC logging middleware - logs errors for failed RPC requests.
 * Exported for testing.
 */
export class RpcLogger
  extends RpcMiddleware.Service<RpcLogger>()("RpcLogger")
{}

type RpcMiddlewareOptions = Parameters<RpcMiddleware.Any>[1]

/**
 * RPC logger handler implementation.
 * Exported for testing.
 *
 * @param opts - The options for the RPC logger handler.
 * @param opts.effect - The effect to execute.
 * @param opts.rpc - The RPC request metadata.
 * @param opts.rpc._tag - The RPC method tag.
 * @param opts.client - The client metadata.
 * @param opts.client.id - The client identifier.
 * @returns An Effect that yields the Exit result after logging any errors.
 */
export const createRpcLoggerHandler = <A, E>(
  opts: {
    effect: Effect.Effect<A, E>
    rpc: { readonly _tag: string }
    client: { readonly id: string }
  },
): Effect.Effect<Exit.Exit<A, E>, never, never> => {
  const exited = Effect.exit(opts.effect)

  return Effect.flatMap(exited, (exit) =>
    Exit.match(exit, {
      onSuccess: () => Effect.succeed(exit),
      onFailure: (cause: Cause<E>) =>
        Effect.logError(`RPC request failed: ${opts.rpc._tag}`, cause).pipe(
          Effect.annotateLogs({
            "rpc.method": opts.rpc._tag,
            "rpc.clientId": opts.client.id,
          }),
          Effect.map(() => exit),
        ),
    }))
}

/**
 * RPC logger middleware handler that wraps the next effect with logging.
 * Returns the original result or re-raises the error after logging.
 *
 * @param effect - The effect to execute.
 * @param opts - The options for the RPC logger middleware.
 * @param opts.rpc - The RPC request metadata.
 * @param opts.rpc._tag - The RPC method tag.
 * @param opts.client - The client metadata.
 * @param opts.client.id - The client identifier.
 * @returns An Effect that yields the result or fails with the original error.
 */
const rpcLoggerMiddleware = <A, E>(
  effect: Effect.Effect<A, E>,
  opts: RpcMiddlewareOptions,
): Effect.Effect<A, E, never> => {
  const exited = Effect.exit(effect)

  return Effect.flatMap(exited, (exit) =>
    Exit.match(exit, {
      onSuccess: (value) => Effect.succeed(value),
      onFailure: (cause: Cause<E>) =>
        Effect.logError(`RPC request failed: ${opts.rpc._tag}`, cause).pipe(
          Effect.annotateLogs({
            "rpc.method": opts.rpc._tag,
            "rpc.clientId": opts.client.id,
          }),
          Effect.flatMap(() => Effect.failCause(cause)),
        ),
    }))
}

export const RpcLoggerLive = Layer.succeed(
  RpcLogger,
  RpcLogger.of(rpcLoggerMiddleware),
)

/**
 * RPC reader-identity middleware - resolves the anonymous reader from the
 * request cookie so every handler is scoped to one visitor (SPEC 17.1).
 */
import {
  RpcReaderId,
  RpcReaderIdLive,
  withReaderCookie,
} from "./-lib/reader-identity"

/**
 * Router layers - exported for testing.
 *
 * The middleware added last runs first: the request ceiling (SPEC §9) stands
 * outside the others, so a refused call costs no reader lookup and is not
 * logged as a failure.
 */
const DomainRpcWithMiddleware = DomainRpc
  .middleware(RpcLogger)
  .middleware(RpcReaderId)
  .middleware(RpcRateLimit)

const DomainRpcLive = DomainRpcWithMiddleware
  .toLayer(
    createPaperRpcHandlers,
  )
  .pipe(
    Layer.provide(PapersApplicationLive),
  )

export const RpcRouter = RpcServer
  .layer(DomainRpcWithMiddleware, {
    spanPrefix: "rpc",
    disableFatalDefects: true,
  })
  .pipe(
    Layer.provide(DomainRpcLive),
    Layer.provide(RpcLoggerLive),
    Layer.provide(RpcReaderIdLive),
    Layer.provide(RpcRateLimitLive),
    Layer.provide(
      RpcServer.layerProtocolHttp({ path: "/api/rpc" }).pipe(
        Layer.provide(RpcSerialization.layerNdjson),
      ),
    ),
  )

export const HealthRoute = HttpRouter.add(
  "GET",
  "/api/health",
  Effect.succeed(HttpServerResponse.text("OK")),
)

export const ReadyRoute = HttpRouter.add(
  "GET",
  "/api/ready",
  pingReaderStateRepository.pipe(
    Effect.map(() => HttpServerResponse.text("OK")),
    Effect.catchDefect(() =>
      Effect.succeed(HttpServerResponse.empty({ status: 503 }))
    ),
  ),
)

/** Attachment name for the saved-collection BibTeX export (SPEC §14). */
export const savedBibtexFilename = "academitok-saved.bib"

/**
 * Answers the saved collection as a BibTeX attachment for one reader.
 * @param request - Incoming HTTP request carrying the reader cookie.
 * @returns BibTeX attachment response; empty body when nothing is saved.
 */
export const savedBibtexHandler = (
  request: HttpServerRequest.HttpServerRequest,
) =>
  getSavedBibtex.pipe(
    Effect.provideService(
      ReaderId,
      readerIdFromCookieHeader(
        Option.getOrUndefined(Headers.get(request.headers, "cookie")),
      ),
    ),
    Effect.map((bib) =>
      HttpServerResponse.text(bib, {
        contentType: "application/x-bibtex; charset=utf-8",
        headers: {
          "content-disposition":
            `attachment; filename="${savedBibtexFilename}"`,
        },
      })
    ),
  )

export const SavedBibtexRoute = HttpRouter
  .add(
    "GET",
    "/api/saved.bib",
    rateLimited(savedBibtexHandler),
  )
  .pipe(Layer.provideMerge(RateLimiterLive))

/** Attachment name for a single clipping's BibTeX export (SPEC §14). */
export const paperBibtexFilename = "academitok-clipping.bib"

/**
 * Answers one clipping as a BibTeX attachment, whichever reader asks.
 * @param request - Incoming HTTP request carrying the `id` search parameter.
 * @returns BibTeX attachment response; 404 with an empty body when unknown.
 */
export const paperBibtexHandler = (
  request: HttpServerRequest.HttpServerRequest,
) => {
  const id = Option.match(HttpServerRequest.toURL(request), {
    onNone: () => null,
    onSome: (url) => url.searchParams.get("id"),
  })
  if (id === null || id === "") {
    return Effect.succeed(HttpServerResponse.empty({ status: 404 }))
  }

  return getPaperBibtex(id).pipe(
    Effect.map((bib) =>
      bib === ""
        ? HttpServerResponse.empty({ status: 404 })
        : HttpServerResponse.text(bib, {
          contentType: "application/x-bibtex; charset=utf-8",
          headers: {
            "content-disposition":
              `attachment; filename="${paperBibtexFilename}"`,
          },
        })
    ),
  )
}

export const PaperBibtexRoute = HttpRouter
  .add(
    "GET",
    "/api/paper.bib",
    rateLimited(paperBibtexHandler),
  )
  .pipe(Layer.provideMerge(RateLimiterLive))

/**
 * Development console logger — provides pretty console output alongside OTLP.
 * In production, only OTLP logs are emitted (ObservabilityLive replaces the
 * default logger).
 */
const DevConsoleLive = process.env.NODE_ENV === "development"
  ? Logger.layer([Logger.consolePretty()], { mergeWithExisting: true })
  : Layer.empty

const ObservabilityRuntimeLive = Layer.orDie(ObservabilityLive)

/**
 * Server runtime composition — Sentry + OTEL + Console.
 *
 * **Sentry** (@sentry/effect): Errors and distributed traces to Sentry backend.
 * **OTEL** (ObservabilityLive): Traces to Tempo, Logs to Loki (Grafana stack).
 *
 * These are complementary — Sentry captures errors with rich context for
 * debugging, while OTEL provides full observability in Grafana dashboards.
 *
 * Pattern: Layer.provideMerge — merges multiple service layers into runtime.
 */
export const ServerRuntimeLive = Layer
  .mergeAll(PapersApplicationLive, AuthLive)
  .pipe(Layer.provideMerge(ObservabilityRuntimeLive))
  .pipe(Layer.provideMerge(SentryLive))
  .pipe(Layer.provideMerge(DevConsoleLive))

export const AllRoutes = Layer
  .mergeAll(
    RpcRouter,
    HealthRoute,
    ReadyRoute,
    SavedBibtexRoute,
    PaperBibtexRoute,
  )
  .pipe(Layer.provideMerge(ServerRuntimeLive))

const memoMap = Layer.makeMemoMapUnsafe()

const globalHmr = globalThis as unknown as {
  __EFFECT_DISPOSE__?: () => Promise<void>
  __EFFECT_PROCESS_SHUTDOWN__?: {
    readonly sigintHandler: () => void
    readonly sigtermHandler: () => void
  }
}
if (globalHmr.__EFFECT_DISPOSE__) {
  await globalHmr.__EFFECT_DISPOSE__()
  delete globalHmr.__EFFECT_DISPOSE__
}

initServer()
await initPyroscopeServer()

const { dispose, handler } = HttpRouter.toWebHandler(AllRoutes, {
  memoMap,
})
const rpcHandler = withReaderCookie((request) => handler(request))
// Only the RPC endpoint acts for a reader; health checks and exports that
// anyone may fetch are answered without handing out an identity.
const effectHandler = ({ request }: { request: Request }) =>
  new URL(request.url).pathname === "/api/rpc"
    ? rpcHandler(request)
    : handler(request)

// ManagedRuntime for use in loaders/server functions
export const serverRuntime = ManagedRuntime.make(ServerRuntimeLive, {
  memoMap,
})

let cleanupPromise: Promise<void> | undefined

const cleanupServerResources = async () => {
  if (cleanupPromise) {
    return cleanupPromise
  }

  cleanupPromise = (async () => {
    await shutdownPyroscopeServer()
    await dispose()
    await serverRuntime.dispose()
  })()

  return cleanupPromise
}

if (!globalHmr.__EFFECT_PROCESS_SHUTDOWN__) {
  const handleProcessShutdown = () => {
    void cleanupServerResources().finally(() => {
      process.exit(0)
    })
  }

  globalHmr.__EFFECT_PROCESS_SHUTDOWN__ = {
    sigintHandler: handleProcessShutdown,
    sigtermHandler: handleProcessShutdown,
  }

  process.once("SIGINT", handleProcessShutdown)
  process.once("SIGTERM", handleProcessShutdown)
}

globalHmr.__EFFECT_DISPOSE__ = async () => {
  if (globalHmr.__EFFECT_PROCESS_SHUTDOWN__) {
    process.off("SIGINT", globalHmr.__EFFECT_PROCESS_SHUTDOWN__.sigintHandler)
    process.off("SIGTERM", globalHmr.__EFFECT_PROCESS_SHUTDOWN__.sigtermHandler)
    delete globalHmr.__EFFECT_PROCESS_SHUTDOWN__
  }

  await cleanupServerResources()
}

export const Route = createFileRoute("/api/$")({
  server: {
    handlers: {
      GET: effectHandler,
      POST: effectHandler,
      PUT: effectHandler,
      PATCH: effectHandler,
      DELETE: effectHandler,
      OPTIONS: effectHandler,
    },
  },
})
