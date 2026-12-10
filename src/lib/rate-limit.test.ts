import {
  clientKeyFromForwardedFor,
  makeRateLimiter,
  makeTokenBuckets,
  rateLimits,
  sharedClientKey,
} from "@/lib/rate-limit"
import * as EffectArray from "effect/Array"
import { describe, expect, it } from "vitest"

const { calls, signIn } = rateLimits

/** Time one token takes to come back in the general budget. */
const callTokenMs = calls.intervalMs / calls.capacity

/** Time one token takes to come back in the sign-in budget. */
const signInTokenMs = signIn.intervalMs / signIn.capacity

/**
 * Spends tokens from one key at one instant.
 * @param take - Spends one token and answers the wait.
 * @param times - How many calls to make.
 * @returns The wait each call was answered with.
 */
const spend = (take: () => number, times: number): ReadonlyArray<number> =>
  EffectArray.makeBy(times, take)

describe("rate limits", () => {
  it("sets 240 calls a minute and 10 sign-in requests an hour", () => {
    expect(rateLimits).toEqual({
      calls: { capacity: 240, intervalMs: 60_000 },
      signIn: { capacity: 10, intervalMs: 3_600_000 },
    })
  })
})

describe("token buckets", () => {
  it("never refuses a client inside its budget", () => {
    const buckets = makeTokenBuckets(calls)

    const burst = spend(() => buckets.take("a", 1_000), calls.capacity)

    expect(burst.every((wait) => wait === 0)).toBe(true)
  })

  it("never refuses a client that keeps to the sustained pace", () => {
    const buckets = makeTokenBuckets(calls)

    // Three minutes at exactly one call per token interval.
    const paced = EffectArray.makeBy(
      calls.capacity * 3,
      (call) => buckets.take("a", call * callTokenMs),
    )

    expect(paced.every((wait) => wait === 0)).toBe(true)
  })

  it("refuses the call after the budget is spent and says how long to wait", () => {
    const buckets = makeTokenBuckets(calls)
    spend(() => buckets.take("a", 1_000), calls.capacity)

    expect(buckets.take("a", 1_000)).toBe(callTokenMs)
    // Part of the wait has passed: the rest is asked for.
    expect(buckets.take("a", 1_100)).toBe(callTokenMs - 100)
  })

  it("admits the first call after the refill interval, and only that one", () => {
    const buckets = makeTokenBuckets(calls)
    spend(() => buckets.take("a", 1_000), calls.capacity)

    expect(buckets.take("a", 1_000 + callTokenMs - 1)).toBe(1)
    expect(buckets.take("a", 1_000 + callTokenMs)).toBe(0)
    expect(buckets.take("a", 1_000 + callTokenMs)).toBe(callTokenMs)
  })

  it("does not charge a refused call", () => {
    const buckets = makeTokenBuckets(calls)
    spend(() => buckets.take("a", 1_000), calls.capacity)

    // A client hammering while refused is not pushed further back.
    spend(() => buckets.take("a", 1_000), 500)

    expect(buckets.take("a", 1_000 + callTokenMs)).toBe(0)
  })

  it("gives a whole budget back after a whole interval, and no more", () => {
    const buckets = makeTokenBuckets(calls)
    spend(() => buckets.take("a", 0), calls.capacity)

    // Ten idle intervals do not bank ten budgets.
    const later = calls.intervalMs * 10
    const burst = spend(() => buckets.take("a", later), calls.capacity + 1)

    expect(burst.filter((wait) => wait === 0)).toHaveLength(calls.capacity)
    expect(burst.at(-1)).toBe(callTokenMs)
  })

  it("keeps one client's spending out of another's budget", () => {
    const buckets = makeTokenBuckets(calls)
    spend(() => buckets.take("a", 1_000), calls.capacity + 1)

    const other = spend(() => buckets.take("b", 1_000), calls.capacity)

    expect(other.every((wait) => wait === 0)).toBe(true)
    expect(buckets.take("a", 1_000)).toBe(callTokenMs)
  })

  it("forgets a bucket that has been idle past its refill", () => {
    const buckets = makeTokenBuckets(calls)
    buckets.take("a", 0)
    buckets.take("b", 1_000)
    expect(buckets.size()).toBe(2)

    // Both are full again long before the next call arrives.
    buckets.take("c", calls.intervalMs)

    expect(buckets.size()).toBe(1)
  })

  it("remembers a spent bucket for as long as it is owed tokens", () => {
    const buckets = makeTokenBuckets(calls)
    buckets.take("idle", 0)
    spend(() => buckets.take("a", calls.intervalMs - 100), calls.capacity)

    // The sweep that drops the idle bucket must not pardon the spent one.
    expect(buckets.take("a", calls.intervalMs)).toBe(callTokenMs - 100)
    expect(buckets.size()).toBe(1)
  })

  it("holds no more buckets than clients seen in the last two intervals", () => {
    const buckets = makeTokenBuckets(calls)

    // One new client every second for ten minutes.
    for (let second = 0; second < 600; second += 1) {
      buckets.take(`client-${second}`, second * 1_000)
      expect(buckets.size()).toBeLessThanOrEqual(
        2 * calls.intervalMs / 1_000,
      )
    }
  })
})

