/**
 * Request ceiling (SPEC §9): how much one client may ask of the server.
 * Pure: every function is handed the time it is called at, so the same calls
 * at the same instants always get the same answers.
 */

/** A budget: `capacity` calls at once, earned back evenly over `intervalMs`. */
export type RateLimit = {
  readonly capacity: number
  readonly intervalMs: number
}

/**
 * Every ceiling the server enforces, each counted per client. This table is
 * the one place a limit is set.
 */
export const rateLimits = {
  /** Any call: every RPC procedure and the BibTeX exports, together. */
  calls: { capacity: 240, intervalMs: 60_000 },
  /** Requests for a sign-in link; each can put a mail in someone's inbox. */
  signIn: { capacity: 10, intervalMs: 60 * 60_000 },
} as const satisfies Record<string, RateLimit>

/**
 * Token buckets for one budget, one bucket per key. A bucket starts full, a
 * call spends one token and tokens come back evenly, so a client may burst to
 * `capacity` and then keep one call per `intervalMs / capacity`.
 *
 * A bucket is kept as the instant it will be full again: one number says how
 * many tokens are missing. Once that instant has passed the bucket is full,
 * which is exactly what a client never seen looks like, so it is forgotten.
 * Forgetting happens once per interval rather than on every call; memory
 * therefore holds only clients that called within the last two intervals.
 * @param limit - The budget each key gets.
 * @returns The buckets: `take` to spend, `size` to count what is remembered.
 */
export const makeTokenBuckets = (limit: RateLimit) => {
  const tokenMs = limit.intervalMs / limit.capacity
  const fullAt = new Map<string, number>()
  let sweepAt = Number.NEGATIVE_INFINITY

  return {
    /**
     * Spends one token from a key's bucket if it has one.
     * @param key - Whose bucket.
     * @param now - Current time in milliseconds.
     * @returns 0 when the call is admitted; otherwise the milliseconds until
     * the bucket has a token again, and nothing is spent.
     */
    take: (key: string, now: number): number => {
      if (now >= sweepAt) {
        for (const [seen, at] of fullAt) {
          if (at <= now) {
            fullAt.delete(seen)
          }
        }
        sweepAt = now + limit.intervalMs
      }

      const next = Math.max(fullAt.get(key) ?? now, now) + tokenMs
      const wait = next - now - limit.intervalMs
      if (wait > 0) {
        return wait
      }
      fullAt.set(key, next)
      return 0
    },
    /**
     * Counts the buckets currently remembered.
     * @returns Number of keys held in memory.
     */
    size: (): number => fullAt.size,
  }
}

/**
 * The server's limiter over {@link rateLimits}: every call spends from its
 * client's `calls` budget, and a sign-in request from the `signIn` budget as
 * well. A call refused by the first budget does not touch the second.
 * @returns The limiter.
 */
export const makeRateLimiter = () => {
  const calls = makeTokenBuckets(rateLimits.calls)
  const signIn = makeTokenBuckets(rateLimits.signIn)

  return {
    /**
     * Admits or refuses one call.
     * @param client - Key naming the caller ({@link clientKeyFromForwardedFor}).
     * @param isSignIn - Whether the call asks for a sign-in link.
     * @param now - Current time in milliseconds.
     * @returns 0 when admitted; otherwise the milliseconds to wait.
     */
    take: (client: string, isSignIn: boolean, now: number): number => {
      const wait = calls.take(client, now)
      return wait === 0 && isSignIn ? signIn.take(client, now) : wait
    },
  }
}

/** Key every caller shares when no proxy vouches for an address. */
export const sharedClientKey = "shared"

/** What our proxy writes for an address: canonical IPv4 or IPv6 text. */
const addressPattern = /^[0-9a-f:.]{2,45}$/

/**
 * Names the client a request came from, given its `X-Forwarded-For` header.
 *
 * The header is a list every proxy on the way appends to, so all but its last
 * entry is whatever the caller chose to send. The last entry alone was written
 * by our own proxy, from the connection it accepted, and the app has exactly
 * one proxy in front of it (`deploy/Caddyfile`): that entry is believed and
 * nothing to its left is. Caddy, given no `trusted_proxies`, in fact discards
 * a caller's own header and forwards that single address; reading the last
 * entry keeps a caller from picking their key even if an edge ever appends
 * instead.
 *
 * An IPv6 caller is keyed by its /64: a provider hands one subscriber the
 * whole /64, so its 2^64 addresses are one client and not 2^64 budgets.
 *
 * With no header, or a last entry our proxy would not have written, the
 * caller gets {@link sharedClientKey}: a path that bypasses the proxy shares
 * one budget instead of having none.
 * @param header - `X-Forwarded-For` value, if the request carries one.
 * @returns The key the caller's budgets are counted under.
 */
export const clientKeyFromForwardedFor = (
  header: string | undefined,
): string => {
  if (header === undefined) {
    return sharedClientKey
  }
  const address = header.slice(header.lastIndexOf(",") + 1).trim()
  if (!addressPattern.test(address)) {
    return sharedClientKey
  }

  // IPv4, or IPv4 carried in IPv6 (`::ffff:203.0.113.7`): the IPv4 address.
  const dotted = address.slice(address.lastIndexOf(":") + 1)
  if (dotted.includes(".")) {
    return dotted
  }

  // IPv6: the first four groups, `::` standing for the zero groups it elides.
  const gap = address.indexOf("::")
  const head = gap === -1 ? address : address.slice(0, gap)
  const [first = "0", second = "0", third = "0", fourth = "0"] = head === ""
    ? []
    : head.split(":")
  return `${first}:${second}:${third}:${fourth}`
}
