/**
 * Request ceiling at the API boundary (SPEC §9). One limiter per server
 * process answers both the RPC middleware and the plain HTTP routes, so a
 * client's calls are counted against one budget whichever door they use.
 */

import { type DomainRpc, RpcRateLimit } from "@/api/domain-rpc"
import { RateLimited } from "@/api/rate-limit-schema"
import { clientKeyFromForwardedFor, makeRateLimiter } from "@/lib/rate-limit"
import * as Clock from "effect/Clock"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import { Headers, HttpServerRequest, HttpServerResponse } from "effect/http"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import type { RpcGroup, RpcMiddleware } from "effect/rpc"

/** The procedure that asks for a sign-in link, and so spends the tighter budget. */
const signInProcedure = "auth_requestSignIn" satisfies RpcGroup.Rpcs<
  typeof DomainRpc
>["_tag"]

export interface Limiter {
  /**
   * Admits or refuses one call, spending from its client's budgets.
   * @param request - HTTP request the call arrived in, if it arrived in one.
   * @param isSignIn - Whether the call asks for a sign-in link.
   * @returns 0 when admitted; otherwise the whole seconds to wait.
   */
  readonly retryAfterSeconds: (
    request: HttpServerRequest.HttpServerRequest | undefined,
    isSignIn: boolean,
  ) => Effect.Effect<number>
}

/** The process-wide limiter every limited route asks. */
export class RateLimiter
  extends Context.Service<RateLimiter, Limiter>()("RateLimiter")
{}

/**
 * Limiter layer: buckets in memory, read against the clock the layer is built
 * with. The deployment is one instance, so one process sees every call.
 */
export const RateLimiterLive = Layer.effect(
  RateLimiter,
  Effect.gen(function*() {
    const clock = yield* Clock.Clock
    const limiter = makeRateLimiter()

    return {
      retryAfterSeconds: (request, isSignIn) =>
        Effect.sync(() =>
          Math.ceil(
            limiter.take(
              clientKeyFromForwardedFor(
                request === undefined
                  ? undefined
                  : Option.getOrUndefined(
                    Headers.get(request.headers, "x-forwarded-for"),
                  ),
              ),
              isSignIn,
              clock.currentTimeMillisUnsafe(),
            ) / 1_000,
          )
        ),
    }
  }),
)

type RpcMiddlewareOptions = Parameters<RpcMiddleware.Any>[1]

/**
 * Layer providing the RPC ceiling: a call over budget fails with
 * `RateLimited` before its handler, or any middleware inside this one, runs.
 *
 * The client is named from the HTTP request the call arrived in, never from
 * `opts.headers`: those also carry the headers a caller writes into the RPC
 * message itself, joined on after the proxy's, so a caller could name their
 * own client there.
 */
export const RpcRateLimitLive = Layer
  .effect(
    RpcRateLimit,
    RateLimiter.useSync((limiter) =>
      RpcRateLimit.of(<A, E>(
        effect: Effect.Effect<A, E>,
        opts: RpcMiddlewareOptions,
      ): Effect.Effect<A, E | RateLimited> =>
        Effect.serviceOption(HttpServerRequest.HttpServerRequest).pipe(
          Effect.flatMap((request) =>
            limiter.retryAfterSeconds(
              Option.getOrUndefined(request),
              opts.rpc._tag === signInProcedure,
            )
          ),
          Effect.flatMap((
            retryAfterSeconds,
          ): Effect.Effect<A, E | RateLimited> =>
            retryAfterSeconds === 0
              ? effect
              : Effect.fail(new RateLimited({ retryAfterSeconds }))
          ),
        )
      )
    ),
  )
  .pipe(Layer.provide(RateLimiterLive))

/**
 * Puts the ceiling in front of a plain HTTP route: a client over budget is
 * answered `429` with `Retry-After` and the route's handler never runs.
 * @param handler - The route's handler.
 * @returns The handler, refusing clients that have spent their budget.
 */
export const rateLimited = <E, R>(
  handler: (
    request: HttpServerRequest.HttpServerRequest,
  ) => Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>,
) =>
(
  request: HttpServerRequest.HttpServerRequest,
): Effect.Effect<HttpServerResponse.HttpServerResponse, E, R | RateLimiter> =>
  RateLimiter
    .use((limiter) => limiter.retryAfterSeconds(request, false))
    .pipe(
      Effect.flatMap((retryAfterSeconds) =>
        retryAfterSeconds === 0
          ? handler(request)
          : Effect.succeed(
            HttpServerResponse.empty({
              status: 429,
              headers: { "retry-after": String(retryAfterSeconds) },
            }),
          )
      ),
    )
