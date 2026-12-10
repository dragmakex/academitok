import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { loadReactGrab } from "./react-grab-loader.dev"

const inspector = vi.hoisted(() => ({ loaded: vi.fn() }))

vi.mock("react-grab", () => {
  inspector.loaded()
  return {}
})

beforeEach(() => {
  inspector.loaded.mockClear()
  vi.stubGlobal("window", {
    matchMedia: (query: string) => ({ matches: query !== "(pointer: fine)" }),
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

test("a coarse pointer never loads React Grab over its touch controls", async () => {
  await expect(loadReactGrab()).resolves.toBeUndefined()
  expect(inspector.loaded).not.toHaveBeenCalled()
})

test("a fine pointer keeps the development inspector", async () => {
  vi.stubGlobal("window", {
    matchMedia: () => ({ matches: true }),
  })
  await loadReactGrab()
  expect(inspector.loaded).toHaveBeenCalledOnce()
})
