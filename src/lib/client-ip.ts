/**
 * Client network-address digest for anonymous reading limits.
 *
 * Raw IP addresses are never stored: the canonical address read from the proxy
 * (`clientKeyFromForwardedFor`, IPv4 exact or IPv6 /64) is hashed with SHA-256
 * so the server can enforce the guest limit even when a browser clears its
 * cookies, without retaining a readable network address.
 */

import { clientKeyFromForwardedFor, sharedClientKey } from "@/lib/rate-limit"
import * as Context from "effect/Context"
import { createHash } from "node:crypto"

/**
 * Hashed client IP for the current request, or null when no proxy forwarded a
 * valid address (local tests, direct loopback without proxy).
 */
export class ClientIp
  extends Context.Service<ClientIp, string | null>()("ClientIp")
{}

/**
 * Computes a stable one-way digest of the client address forwarded by the
 * proxy. Returns null when no proxy address is present so unrelated local
 * callers never share a single `"shared"` bucket.
 * @param forwardedFor - Raw `X-Forwarded-For` request header, when present.
 * @returns 64-character hex digest, or null without a valid forwarded address.
 */
export function clientIpHash(forwardedFor: string | undefined): string | null {
  const key = clientKeyFromForwardedFor(forwardedFor)
  if (key === sharedClientKey) {
    return null
  }
  return createHash("sha256")
    .update(`academitok-guest-ip:${key}`)
    .digest("hex")
}

/**
 * Builds the guest-view subjects tied to one request: always the reader's
 * cookie id, plus the hashed client IP when available.
 * @param readerId - Reader id from the request cookie.
 * @param ipHash - Hashed client IP, or null when unavailable.
 * @returns Subject keys for `guest_views`.
 */
export function guestSubjects(
  readerId: string,
  ipHash: string | null,
): ReadonlyArray<string> {
  return ipHash === null ? [`reader:${readerId}`] : [
    `reader:${readerId}`,
    `ip:${ipHash}`,
  ]
}
