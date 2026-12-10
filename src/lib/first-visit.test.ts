import { expect, test } from "vitest"
import { claimOnce } from "./first-visit"

const memory = () => {
  const kept = new Map<string, string>()
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => {
      kept.set(key, value)
    },
  }
}

/** A browser where touching `localStorage` itself throws. */
const refuse = (): Storage => {
  throw new DOMException("denied", "SecurityError")
}

test("a key is claimed once per store, each key on its own", () => {
  const store = memory()
  expect(claimOnce(() => store, "hint")).toBe(true)
  expect(claimOnce(() => store, "hint")).toBe(false)
  expect(claimOnce(() => store, "other")).toBe(true)
})

test("a browser that refuses storage is shown the thing again", () => {
  expect(claimOnce(refuse, "hint")).toBe(true)
  expect(claimOnce(refuse, "hint")).toBe(true)
  const full = {
    getItem: () => null,
    setItem: () => {
      throw new DOMException("full", "QuotaExceededError")
    },
  }
  expect(claimOnce(() => full, "hint")).toBe(true)
})
