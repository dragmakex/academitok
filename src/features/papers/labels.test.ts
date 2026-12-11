import { unknownAuthors } from "@/api/paper-schema"
import {
  clippingTags,
  formatByline,
  mergeTagChoices,
  sanitizeTags,
} from "@/features/papers/labels"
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
  it("prints only specific tags and never mixes broad topics in", () => {
    const paper = {
      topics: ["Health", "Economics"] as const,
      tags: ["cancer incidence", "oncology"],
    }
    expect(clippingTags(paper)).toEqual(["cancer incidence", "oncology"])
  })

  it("strips any broad topic name and case-variant duplicates from tags", () => {
    expect(
      clippingTags({
        tags: [
          "Economics",
          "computer science",
          "health",
          "Archeology",
          "  Grasping  ",
          "grasping",
          "",
          "   ",
          "clinical triage",
        ],
      }),
    )
      .toEqual(["Grasping", "clinical triage"])
  })

  it("stops at ten distinct specific tags", () => {
    expect(
      clippingTags({
        tags: ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k"],
      }),
    )
      .toEqual(["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"])
  })

  it("prints nothing when a paper has no specific tags", () => {
    expect(clippingTags({ tags: [] })).toEqual([])
    expect(clippingTags({ tags: ["Health", "Economics"] })).toEqual([])
  })
})

describe("sanitizeTags and mergeTagChoices", () => {
  it("merges active and suggested tag groups in order without case duplicates or topics", () => {
    expect(
      mergeTagChoices([
        ["generative ai", "Health"],
        ["Generative AI", "Large Language Models", "Economics", "Accounting"],
      ]),
    )
      .toEqual(["generative ai", "Large Language Models", "Accounting"])
    expect(sanitizeTags(["  a ", "A", "Physics", "b"], 1)).toEqual(["a"])
  })
})