describe("rate limiter", () => {
  it("spends the sign-in budget long before the general one", () => {
    const limiter = makeRateLimiter()

    const requests = spend(
      () => limiter.take("a", true, 1_000),
      signIn.capacity,
    )

    expect(requests.every((wait) => wait === 0)).toBe(true)
    expect(limiter.take("a", true, 1_000)).toBe(signInTokenMs)
    // The same client may still make every other call.
    expect(limiter.take("a", false, 1_000)).toBe(0)
  })

  it("admits one more sign-in request once a token has come back", () => {
    const limiter = makeRateLimiter()
    spend(() => limiter.take("a", true, 0), signIn.capacity)

    expect(limiter.take("a", true, signInTokenMs - 1)).toBe(1)
    expect(limiter.take("a", true, signInTokenMs)).toBe(0)
  })

  it("counts a sign-in request against the general budget too", () => {
    const limiter = makeRateLimiter()
    spend(() => limiter.take("a", true, 1_000), signIn.capacity)

    const rest = spend(
      () => limiter.take("a", false, 1_000),
      calls.capacity - signIn.capacity,
    )

    expect(rest.every((wait) => wait === 0)).toBe(true)
    expect(limiter.take("a", false, 1_000)).toBe(callTokenMs)
  })

  it("leaves the sign-in budget alone when the general one refuses", () => {
    const limiter = makeRateLimiter()
    spend(() => limiter.take("a", false, 0), calls.capacity)

    // Refused as calls, so none of these may cost a sign-in token.
    const refused = spend(() => limiter.take("a", true, 0), 50)
    expect(refused.every((wait) => wait === callTokenMs)).toBe(true)

    const later = spend(
      () => limiter.take("a", true, calls.intervalMs),
      signIn.capacity,
    )
    expect(later.every((wait) => wait === 0)).toBe(true)
  })

  it("keeps sign-in budgets apart per client", () => {
    const limiter = makeRateLimiter()
    spend(() => limiter.take("a", true, 0), signIn.capacity + 1)

    expect(limiter.take("b", true, 0)).toBe(0)
  })
})

describe("client key", () => {
  it("uses one shared key when no address was forwarded", () => {
    expect(clientKeyFromForwardedFor(undefined)).toBe(sharedClientKey)
    expect(clientKeyFromForwardedFor("")).toBe(sharedClientKey)
    expect(clientKeyFromForwardedFor("203.0.113.7,")).toBe(sharedClientKey)
  })

  it("names a client by the address the proxy forwarded", () => {
    expect(clientKeyFromForwardedFor("203.0.113.7")).toBe("203.0.113.7")
    expect(clientKeyFromForwardedFor(" 203.0.113.7 ")).toBe("203.0.113.7")
  })

  it("believes only the last entry, the one our proxy wrote", () => {
    // Everything to the left is what the caller sent to pick a fresh key.
    expect(clientKeyFromForwardedFor("10.0.0.1, 198.51.100.2, 203.0.113.7"))
      .toBe("203.0.113.7")
    expect(clientKeyFromForwardedFor("10.0.0.2, 198.51.100.9, 203.0.113.7"))
      .toBe("203.0.113.7")
  })

  it("puts anything our proxy would not write under the shared key", () => {
    expect(clientKeyFromForwardedFor("unknown")).toBe(sharedClientKey)
    expect(clientKeyFromForwardedFor("203.0.113.7, <script>"))
      .toBe(sharedClientKey)
    expect(clientKeyFromForwardedFor("2001:DB8::1")).toBe(sharedClientKey)
    expect(clientKeyFromForwardedFor(`203.0.113.7, ${"1".repeat(46)}`))
      .toBe(sharedClientKey)
  })

  it("keys an IPv6 caller by its /64, however the address is written", () => {
    const subnet = "2001:db8:1:2"

    expect(clientKeyFromForwardedFor("2001:db8:1:2:3:4:5:6")).toBe(subnet)
    expect(clientKeyFromForwardedFor("2001:db8:1:2::1")).toBe(subnet)
    expect(clientKeyFromForwardedFor("2001:db8:1:2:ffff::")).toBe(subnet)
    // A different /64 is a different client.
    expect(clientKeyFromForwardedFor("2001:db8:1:3::1")).not.toBe(subnet)
  })

  it("fills in the groups `::` elides before the /64 boundary", () => {
    expect(clientKeyFromForwardedFor("2001:db8::1")).toBe("2001:db8:0:0")
    expect(clientKeyFromForwardedFor("2001:db8:0:0:1::")).toBe("2001:db8:0:0")
    expect(clientKeyFromForwardedFor("::1")).toBe("0:0:0:0")
  })

  it("keys IPv4 carried in IPv6 as the IPv4 address it is", () => {
    expect(clientKeyFromForwardedFor("::ffff:203.0.113.7")).toBe("203.0.113.7")
  })
})
