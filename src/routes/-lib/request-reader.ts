/**
 * Reader identity for server functions and loaders: resolves the reader id
 * from the incoming request's cookie, minting one when the browser has none
 * (SPEC §17.1). Once an account has claimed that device, requests follow the
 * canonical reader that owns its data.
 */

import {
  type AuthRepository,
  canonicalReaderId,
} from "@/features/auth/application"
import { ClientIp, clientIpHash } from "@/lib/client-ip"
import { claimReader, ReaderId, sessionReaderCookie } from "@/lib/reader-id"
import {
  getRequestHeader,
  setResponseHeader,
} from "@tanstack/react-start/server"
import * as Effect from "effect/Effect"

/**
 * Reader id this request acts as, minting one if the browser has none. The
 * cookie is sent back on every page load, so it lasts a year from the
 * reader's last visit rather than from their first. It is `HttpOnly` because
 * it may already stand for an account: the server is its only writer.
 * @param cookieHeader - Raw `Cookie` header of the request.
 * @returns Reader id to act as.
 */
export const claimReaderId = (cookieHeader: string | undefined): string => {
  const { readerId } = claimReader(cookieHeader)
  setResponseHeader("set-cookie", sessionReaderCookie(readerId))
  return readerId
}

/**
 * Provides the current request's reader id and hashed client IP to a
 * server-side effect.
 * @param effect - Effect that needs the reader identity.
 * @returns Effect with the reader identity and client IP digest provided.
 */
export const withRequestReader = <A, E, R>(
  effect: Effect.Effect<A, E, ReaderId | ClientIp | R>,
): Effect.Effect<A, E, AuthRepository | R> => {
  const claimed = claimReaderId(getRequestHeader("cookie"))
  const ipHash = clientIpHash(getRequestHeader("x-forwarded-for"))
  return Effect.flatMap(
    canonicalReaderId(claimed),
    (readerId) =>
      effect.pipe(
        Effect.provideService(ReaderId, readerId),
        Effect.provideService(ClientIp, ipHash),
      ),
  )
}
