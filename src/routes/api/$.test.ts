import { ApiClient } from "@/api/api-client"
import { RateLimited } from "@/api/rate-limit-schema"
import { curatedPapers } from "@/data/papers"
import { ReaderStateRepository } from "@/db/reader-state-repository"
import {
  getPaperFeedSnapshot,
  PapersApplicationLive,
} from "@/features/papers/application"
import { formatBibtex } from "@/features/papers/citation"
import { rateLimits } from "@/lib/rate-limit"
import { defaultReaderId, ReaderId, readerIdCookieName } from "@/lib/reader-id"
import { expect, it } from "@effect/vitest"
import * as Clock from "effect/Clock"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import { FetchHttpClient, HttpRouter } from "effect/http"
import * as Layer from "effect/Layer"
import { RpcClient, RpcSerialization } from "effect/rpc"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { vi } from "vitest"
import {
  AllRoutes,
  createRpcLoggerHandler,
  HealthRoute,
  paperBibtexFilename,
  PaperBibtexRoute,
  Route,
  RpcLogger,
  RpcLoggerLive,
  RpcRouter,
  savedBibtexFilename,
  SavedBibtexRoute,
  serverRuntime,
  ServerRuntimeLive,
} from "./$.ts"

/**
 * Tests for the API router module.
 *
 * This module contains layer definitions and router setup for the API.
 * We test the exported functions and verify the layers are correctly constructed.
 */

it.effect("createRpcLoggerHandler - returns success exit on success", () =>
  Effect.gen(function*() {
    const successEffect = Effect.succeed("test-result")
    const result = yield* createRpcLoggerHandler({
      effect: successEffect,
      rpc: { _tag: "test_rpc" },
      client: { id: "test-client-123" },
    })

    expect(Exit.isSuccess(result)).toBe(true)
    if (Exit.isSuccess(result)) {
      expect(result.value).toBe("test-result")
    }
  }))

it.effect("createRpcLoggerHandler - returns failure exit on failure", () =>
  Effect.gen(function*() {
    const failureEffect = Effect.fail("test-error" as const)
    const result = yield* createRpcLoggerHandler({
      effect: failureEffect,
      rpc: { _tag: "failing_rpc" },
      client: { id: "test-client-456" },
    })

    expect(Exit.isFailure(result)).toBe(true)
  }))

it.effect("RpcLogger - is defined", () =>
  Effect.sync(() => {
    expect(RpcLogger).toBeDefined()
  }))

it.effect("RpcLoggerLive - layer is defined", () =>
  Effect.sync(() => {
    expect(RpcLoggerLive).toBeDefined()
  }))

it.effect("RpcRouter - layer is defined", () =>
  Effect.sync(() => {
    expect(RpcRouter).toBeDefined()
  }))

it.effect("HealthRoute - layer is defined", () =>
  Effect.sync(() => {
    expect(HealthRoute).toBeDefined()
  }))

it.effect("AllRoutes - layer is defined", () =>
  Effect.sync(() => {
    expect(AllRoutes).toBeDefined()
  }))

it.effect("SavedBibtexRoute - layer is defined", () =>
  Effect.sync(() => {
    expect(SavedBibtexRoute).toBeDefined()
  }))

it.effect("PaperBibtexRoute - layer is defined", () =>
  Effect.sync(() => {
    expect(PaperBibtexRoute).toBeDefined()
  }))

it.effect("Route - is defined with handlers", () =>
  Effect.sync(() => {
    expect(Route).toBeDefined()
  }))

it.effect("serverRuntime - is defined", () =>
  Effect.sync(() => {
    expect(serverRuntime).toBeDefined()
  }))

it.effect("ServerRuntimeLive - is defined", () =>
  Effect.sync(() => {
    expect(ServerRuntimeLive).toBeDefined()
  }))

const readerId = "bib-reader-0001"

