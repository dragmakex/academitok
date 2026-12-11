// @vitest-environment node

import { clientIpHash, guestSubjects } from "@/lib/client-ip"
import { describe, expect, it } from "vitest"

describe("clientIpHash", () => {
  it("returns null when no valid proxy address is forwarded", () => {
    expect(clientIpHash(undefined)).toBeNull()
    expect(clientIpHash("")).toBeNull()
    expect(clientIpHash("not-an-ip")).toBeNull()
  })

  it("hashes the proxy's last forwarded IPv4 address without storing it raw", () => {
    const hash = clientIpHash("198.51.100.9, 203.0.113.7")
    const direct = clientIpHash("203.0.113.7")
    const mapped = clientIpHash("::ffff:203.0.113.7")

    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hash).toBe(direct)
    expect(hash).toBe(mapped)
    expect(hash).not.toContain("203.0.113.7")
  })

  it("groups IPv6 addresses from the same /64 under one digest", () => {
    expect(clientIpHash("2001:db8:abcd:12::1")).toBe(
      clientIpHash("2001:db8:abcd:12::9999"),
    )
    expect(clientIpHash("2001:db8:abcd:12::1")).not.toBe(
      clientIpHash("2001:db8:abcd:13::1"),
    )
  })
})

describe("guestSubjects", () => {
  it("pairs the cookie reader subject with the ip digest when present", () => {
    expect(guestSubjects("r-1", null)).toEqual(["reader:r-1"])
    expect(guestSubjects("r-1", "abc")).toEqual(["reader:r-1", "ip:abc"])
  })
})
