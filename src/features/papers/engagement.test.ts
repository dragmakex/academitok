import {
  dwellSignal,
  engagementWeights,
  maxDwellSignal,
  readThroughSignal,
} from "@/features/papers/engagement"
import { describe, expect, it } from "vitest"

describe("engagement ladder", () => {
  it("prices a like above a save, a source open, a dwell, and a view", () => {
    expect(engagementWeights.like).toBeGreaterThan(engagementWeights.bookmark)
    expect(engagementWeights.bookmark).toBeGreaterThan(
      engagementWeights.openSite,
    )
    expect(engagementWeights.openSite).toBeGreaterThan(engagementWeights.dwell)
    expect(engagementWeights.dwell).toBeGreaterThan(engagementWeights.view)
    expect(engagementWeights.view).toBeGreaterThan(0)
  })

  it("prices a dismissal below a skip, and a skip below nothing", () => {
    expect(engagementWeights.hide).toBeLessThan(engagementWeights.skip)
    expect(engagementWeights.skip).toBeLessThan(0)
  })

  it("keeps X's ratios between a like, an open, a dwell and a skip", () => {
    const perLike = engagementWeights.like / 0.708

    expect(engagementWeights.openSite).toBeCloseTo(0.2 * perLike, 1)
    expect(engagementWeights.dwell).toBeCloseTo(0.05 * perLike, 1)
    expect(engagementWeights.dwellSecond).toBeCloseTo(0.0075 * perLike, 1)
    expect(engagementWeights.skip).toBeCloseTo(-0.02 * perLike, 1)
  })

  it("counts a long read at the source above a like, and on-page time below one", () => {
    const awayRead = readThroughSignal(5 * 60_000)
    const longOnPage = dwellSignal(45_000)
    const glance = dwellSignal(9_000)

    expect(awayRead).toBeGreaterThan(engagementWeights.like)
    expect(awayRead).toBeGreaterThan(readThroughSignal(60_000))
    expect(readThroughSignal(5 * 60_000)).toBeGreaterThan(
      readThroughSignal(90_000),
    )
    expect(longOnPage).toBeLessThan(engagementWeights.like)
    expect(longOnPage).toBeGreaterThan(engagementWeights.openSite)
    expect(glance).toBeGreaterThan(engagementWeights.skip)
    expect(glance).toBeLessThan(longOnPage)
  })

  it("never reads a slide left open as a read at the source", () => {
    expect(dwellSignal(5 * 60_000)).toBe(maxDwellSignal)
    expect(dwellSignal(60 * 60_000)).toBe(maxDwellSignal)
    expect(maxDwellSignal).toBeLessThan(engagementWeights.like)
  })

  it("scores a bounce back from the source as nothing", () => {
    expect(readThroughSignal(0)).toBe(0)
    expect(readThroughSignal(59_999)).toBe(0)
    expect(readThroughSignal(60_000)).toBe(engagementWeights.readThrough)
  })

  it("treats a sub-second swipe as a skip, not attention", () => {
    expect(dwellSignal(0)).toBe(engagementWeights.skip)
    expect(dwellSignal(1_400)).toBe(engagementWeights.skip)
    expect(dwellSignal(1_500)).toBeGreaterThan(engagementWeights.skip)
  })

  it("stops paying for passive dwell past the cap", () => {
    expect(dwellSignal(30_000)).toBeCloseTo(dwellSignal(59_000))
  })
})