/**
 * Boots the saved-BibTeX route on a temporary reader database.
 * @param dataDir - PGlite directory for the reader state.
 * @returns Web request handler for the route layer.
 */
const bibHandler = (dataDir: string) =>
  HttpRouter.toWebHandler(
    SavedBibtexRoute.pipe(
      Layer.provideMerge(PapersApplicationLive),
      Layer.provide(
        ConfigProvider.layer(
          ConfigProvider.fromEnv({
            env: { PGLITE_READER_STATE_DIR: dataDir },
          }),
        ),
      ),
    ),
  )

// Offline stub walks the source guard ladder (1s + 2s) before the fallback.
it("serves the saved collection as a BibTeX attachment", {
  timeout: 15_000,
}, async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "academitok-bib-route-"))
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")))
  const targets = curatedPapers.slice(0, 3)
  let files: ReturnType<typeof bibHandler> | undefined

  try {
    await Effect.runPromise(
      Effect
        .gen(function*() {
          const repository = yield* ReaderStateRepository
          yield* repository.onboard({
            keptPaperIds: [],
            rejectedPaperIds: [],
            skipped: true,
          })
          yield* getPaperFeedSnapshot({
            query: { topics: [], tags: [], sort: "recommended" },
            cursor: null,
            sessionId: "bib-route",
          })
          for (const paper of targets) {
            yield* repository.react({ paperId: paper.id, kind: "bookmark" })
          }
        })
        .pipe(
          Effect.provideService(ReaderId, readerId),
          Effect.provide(PapersApplicationLive),
          Effect.provide(
            ConfigProvider.layer(
              ConfigProvider.fromEnv({
                env: { PGLITE_READER_STATE_DIR: dataDir },
              }),
            ),
          ),
          Effect.scoped,
        ),
    )

    files = bibHandler(dataDir)
    const handler = files.handler
    const request = (cookie: string | undefined) =>
      handler(
        new Request("http://localhost/api/saved.bib", {
          headers: cookie === undefined ? {} : { cookie },
        }),
      )

    const cookie = `${readerIdCookieName}=${readerId}`
    const first = await request(cookie)
    const body = await first.text()
    const second = await request(cookie)
    const anonymous = await request(undefined)

    expect(first.status).toBe(200)
    expect(first.headers.get("content-type")).toBe(
      "application/x-bibtex; charset=utf-8",
    )
    expect(first.headers.get("content-disposition")).toBe(
      `attachment; filename="${savedBibtexFilename}"`,
    )
    expect(body.split("\n\n")).toHaveLength(3)
    expect(body.match(/@article/g)).toHaveLength(3)
    expect(await second.text()).toBe(body)
    expect(anonymous.status).toBe(200)
    expect(await anonymous.text()).toBe("")
    expect(defaultReaderId).toBe("singleton")
  } finally {
    vi.unstubAllGlobals()
    await files?.dispose()
    await rm(dataDir, { recursive: true, force: true })
  }
})

/**
 * Boots the single-clipping BibTeX route on a temporary reader database.
 * @param dataDir - PGlite directory for the reader state.
 * @returns Web request handler for the route layer.
 */
const paperBibHandler = (dataDir: string) =>
  HttpRouter.toWebHandler(
    PaperBibtexRoute.pipe(
      Layer.provideMerge(PapersApplicationLive),
      Layer.provide(
        ConfigProvider.layer(
          ConfigProvider.fromEnv({
            env: { PGLITE_READER_STATE_DIR: dataDir },
          }),
        ),
      ),
    ),
  )

