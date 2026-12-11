import { unknownAuthors } from "@/api/paper-schema"
import { clippingTags, formatByline } from "@/features/papers/labels"
import { describe, expect, it } from "vitest"

describe("formatByline", () => {
  it("names a single author with the year", () => {
    expect(formatByline({ authors: ["Ada Lovelace"], year: 1843 }))
      .toBe("Ada Lovelace · 1843")
  })

  it("names both authors of a two-author paper", () => {
    expect(
      formatByline({
        authors: ["Ada Lovelace", "Charles Babbage"],
        year: 1843,
      }),
    )
      .toBe("Ada Lovelace and Charles Babbage · 1843")
  })

  it("keeps the first two authors of a longer list", () => {
    expect(
      formatByline({
        authors: [
          "Ashish Vaswani",
          "Noam Shazeer",
          "Niki Parmar",
          "Llion Jones",
        ],
        year: 2017,
      }),
    )
      .toBe("Ashish Vaswani, Noam Shazeer et al. · 2017")
  })

  it("prints the year alone rather than a placeholder author", () => {
    expect(formatByline({ authors: [unknownAuthors], year: 2024 })).toBe("2024")
    expect(formatByline({ authors: [], year: 2024 })).toBe("2024")
  })
})

describe("clippingTags", () => {
  it("prints the secondary topics before the source keywords", () => {
    expect(
      clippingTags({
        topics: ["Computer Science", "Health"],
        tags: ["clinical triage", "calibration drift"],
      }),
    )
      .toEqual(["Health", "clinical triage", "calibration drift"])
  })

  it("never repeats the kicker topic or a tag in another case", () => {
    expect(
      clippingTags({
        topics: ["Computer Science", "Health"],
        tags: ["computer science", "health", "Grasping", "grasping"],
      }),
    )
      .toEqual(["Health", "Grasping"])
  })

  it("stops at ten tags, favouring secondary topics over source keywords", () => {
    expect(
      clippingTags({
        topics: ["Computer Science", "Health"],
        tags: ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"],
      }),
    )
      .toEqual(["Health", "a", "b", "c", "d", "e", "f", "g", "h", "i"])
  })

  it("prints nothing for a paper with one topic and no keywords", () => {
    expect(clippingTags({ topics: ["Computer Science"], tags: [] })).toEqual([])
  })
})
