import type { Paper } from "@/api/paper-schema"
import { curatedPapers } from "@/data/papers"
import {
  collapseTitleDuplicates,
  estimateReadMinutes,
  fetchOpenAlexPapers,
  fetchTrendingPapers,
  indexToText,
} from "@/lib/openalex"
import { afterEach, describe, expect, it, vi } from "vitest"

afterEach(() => vi.unstubAllGlobals())

const paperWithTitle = (title: string): Paper => ({
  id: title,
  title,
  authors: ["Ada Lovelace"],
  abstract: "An abstract.",
  summary: "An abstract.",
  year: 2024,
  venue: "OpenAlex",
  establishedJournal: false,
  topics: ["Physics"],
  tags: [],
  access: "open",
  citations: 0,
  readMinutes: 1,
  site: "OpenAlex",
  source: "openalex",
})

// One upstream work: the fields a test cares about, laid over the required ones.
const upstreamWork = (id: string, fields: Record<string, unknown>) => ({
  id: `https://openalex.org/${id}`,
  title: `Upstream work ${id}`,
  publication_year: 2025,
  abstract_inverted_index: { [`abstract-${id}`]: [0] },
  ...fields,
})

const venueWork = (id: string, source: Record<string, unknown>) =>
  upstreamWork(id, {
    primary_location: { source },
    keywords: [
      { display_name: " large language models " },
      { display_name: "reasoning" },
      { display_name: "" },
      { display_name: "reasoning" },
      { display_name: "verification" },
      { display_name: "self-reflection" },
      { display_name: "chain-of-thought" },
      { display_name: "a sixth keyword" },
    ],
  })

describe("OpenAlex abstract reconstruction", () => {
  it("preserves position order without duplicating words", () => {
    expect(indexToText({
      reliable: [3],
      feeds: [1],
      research: [2],
      AcademiTok: [0],
    }))
      .toBe("AcademiTok feeds research reliable")
  })

  it("searches for a new topic and tags the returned papers", async () => {
    const fetchMock = vi.fn((_url: string) =>
      Promise.resolve(
        new Response(JSON.stringify({
          results: [{
            id: "https://openalex.org/W42",
            title: "Potsherd stratigraphy",
            publication_year: 2024,
            abstract_inverted_index: { Evidence: [0] },
            open_access: { is_oa: true },
          }],
        })),
      )
    )
    vi.stubGlobal("fetch", fetchMock)

    const papers = await fetchOpenAlexPapers("Archaeology", "recommended", 0)

    expect(
      new URL(fetchMock.mock.calls[0]?.[0] ?? "").searchParams.get("search"),
    )
      .toBe("archaeology")
    expect(
      papers.find((paper) => paper.id === "https://openalex.org/W42")?.topics,
    )
      .toEqual(["Archaeology"])
  })

  it("reuses a catalog page instead of repeating upstream requests", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ results: [] })))
    )
    vi.stubGlobal("fetch", fetchMock)

    await fetchOpenAlexPapers("Psychology", "recommended", 0)
    await fetchOpenAlexPapers("Psychology", "recommended", 1_000)

    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it("prints only what the source returned, linked to the work itself", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(
        new Response(JSON.stringify({
          results: [
            upstreamWork("W1", {
              best_oa_location: {
                landing_page_url: "http://arxiv.org/abs/2505.09388",
              },
              doi: "https://doi.org/10.48550/arxiv.2505.09388",
            }),
            // A host's front page is no source: fall through to the DOI.
            upstreamWork("W2", {
              best_oa_location: { landing_page_url: "https://arxiv.org/" },
              doi: "https://doi.org/10.1000/w2",
              primary_location: {
                landing_page_url: "https://publisher.example/w2",
              },
            }),
            upstreamWork("W3", {
              best_oa_location: { landing_page_url: "https://www.biorxiv.org" },
              primary_location: {
                landing_page_url: "https://publisher.example/w3",
              },
            }),
            upstreamWork("W4", {
              best_oa_location: { landing_page_url: "not a url" },
              primary_location: {
                landing_page_url: "https://pmc.ncbi.nlm.nih.gov/",
              },
            }),
          ],
        })),
      ))

    const papers = await fetchOpenAlexPapers("Geology", "latest", 0)

    expect(papers.map((paper) => [paper.id, paper.externalUrl])).toEqual([
      ["https://openalex.org/W1", "http://arxiv.org/abs/2505.09388"],
      ["https://openalex.org/W2", "https://doi.org/10.1000/w2"],
      ["https://openalex.org/W3", "https://publisher.example/w3"],
      ["https://openalex.org/W4", "https://openalex.org/W4"],
    ])
  })

  it("marks only core journals as established and keeps the source's keywords", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(
        new Response(JSON.stringify({
          results: [
            venueWork("W1", {
              display_name: "Nature",
              type: "journal",
              is_core: true,
            }),
            venueWork("W2", {
              display_name: "arXiv",
              type: "repository",
              is_core: false,
            }),
            venueWork("W3", {
              display_name: "Unlisted Letters",
              type: "journal",
              is_core: false,
            }),
            venueWork("W4", {
              display_name: "Core Proceedings",
              type: "conference",
              is_core: true,
            }),
          ],
        })),
      ))

    const papers = await fetchOpenAlexPapers("History", "latest", 0)

    expect(papers.map((paper) => [paper.venue, paper.establishedJournal]))
      .toEqual([
        ["Nature", true],
        ["arXiv", false],
        ["Unlisted Letters", false],
        ["Core Proceedings", false],
      ])
    expect(papers[0]?.tags).toEqual([
      "large language models",
      "reasoning",
      "verification",
      "self-reflection",
      "chain-of-thought",
    ])
  })

  it("asks for the last twelve months by citation count and fetches them once a day", async () => {
    const fetchMock = vi.fn((_url: string) =>
      Promise.resolve(new Response(JSON.stringify({ results: [] })))
    )
    vi.stubGlobal("fetch", fetchMock)
    const now = Date.UTC(2026, 11, 2, 12)

    const first = await fetchTrendingPapers(now)
    const second = await fetchTrendingPapers(now + 60_000)
    const params = new URL(fetchMock.mock.calls[0]?.[0] ?? "").searchParams

    expect(params.get("sort")).toBe("cited_by_count:desc")
    expect(params.get("filter")).toContain("from_publication_date:2025-12-02")
    expect(params.has("search")).toBe(false)
    expect([first.fresh, second.fresh]).toEqual([true, false])
    expect(fetchMock).toHaveBeenCalledOnce()
  })
})