it("serves one clipping as a BibTeX attachment", {
  timeout: 15_000,
}, async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "academitok-paper-bib-"))
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")))
  const paper = curatedPapers[0]
  if (paper === undefined) {
    throw new Error("missing curated paper fixture")
  }
  const files = paperBibHandler(dataDir)
  const query = encodeURIComponent(paper.id)
  const entry = formatBibtex([paper])

  try {
    const request = (search: string, cookie?: string) =>
      files.handler(
        new Request(`http://localhost/api/paper.bib${search}`, {
          headers: cookie === undefined ? {} : { cookie },
        }),
      )

    const ok = await request(`?id=${query}`)
    expect(ok.status).toBe(200)
    expect(paperBibtexFilename).toBe("academitok-paper.bib")
    expect(ok.headers.get("content-type")).toBe(
      "application/x-bibtex; charset=utf-8",
    )
    expect(ok.headers.get("content-disposition")).toBe(
      `attachment; filename="${paperBibtexFilename}"`,
    )
    expect(await ok.text()).toBe(entry)

    const otherReader = await request(
      `?id=${query}`,
      `${readerIdCookieName}=other-reader-0001`,
    )
    expect(await otherReader.text()).toBe(entry)

    const missing = await request("")
    expect(missing.status).toBe(404)
    expect(await missing.text()).toBe("")

    const unknown = await request("?id=not-a-paper")
    expect(unknown.status).toBe(404)
    expect(await unknown.text()).toBe("")
  } finally {
    vi.unstubAllGlobals()
    await files?.dispose()
    await rm(dataDir, { recursive: true, force: true })
  }
})

it("does not expose the removed /api/sentry-test route", async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "academitok-routes-"))
  const app = HttpRouter.toWebHandler(
    AllRoutes.pipe(
      Layer.provide(
        ConfigProvider.layer(
          ConfigProvider.fromEnv({
            env: { PGLITE_READER_STATE_DIR: dataDir },
          }),
        ),
      ),
    ),
  )

  try {
    const health = await app.handler(new Request("http://localhost/api/health"))
    expect(health.status).toBe(200)
    expect(await health.text()).toBe("OK")

    const ready = await app.handler(new Request("http://localhost/api/ready"))
    expect(ready.status).toBe(200)
    expect(await ready.text()).toBe("OK")

    const getSentry = await app.handler(
      new Request("http://localhost/api/sentry-test"),
    )
    expect(getSentry.status).toBe(404)

    const postSentry = await app.handler(
      new Request("http://localhost/api/sentry-test", { method: "POST" }),
    )
    expect(postSentry.status).toBe(404)
  } finally {
    await app.dispose()
    await rm(dataDir, { recursive: true, force: true })
  }
})

/** Addresses from the documentation ranges, as the proxy would forward them. */
const alice = "203.0.113.7"
const bob = "198.51.100.2"

/** Sign-in input the server answers without a mail or a database write. */
const unmailable = { email: "not an address", origin: "http://localhost" }

const systemClock = Context.get(Context.empty(), Clock.Clock)

/**
 * Boots every API route on a temporary database, with the request ceiling
 * reading a clock the test moves by hand.
 * @returns The web handler, the clock's hand, and the teardown.
 */
const bootApi = async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "academitok-ceiling-"))
  const time = { now: 1_750_000_000_000 }
  const millis = () => time.now
  const nanos = () => BigInt(time.now) * BigInt(1_000_000)
  const clock: Clock.Clock = {
    currentTimeMillisUnsafe: millis,
    currentTimeMillis: Effect.sync(millis),
    currentTimeNanosUnsafe: nanos,
    currentTimeNanos: Effect.sync(nanos),
    // Only the wall clock is the test's; waiting and durations stay real.
    monotonicTimeNanosUnsafe: () => systemClock.monotonicTimeNanosUnsafe(),
    monotonicTimeNanos: systemClock.monotonicTimeNanos,
    sleep: (duration) => systemClock.sleep(duration),
  }
  const app = HttpRouter.toWebHandler(
    AllRoutes.pipe(
      Layer.provide(Layer.succeed(Clock.Clock, clock)),
      Layer.provide(
        ConfigProvider.layer(
          ConfigProvider.fromEnv({
            env: { PGLITE_READER_STATE_DIR: dataDir },
          }),
        ),
      ),
    ),
    // Hundreds of requests a test: the access log would bury the report.
    { disableLogger: true },
  )
  const handler = (request: Request) => app.handler(request)

  return {
    time,
    handler,
    /**
     * Fetches a plain HTTP route as the proxy would pass the request on.
     * @param path - Route path and search.
     * @param forwardedFor - `X-Forwarded-For` value; none when omitted.
     * @returns The route's response.
     */
    get: (path: string, forwardedFor?: string) =>
      handler(
        new Request(`http://localhost${path}`, {
          headers: forwardedFor === undefined
            ? {}
            : { "x-forwarded-for": forwardedFor },
        }),
      ),
    dispose: async () => {
      await app.dispose()
      await rm(dataDir, { recursive: true, force: true })
    },
  }
}

