/**
 * RPC reader identity: resolves the reader cookie, then the reader that owns
 * the data once an account has claimed that device (SPEC §17.1, §17.5).
 * A cookie-less or forged-cookie writer never lands on the shared fallback
 * identity: it gets an orphan id so unauthenticated requests cannot poison
 * the cross-reader counts every visitor sees.
 */

import { ReaderStateRepository } from "@/db/reader-state-repository"
import { canonicalReaderId } from "@/features/auth/application"
import { ClientIp, clientIpHash } from "@/lib/client-ip"
import {
  claimReader,
  defaultReaderId,
  newReaderId,
  ReaderId,
  readerIdCookieName,
  readerIdFromCookieHeader,
  sessionReaderCookie,
} from "@/lib/reader-id"
import * as Effect from "effect/Effect"
import { Headers, HttpServerRequest } from "effect/http"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import { RpcMiddleware } from "effect/rpc"

/**
 * Gives a browser that reaches the RPC endpoint without a reader cookie one
 * before its request is handled, and sends it back with the response.
 *
 * Pages mint the cookie when they render, but a reader can get here without
 * one: by clearing their cookies in an open tab, or from a page that had no
 * reason to know them. Without this their every call would act as a new
 * stranger: nothing they did would reach the ranker, and no page they were
 * served would be remembered. With it the feed is theirs again from the next
 * call, under an id with no past.
 * @param handler - The RPC web handler.
 * @returns The handler, minting a reader cookie for requests that lack one.
 */
export const withReaderCookie = (
  handler: (request: Request) => Promise<Response>,
) =>
async (request: Request): Promise<Response> => {
  const carried = request.headers.get("cookie") ?? undefined
  const { minted, readerId } = claimReader(carried)
  if (!minted) {
    return handler(request)
  }

  const headers = new globalThis.Headers(request.headers)
  headers.set(
    "cookie",
    [
      // A malformed reader cookie is dropped, not merely outvoted.
      ...(carried ?? "")
        .split(";")
        .map((part) => part.trim())
        .filter((part) =>
          part !== "" && !part.startsWith(`${readerIdCookieName}=`)
        ),
      `${readerIdCookieName}=${readerId}`,
    ]
      .join("; "),
  )
  const response = await handler(new Request(request, { headers }))
  const answered = new Response(response.body, response)
  answered.headers.append("set-cookie", sessionReaderCookie(readerId))
  return answered
}

type RpcMiddlewareOptions = Parameters<RpcMiddleware.Any>[1]

/** RPC middleware that supplies `ReaderId` and `ClientIp` to every handler. */
export class RpcReaderId extends RpcMiddleware.Service<
  RpcReaderId,
  { provides: ReaderId | ClientIp; requires: ReaderStateRepository }
>()("RpcReaderId") {}

const rpcReaderIdMiddleware = <A, E>(
  effect: Effect.Effect<A, E, ReaderId | ClientIp | ReaderStateRepository>,
  opts: RpcMiddlewareOptions,
): Effect.Effect<A, E, ReaderStateRepository> => {
  const claimed = readerIdFromCookieHeader(
    Option.getOrUndefined(Headers.get(opts.headers, "cookie")),
  )
  return Effect.gen(function*() {
    const canonical = yield* canonicalReaderId(claimed)
    const readerId =
      canonical === defaultReaderId && claimed === defaultReaderId
        ? newReaderId()
        : canonical
    const request = yield* Effect.serviceOption(
      HttpServerRequest.HttpServerRequest,
    )
    // Read the proxy's header from the real HTTP request, never `opts.headers`,
    // so a caller cannot spoof another address inside an RPC payload.
    const forwardedFor = Option.isSome(request)
      ? Option.getOrUndefined(
        Headers.get(request.value.headers, "x-forwarded-for"),
      )
      : undefined
    return yield* effect.pipe(
      Effect.provideService(ReaderId, readerId),
      Effect.provideService(ClientIp, clientIpHash(forwardedFor)),
    )
  })
}

/** Layer providing the RPC reader-identity middleware. */
export const RpcReaderIdLive = Layer.succeed(
  RpcReaderId,
  RpcReaderId.of(rpcReaderIdMiddleware),
)
