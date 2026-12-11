import type { Paper, PaperReaction } from "@/api/paper-schema"
import { evaluateReplay, type ReplayEvent } from "@/features/papers/replay"
import * as EffectArray from "effect/Array"
import { describe, expect, it } from "vitest"

const now = Date.UTC(2026, 11, 10)
const paper = (
  id: string,
  citations: number,
  overrides: Partial<Paper> = {},
): Paper => ({
  id,
  title: id,
  authors: [id],
  abstract: id,
  summary: id,
  year: 2026,
  venue: id,
  establishedJournal: false,
  topics: [],
  tags: [],
  access: "open",
  citations,
  readMinutes: 1,
  site: "OpenAlex",
  source: "curated",
  ...overrides,
})
const reaction = (
  paperId: string,
  kind: PaperReaction["kind"],
  timestamp = now,
  extra: Partial<PaperReaction> = {},
): ReplayEvent => ({
  type: "reaction",
  reaction: { paperId, kind, timestamp, active: true, ...extra },
})
const papers = [paper("alpha", 100), paper("beta", 0)]

// Each simultaneous target has a single relevant item, so the ideal DCG is one.
describe("held-out replay", () => {
  it("computes hand-calculable paired metrics before training simultaneous labels", () => {
    const result = evaluateReplay(papers, [
      reaction("beta", "bookmark"),
      reaction("alpha", "like"),
    ])
    expect(result.samples).toEqual([
      { paperId: "alpha", timestamp: now, rank: 1, baselineRank: 1 },
      { paperId: "beta", timestamp: now, rank: 2, baselineRank: 2 },
    ])
    expect(result.ranker.hitRateAt10).toBe(1)
    expect(result.ranker.mrrAt10).toBe(0.75)
    expect(result.ranker.ndcgAt10).toBeCloseTo((1 + 1 / Math.log2(3)) / 2)
    expect(result.citationPopularity).toEqual(result.ranker)
    expect(result.counts).toMatchObject({
      positiveTargets: 2,
      eligible: 2,
      evaluated: 2,
      skipped: 0,
    })
  })

  it("does not leak a same-time or future profile, hide, or engagement into the prefix", () => {
    const heldOut = [reaction("alpha", "like"), reaction("beta", "bookmark")]
    const result = evaluateReplay(papers, [
      reaction("alpha", "hide", now + 1),
      {
        type: "profile",
        timestamp: now,
        profile: {
          name: "Later",
          institution: "Guest",
          interests: ["Computer Science"],
        },
      },
      reaction("alpha", "hide"),
      ...heldOut,
      reaction("beta", "read-through", now + 2, { dwellMs: 120_000 }),
    ])
    expect(result.samples).toEqual(evaluateReplay(papers, heldOut).samples)
    expect(result.ranker.mrrAt10).toBe(0.75)
  })

  it("is deterministic for unsorted input and atomic timestamp permutations", () => {
    const events = [
      reaction("alpha", "like", now + 2),
      reaction("beta", "view", now - 1),
      reaction("beta", "bookmark"),
      reaction("alpha", "view", now - 2),
    ]
    expect(evaluateReplay(papers, events)).toEqual(
      evaluateReplay(papers, [...events].reverse()),
    )
    expect(
      evaluateReplay(papers, events).samples.map((sample) => sample.paperId),
    )
      .toEqual([
        "beta",
        "alpha",
      ])
  })

  it("applies earlier profiles but not a final profile to a cold-start target", () => {
    const corpus = [
      paper("alpha", 100, { topics: ["Biology"] }),
      paper("beta", 90, { topics: ["Computer Science"] }),
    ]
    const profile: ReplayEvent = {
      type: "profile",
      timestamp: now - 1,
      profile: {
        name: "Reader",
        institution: "Guest",
        interests: ["Computer Science"],
      },
    }
    const target = reaction("beta", "like")
    expect(evaluateReplay(corpus, [target]).samples[0]?.rank).toBe(2)
    expect(evaluateReplay(corpus, [profile, target]).samples[0]).toMatchObject({
      rank: 1,
      baselineRank: 2,
    })
  })

  it("does not label inactive toggles or short/inactive read-throughs as positives", () => {
    const result = evaluateReplay(papers, [
      reaction("alpha", "like", now, { active: false }),
      reaction("beta", "bookmark", now, { active: false }),
      reaction("alpha", "read-through", now, { dwellMs: 59_999 }),
      reaction("beta", "read-through", now, { dwellMs: 90_000, active: false }),
    ])
    expect(result.counts.positiveTargets).toBe(0)
    expect(result.ranker).toEqual({ hitRateAt10: 0, mrrAt10: 0, ndcgAt10: 0 })
    expect(result.citationPopularity).toEqual(result.ranker)
  })

  it("lets inactive toggles win simultaneous contradictions without input-order dependence", () => {
    const events = [
      reaction("alpha", "like"),
      reaction("alpha", "like", now, { active: false }),
      reaction("alpha", "bookmark", now + 1),
    ]
    const result = evaluateReplay(papers, events)
    expect(result).toEqual(evaluateReplay(papers, [...events].reverse()))
    expect(result.counts.positiveTargets).toBe(1)
    expect(result.samples).toEqual([
      { paperId: "alpha", timestamp: now + 1, rank: 1, baselineRank: 1 },
    ])
  })

  it("honors hide undo and never repeatedly evaluates an already-positive paper", () => {
    const result = evaluateReplay(papers, [
      reaction("alpha", "hide", now - 3),
      reaction("alpha", "hide", now - 2, { active: false }),
      reaction("alpha", "like", now - 1),
      reaction("alpha", "like", now, { active: false }),
      reaction("alpha", "like", now + 1),
      reaction("alpha", "read-through", now + 2, { dwellMs: 60_000 }),
      reaction("beta", "bookmark", now + 3),
    ])
    expect(result.counts).toMatchObject({
      positiveTargets: 4,
      evaluated: 2,
      repeatedPositive: 2,
      skipped: 2,
    })
    // A previously positive paper no longer competes in either ranking, even after undo.
    expect(result.samples[1]).toMatchObject({
      paperId: "beta",
      rank: 1,
      baselineRank: 1,
    })
  })

  it("reports absent and previously hidden targets rather than manufacturing misses", () => {
    const result = evaluateReplay(papers, [
      reaction("alpha", "hide", now - 1),
      reaction("missing", "view", now - 1),
      reaction("missing", "like"),
      reaction("alpha", "like"),
      reaction("beta", "read-through", now + 1, { dwellMs: 60_000 }),
    ])
    expect(result.counts).toMatchObject({
      positiveTargets: 3,
      eligible: 1,
      evaluated: 1,
      skipped: 2,
      unknownTarget: 1,
      unavailableTarget: 1,
    })
    expect(result.samples).toEqual([
      { paperId: "beta", timestamp: now + 1, rank: 1, baselineRank: 1 },
    ])
  })

  it("bounds chronological evaluation while retaining exact eligibility and skip counts", () => {
    const events = [
      reaction("alpha", "like"),
      reaction("beta", "bookmark", now + 1),
    ]
    const result = evaluateReplay(papers, events, 1)
    expect(result.counts).toMatchObject({
      eligible: 2,
      evaluated: 1,
      skipped: 1,
      samplingLimit: 1,
    })
    expect(result.samples).toEqual(
      evaluateReplay(papers, events.slice(0, 1)).samples,
    )
    const none = evaluateReplay(papers, events, 0)
    expect(none.counts).toMatchObject({
      eligible: 2,
      evaluated: 0,
      samplingLimit: 2,
    })
    expect(none.ranker.hitRateAt10).toBe(0)
  })

  it("records a real top-ten miss in both metrics", () => {
    const corpus = EffectArray.makeBy(
      12,
      (index) => paper(`unique${index}`, 10 ** (12 - index)),
    )
    const result = evaluateReplay(corpus, [reaction("unique11", "like")])
    expect(result.samples[0]?.baselineRank).toBeNull()
    expect(result.citationPopularity).toEqual({
      hitRateAt10: 0,
      mrrAt10: 0,
      ndcgAt10: 0,
    })
    expect(result.samples[0]?.rank).toBeNull()
    expect(result.ranker).toEqual(result.citationPopularity)
  })

  it("handles an empty corpus and rejects ambiguous or unbounded input", () => {
    expect(evaluateReplay([], [reaction("absent", "like")]).counts)
      .toMatchObject({
        eligible: 0,
        evaluated: 0,
        unknownTarget: 1,
      })
    expect(() => evaluateReplay(papers, [], 1_001)).toThrow(RangeError)
    expect(() => evaluateReplay(papers, [], -1)).toThrow(RangeError)
    expect(() => evaluateReplay(papers, [], 0.5)).toThrow(RangeError)
    expect(() =>
      evaluateReplay(papers, [reaction("alpha", "like", Number.NaN)])
    )
      .toThrow(RangeError)
    const duplicate = paper("duplicate", 0)
    expect(() => evaluateReplay([duplicate, duplicate], [])).toThrow(RangeError)
    const profile: ReplayEvent = {
      type: "profile",
      timestamp: now,
      profile: null,
    }
    expect(() => evaluateReplay(papers, [profile, profile])).toThrow(RangeError)
  })
})