/**
 * The app's own RPC client, calling a booted API in-process the way a browser
 * behind the proxy would.
 * @param handler - Web handler of the booted API.
 * @param forwardedFor - Address the proxy vouches for; none when omitted.
 * @returns Layer providing `ApiClient`.
 */
const browserAt = (
  handler: (request: Request) => Promise<Response>,
  forwardedFor?: string,
) =>
  Layer.effect(ApiClient, ApiClient.make).pipe(
    Layer.provide(
      RpcClient.layerProtocolHttp({ url: "http://localhost/api/rpc" }),
    ),
    Layer.provide([RpcSerialization.layerNdjson, FetchHttpClient.layer]),
    Layer.provide(
      Layer.succeed(FetchHttpClient.Fetch, (input, init) => {
        const request = new Request(input, init)
        if (forwardedFor !== undefined) {
          request.headers.set("x-forwarded-for", forwardedFor)
        }
        return handler(request)
      }),
    ),
  )

/**
 * Statuses of a run of identical requests.
 * @param times - How many requests to send, one after another.
 * @param send - Sends one request.
 * @returns The distinct statuses answered.
 */
const statusesOf = async (
  times: number,
  send: () => Promise<Response>,
): Promise<ReadonlyArray<number>> => {
  const statuses = new Set<number>()
  for (let sent = 0; sent < times; sent += 1) {
    statuses.add((await send()).status)
  }
  return [...statuses]
}

it(
  "refuses a client that has spent its calls, on every limited route and no other",
  {
    timeout: 30_000,
  },
  async () => {
    const api = await bootApi()
    const { calls } = rateLimits
    const session = ApiClient.use(({ rpc }) => rpc.auth_session())

    try {
      // Inside the budget nothing is refused: an unknown clipping is a 404.
      expect(
        await statusesOf(
          calls.capacity,
          () => api.get("/api/paper.bib", alice),
        ),
      )
        .toEqual([404])

      const refused = await api.get("/api/paper.bib", alice)
      expect(refused.status).toBe(429)
      expect(refused.headers.get("retry-after")).toBe("1")
      expect(await refused.text()).toBe("")
      expect((await api.get("/api/saved.bib", alice)).status).toBe(429)

      // The same budget covers RPC, where the refusal is a typed failure.
      const refusal = await Effect.runPromise(
        Effect.flip(session).pipe(
          Effect.provide(browserAt(api.handler, alice)),
        ),
      )
      expect(refusal).toBeInstanceOf(RateLimited)
      expect(refusal).toMatchObject({ retryAfterSeconds: 1 })

      // Neither a forged list nor a header inside the RPC message buys a new key.
      expect((await api.get("/api/paper.bib", `${bob}, ${alice}`)).status)
        .toBe(429)
      const forged = await Effect.runPromise(
        Effect.flip(session).pipe(
          RpcClient.withHeaders({ "x-forwarded-for": bob }),
          Effect.provide(browserAt(api.handler, alice)),
        ),
      )
      expect(forged).toBeInstanceOf(RateLimited)

      // Another client's budget is untouched, and so are the probes.
      expect((await api.get("/api/paper.bib", bob)).status).toBe(404)
      expect(
        await Effect.runPromise(
          session.pipe(Effect.provide(browserAt(api.handler, bob))),
        ),
      )
        .toEqual({ email: null })
      expect((await api.get("/api/health", alice)).status).toBe(200)
      expect((await api.get("/api/ready", alice)).status).toBe(200)

      // One token comes back after a 240th of a minute, and not before.
      const tokenMs = calls.intervalMs / calls.capacity
      api.time.now += tokenMs - 1
      expect((await api.get("/api/paper.bib", alice)).status).toBe(429)
      api.time.now += 1
      expect((await api.get("/api/paper.bib", alice)).status).toBe(404)
      expect((await api.get("/api/paper.bib", alice)).status).toBe(429)
    } finally {
      await api.dispose()
    }
  },
)

