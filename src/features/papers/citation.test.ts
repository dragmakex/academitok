import type { Paper } from "@/api/paper-schema"
import { describe, expect, it } from "vitest"
import { formatBibtex, formatCitation } from "./citation"

const paperBy = (
  authors: ReadonlyArray<string>,
  year: number,
  title: string,
): Paper => ({
  id: `${authors[0]}-${year}`,
  title,
  authors,
  abstract: "An abstract.",
  summary: "An abstract.",
  year,
  venue: "Journal of Fixtures",
  establishedJournal: false,
  topics: ["AI"],
  tags: [],
  access: "open",
  citations: 0,
  readMinutes: 1,
  site: "OpenAlex",
  source: "openalex",
  externalUrl: "https://example.com/attention",
})

const fixture = [
  paperBy(
    ["Leah Ortiz", "Min Park", "Rohan Iyer"],
    2025,
    "Attention Maps for Transparent Scientific Discovery Agents",
  ),
  paperBy(["Nadia Chen"], 2024, "Fast Protein Folding Signals"),
  paperBy(["Mira Salgado"], 2025, "Carbon-Aware Model Training"),
] as const
const [paper] = fixture

describe("formatCitation", () => {
  it("prints authors, year, title, venue and source URL", () => {
    expect(formatCitation(paper)).toBe(
      "Leah Ortiz; Min Park; Rohan Iyer (2025). "
        + "Attention Maps for Transparent Scientific Discovery Agents. "
        + "Journal of Fixtures. https://example.com/attention",
    )
  })

  it("falls back to the paper id when no source URL exists", () => {
    expect(formatCitation({ ...paper, externalUrl: undefined })).toContain(
      `. ${paper.id}`,
    )
  })
})

describe("formatBibtex", () => {
  it("renders three parseable entries with stable keys", () => {
    const bib = formatBibtex(fixture)
    const entries = bib.split("\n\n")

    expect(entries).toHaveLength(3)
    expect(bib).toBe(formatBibtex(fixture))
    for (const entry of entries) {
      expect(entry.startsWith("@article{")).toBe(true)
      expect(entry.endsWith("}")).toBe(true)
      expect((entry.match(/{/g) ?? []).length).toBe(
        (entry.match(/}/g) ?? []).length,
      )
      expect(entry).toContain("  title = {")
      expect(entry).toContain("  year = {")
    }
    expect(entries.map((entry) => entry.split("{")[1]?.split(",")[0]))
      .toEqual(["Ortiz2025attention", "Chen2024fast", "Salgado2025carbon"])
  })

  it("maps doi.org sources to the doi field", () => {
    const bib = formatBibtex([{
      ...paper,
      externalUrl: "https://doi.org/10.1145/1234.5678",
    }])

    expect(bib).toContain("  doi = {10.1145/1234.5678}")
    expect(bib).toContain("@article{Ortiz2025attention,")
  })

  it("disambiguates colliding keys and escapes braces", () => {
    const bib = formatBibtex([
      { ...paper, title: "Braces {and} \\ backslash" },
      { ...paper, id: "duplicate", title: "Braces {and} \\ backslash" },
    ])

    expect(bib).toContain("@article{Ortiz2025braces,")
    expect(bib).toContain("@article{Ortiz2025braces2,")
    expect(bib).toContain(String.raw`title = {Braces \{and\} \\ backslash}`)
  })

  it("falls back to the paper id when metadata yields no key", () => {
    const bib = formatBibtex([{
      ...paper,
      authors: [],
      title: "!!!",
      id: "fallback-id",
    }])

    expect(bib).toContain("@article{fallbackid,")
  })

  it("renders an empty document for an empty set", () => {
    expect(formatBibtex([])).toBe("")
  })
})