const words = (count: number) => "word ".repeat(count).trim()

describe("Reading time", () => {
  it("measures the served text at 200 words per minute", () => {
    expect(estimateReadMinutes(words(40))).toBe(1)
    expect(estimateReadMinutes(words(200))).toBe(1)
    expect(estimateReadMinutes(words(900))).toBe(5)
    expect(estimateReadMinutes(words(4_000))).toBe(10)
  })

  it("never reports less than a minute for empty text", () => {
    expect(estimateReadMinutes("")).toBe(1)
  })

  it("derives every seed clipping's read time from its own abstract", () => {
    for (const paper of curatedPapers) {
      expect(paper.readMinutes).toBe(estimateReadMinutes(paper.abstract))
    }
  })
})

describe("Title near-duplicate collapse", () => {
  it("collapses titles differing only in case and punctuation to the first", () => {
    const first = paperWithTitle("Quantum Walks in Disordered Lattices")
    const second = paperWithTitle("quantum walks, in disordered lattices!")

    expect(collapseTitleDuplicates([first, second])).toEqual([first])
  })

  it("collapses titles sharing more than nine tenths of their tokens", () => {
    const first = paperWithTitle(
      "one two three four five six seven eight nine ten",
    )
    const second = paperWithTitle(
      "one two three four five six seven eight nine ten eleven",
    )

    expect(collapseTitleDuplicates([first, second])).toEqual([first])
  })

  it("keeps unrelated titles in input order", () => {
    const papers = [
      paperWithTitle("Glacial retreat in the Andes"),
      paperWithTitle("Neural scaling laws revisited"),
      paperWithTitle("Monetary policy under uncertainty"),
    ]

    expect(collapseTitleDuplicates(papers)).toEqual(papers)
  })

  it("keeps titles at the similarity boundary", () => {
    const first = paperWithTitle("a b c d e f g h i")
    const second = paperWithTitle("a b c d e f g h i trail")

    expect(collapseTitleDuplicates([first, second])).toEqual([first, second])
  })

  it("never collapses distinct one-token titles", () => {
    const first = paperWithTitle("Physics")
    const second = paperWithTitle("Biology")

    expect(collapseTitleDuplicates([first, second])).toEqual([first, second])
  })
})