it("runs out of sign-in requests long before it runs out of calls", {
  timeout: 30_000,
}, async () => {
  const api = await bootApi()
  const { signIn } = rateLimits
  const requestSignIn = ApiClient.use(({ rpc }) =>
    rpc.auth_requestSignIn({ input: unmailable })
  )
  const asAlice = Effect.provide(browserAt(api.handler, alice))

  try {
    for (let asked = 0; asked < signIn.capacity; asked += 1) {
      expect(await Effect.runPromise(requestSignIn.pipe(asAlice)))
        .toEqual({ sent: false })
    }

    const refusal = await Effect.runPromise(
      Effect.flip(requestSignIn).pipe(asAlice),
    )
    expect(refusal).toBeInstanceOf(RateLimited)
    expect(refusal).toMatchObject({ retryAfterSeconds: 360 })

    // Every other call is still hers to make, and another client may sign in.
    expect(
      await Effect.runPromise(
        ApiClient.use(({ rpc }) => rpc.auth_session()).pipe(asAlice),
      ),
    )
      .toEqual({ email: null })
    expect((await api.get("/api/paper.bib", alice)).status).toBe(404)
    expect(
      await Effect.runPromise(
        requestSignIn.pipe(Effect.provide(browserAt(api.handler, bob))),
      ),
    )
      .toEqual({ sent: false })

    // A tenth of an hour later one request has come back.
    api.time.now += signIn.intervalMs / signIn.capacity
    expect(await Effect.runPromise(requestSignIn.pipe(asAlice)))
      .toEqual({ sent: false })
    expect(await Effect.runPromise(Effect.flip(requestSignIn).pipe(asAlice)))
      .toBeInstanceOf(RateLimited)
  } finally {
    await api.dispose()
  }
})

it("counts callers no proxy vouches for as one client, and never the probes", {
  timeout: 30_000,
}, async () => {
  const api = await bootApi()
  const { calls } = rateLimits

  try {
    // Probes are free: more of them than the budget holds spend none of it.
    expect(
      await statusesOf(calls.capacity + 10, () => api.get("/api/health")),
    )
      .toEqual([200])
    expect(await statusesOf(calls.capacity + 10, () => api.get("/api/ready")))
      .toEqual([200])

    expect(await statusesOf(calls.capacity, () => api.get("/api/paper.bib")))
      .toEqual([404])

    // The budget is spent for everyone without a forwarded address.
    expect((await api.get("/api/saved.bib")).status).toBe(429)
    expect(
      await Effect.runPromise(
        Effect.flip(ApiClient.use(({ rpc }) => rpc.auth_session())).pipe(
          Effect.provide(browserAt(api.handler)),
        ),
      ),
    )
      .toBeInstanceOf(RateLimited)

    // A client the proxy names has its own, and the probes still answer.
    expect((await api.get("/api/paper.bib", alice)).status).toBe(404)
    expect((await api.get("/api/health")).status).toBe(200)
    expect((await api.get("/api/ready")).status).toBe(200)
  } finally {
    await api.dispose()
  }
})
