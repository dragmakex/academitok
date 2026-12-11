import type { Paper } from "@/api/paper-schema"
import { curatedPapers } from "@/data/papers"
import {
  collapseTitleDuplicates,
  estimateReadMinutes,
  fetchCatalogPage,
  indexToText,
  minAbstractWords,
  topicSubfieldFetchers,
} from "@/lib/openalex"
import { cybersecurityTopicIds } from "@/lib/topic-subfields"
import * as EffectArray from "effect/Array"
import * as Effect from "effect/Effect"
import * as Logger from "effect/Logger"
import { CurrentLogAnnotations } from "effect/References"
import { afterEach, describe, expect, it, vi } from "vitest"

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

// Where a work sits in the source's taxonomy.
const classified = (subfield: number) => ({
  subfield: { id: `https://openalex.org/subfields/${subfield}` },
  field: { id: `https://openalex.org/fields/${Math.floor(subfield / 100)}` },
})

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

/**
 * Inverts a text the way the source ships an abstract: each word with the
 * positions it occupies.
 * @param text - Abstract text.
 * @returns The inverted index.
 */
const invertedIndex = (text: string) => {
  const index: Record<string, Array<number>> = {}
  for (const [position, word] of text.split(" ").entries()) {
    index[word] = [...(index[word] ?? []), position]
  }
  return index
}

// One upstream work: the fields a test cares about, laid over the required ones.
const upstreamWork = (id: string, fields: Record<string, unknown>) => ({
  id: `https://openalex.org/${id}`,
  title: `Upstream work ${id}`,
  publication_year: 2025,
  abstract_inverted_index: invertedIndex(
    `abstract-${id} ${"reports what the study measured and found ".repeat(4)}`
      .trim(),
  ),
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
      { display_name: "a seventh keyword" },
      { display_name: "an eighth keyword" },
      { display_name: "a ninth keyword" },
      { display_name: "a tenth keyword" },
      { display_name: "an eleventh keyword, not stored" },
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

  it("asks for a topic by its place in the taxonomy and files works by their own", async () => {
    const fetchMock = vi.fn((_url: string) =>
      Promise.resolve(
        new Response(JSON.stringify({
          results: [
            upstreamWork("W42", {
              primary_topic: classified(3302),
              topics: [classified(3302), classified(1202), classified(1210)],
            }),
            // Music has no topic here: the work stays unfiled, whatever its
            // secondary subjects are.
            upstreamWork("W43", {
              primary_topic: classified(1210),
              topics: [classified(1210), classified(1202)],
            }),
            // Artificial Intelligence stays within Computer Science.
            upstreamWork("W44", {
              primary_topic: classified(1702),
              topics: [classified(1702), classified(1710)],
            }),
            upstreamWork("W45", {}),
          ],
        })),
      )
    )
    vi.stubGlobal("fetch", fetchMock)
    const now = Date.UTC(2026, 11, 2, 12)

    const page = await fetchCatalogPage("Archaeology", "acclaimed", 3, now)
    const params = new URL(fetchMock.mock.calls[0]?.[0] ?? "").searchParams
    const filter = params.get("filter") ?? ""

    expect(params.has("search")).toBe(false)
    expect(filter).toContain("primary_topic.subfield.id:1204|3302")
    // The source lists works dated years ahead; none of them is asked for.
    expect(filter).toContain("to_publication_date:2026-12-02")
    expect(params.get("page")).toBe("3")
    expect(params.get("select")).toContain("primary_topic")
    expect(page.papers.map((paper) => paper.topics)).toEqual([
      ["Archaeology", "History"],
      [],
      ["Computer Science"],
      [],
    ])
  })

  it("keeps the last author of a byline longer than it prints", async () => {
    const authorships = EffectArray.makeBy(8, (index) => ({
      author: { display_name: `Author ${index + 1}` },
    }))
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({
            results: [upstreamWork("W50", { authorships })],
          })),
        )
      ),
    )

    const page = await fetchCatalogPage(
      "Physics",
      "acclaimed",
      1,
      Date.UTC(2026, 11, 2, 12),
    )

    expect(page.papers[0]?.authors).toEqual([
      "Author 1",
      "Author 2",
      "Author 3",
      "Author 4",
      "Author 5",
      "Author 8",
    ])
  })

  it("asks for a field topic's subfields, its claims elsewhere included, not others'", async () => {
    const fetchMock = vi.fn((_url: string) =>
      Promise.resolve(new Response(JSON.stringify({ results: [] })))
    )
    vi.stubGlobal("fetch", fetchMock)

    await fetchCatalogPage("Computer Science", "acclaimed", 1, 0)
    await fetchCatalogPage("All", "acclaimed", 1, 0)
    const [topicFilter, everything] = fetchMock.mock.calls.map(([url]) =>
      new URL(url).searchParams.get("filter") ?? ""
    )

    const asked =
      (/primary_topic\.subfield\.id:([\d|]+)/.exec(topicFilter)?.[1] ?? "")
        .split("|")
        .map(Number)
    expect(asked).toEqual(
      expect.arrayContaining([1703, 1705, 1802, 2614, 3309]),
    )
    expect(asked).toContain(1702)
    expect(asked).toContain(1707)
    expect(asked).toContain(2207)
    expect(everything).not.toContain("primary_topic")
  })

  it("walks each order of a topic with its own sort and window", async () => {
    const fetchMock = vi.fn((_url: string) =>
      Promise.resolve(new Response(JSON.stringify({ results: [] })))
    )
    vi.stubGlobal("fetch", fetchMock)
    vi.stubEnv("OPENALEX_API_KEY", "a-key")
    const now = Date.UTC(2026, 11, 2, 12)

    for (
      const order of ["acclaimed", "rising", "newest", "most-cited"] as const
    ) {
      await fetchCatalogPage("Physics", order, 1, now)
    }
    const requests = fetchMock.mock.calls.map(([url]) => {
      const params = new URL(url).searchParams
      return [
        params.get("sort"),
        /from_publication_date:([\d-]+)/.exec(params.get("filter") ?? "")?.[1],
      ]
    })

    expect(requests).toEqual([
      ["cited_by_count:desc", "2023-12-03"],
      ["cited_by_count:desc", "2025-12-02"],
      ["publication_date:desc", undefined],
      ["cited_by_count:desc", undefined],
    ])
    expect(
      new URL(fetchMock.mock.calls[0]?.[0] ?? "").searchParams.get("api_key"),
    )
      .toBe("a-key")
  })

  it("shares a page between concurrent readers and keeps no copy of it", async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ results: [] })))
    )
    vi.stubGlobal("fetch", fetchMock)

    await Promise.all([
      fetchCatalogPage("Psychology", "acclaimed", 1, 0),
      fetchCatalogPage("Psychology", "acclaimed", 1, 0),
    ])
    expect(fetchMock).toHaveBeenCalledOnce()

    // The pool is the store: asking again is a decision to read upstream.
    await fetchCatalogPage("Psychology", "acclaimed", 1, 1_000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("reports the end of a stream on a short page", async () => {
    const works = (count: number) =>
      new Response(JSON.stringify({
        results: EffectArray.makeBy(count, (index) =>
          upstreamWork(`W${index}`, {})),
      }))
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(works(100))
        .mockResolvedValueOnce(works(99))
        .mockResolvedValueOnce(works(100)),
    )

    const full = await fetchCatalogPage("Ecology", "newest", 1, 0)
    const short = await fetchCatalogPage("Ecology", "newest", 2, 0)
    // Numbered paging stops at the source's ten-thousandth work.
    const last = await fetchCatalogPage("Ecology", "newest", 100, 0)

    expect([full.exhausted, short.exhausted, last.exhausted]).toEqual([
      false,
      true,
      true,
    ])
    expect(full.papers).toHaveLength(100)
  })

  it("queries OpenAlex core cybersecurity topics and guarantees the Cybersecurity tag", async () => {
    const fetchMock = vi.fn((_url: string) =>
      Promise.resolve(
        new Response(JSON.stringify({
          results: [
            upstreamWork("W-sec-1", {
              title: "Zero-day exploit detection with static analysis",
              keywords: [
                { display_name: "Malware" },
                { display_name: "Intrusion Detection" },
              ],
              primary_topic: {
                subfield: {
                  id: "https://openalex.org/subfields/1705",
                  display_name: "Computer Networks and Communications",
                },
                field: { id: "https://openalex.org/fields/17" },
              },
            }),
            upstreamWork("W-sec-2", {
              title: "Post-quantum cryptography benchmark",
              keywords: [
                { display_name: "cybersecurity" },
                { display_name: "Cryptography" },
              ],
              primary_topic: {
                subfield: {
                  id: "https://openalex.org/subfields/1705",
                  display_name: "Computer Networks and Communications",
                },
                field: { id: "https://openalex.org/fields/17" },
              },
            }),
          ],
        })),
      )
    )
    vi.stubGlobal("fetch", fetchMock)

    const page = await topicSubfieldFetchers.cybersecurity(
      "acclaimed",
      1,
      Date.UTC(2026, 11, 11),
    )

    const requestedUrl = new URL(String(fetchMock.mock.calls[0]?.[0] ?? ""))
    expect(requestedUrl.searchParams.get("filter")).toContain(
      `primary_topic.id:${cybersecurityTopicIds.join("|")}`,
    )
    expect(page.papers).toHaveLength(2)
    expect(page.papers[0]?.topics).toEqual(["Computer Science"])
    expect(page.papers[0]?.tags[0]).toBe("Cybersecurity")
    expect(page.papers[0]?.tags).toContain("Malware")
    // Case-variant already present is kept once without duplication.
    expect(
      page.papers[1]?.tags.filter((tag) =>
        tag.toLowerCase() === "cybersecurity"
      ),
    )
      .toHaveLength(1)
  })

  it("exposes per-subfield fetchers across other broad topics", async () => {
    const fetchMock = vi.fn((_url: string) =>
      Promise.resolve(
        new Response(JSON.stringify({
          results: [
            upstreamWork("W-onc-1", {
              title: "Targeted immunotherapy responses in solid tumors",
              keywords: [{ display_name: "Immunotherapy" }],
              primary_topic: {
                subfield: {
                  id: "https://openalex.org/subfields/2730",
                  display_name: "Oncology",
                },
                field: { id: "https://openalex.org/fields/27" },
              },
            }),
          ],
        })),
      )
    )
    vi.stubGlobal("fetch", fetchMock)

    const page = await topicSubfieldFetchers.oncology(
      "acclaimed",
      1,
      Date.UTC(2026, 11, 11),
    )

    const requestedUrl = new URL(String(fetchMock.mock.calls[0]?.[0] ?? ""))
    expect(requestedUrl.searchParams.get("filter")).toContain(
      "primary_topic.subfield.id:2730|1306",
    )
    expect(page.papers[0]?.topics).toEqual(["Health"])
    expect(page.papers[0]?.tags).toContain("Oncology")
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

    const { papers } = await fetchCatalogPage("Geology", "newest", 1, 0)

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

    const { papers } = await fetchCatalogPage("History", "newest", 1, 0)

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
      "a sixth keyword",
      "a seventh keyword",
      "an eighth keyword",
      "a ninth keyword",
      "a tenth keyword",
    ])
  })

  it("strips broad topic names from keywords and appends a specific primary subfield tag", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(
        new Response(JSON.stringify({
          results: [
            upstreamWork("W60", {
              primary_topic: classified(1702),
              topics: [classified(1702), classified(2003)],
              keywords: [
                { display_name: "Computer Science" },
                { display_name: "Economics" },
                { display_name: "Large Language Models" },
                { display_name: "large language models" },
                { display_name: "Reasoning" },
              ],
            }),
            // A subfield that duplicates its broad topic is not added as a tag.
            upstreamWork("W61", {
              primary_topic: classified(3308),
              keywords: [{ display_name: "Law" }, {
                display_name: "Antitrust",
              }],
            }),
            // Full keyword list still keeps room for the specific primary subfield.
            upstreamWork("W62", {
              primary_topic: classified(2730),
              keywords: [
                { display_name: "k1" },
                { display_name: "k2" },
                { display_name: "k3" },
                { display_name: "k4" },
                { display_name: "k5" },
                { display_name: "k6" },
                { display_name: "k7" },
                { display_name: "k8" },
                { display_name: "k9" },
                { display_name: "k10" },
              ],
            }),
          ],
        })),
      ))

    const { papers } = await fetchCatalogPage(
      "Computer Science",
      "newest",
      1,
      0,
    )

    expect(papers.map((paper) => paper.tags)).toEqual([
      ["Large Language Models", "Reasoning", "Artificial Intelligence"],
      ["Antitrust"],
      ["k1", "k2", "k3", "k4", "k5", "k6", "k7", "k8", "k9", "Oncology"],
    ])
  })
})

const words = (count: number) => "word ".repeat(count).trim()

describe("Teaser abstracts", () => {
  it("drops a work whose abstract is an editor's teaser and keeps a short real one", async () => {
    const teaser = "Research is needed to estimate how jobs may be affected."
    // A JAMA-style summary: short, but a whole abstract.
    const brief = "Importance: language models can perform many tasks."
      + " Objective: to measure exposure of occupations. Findings: about"
      + " eighty percent of workers hold jobs with some exposed tasks, and"
      + " nineteen percent face heavy exposure."
    vi.stubGlobal("fetch", () =>
      Promise.resolve(
        new Response(JSON.stringify({
          results: [
            upstreamWork("W4399848789", {
              title: "GPTs are GPTs: Labor market impact potential of LLMs",
              abstract_inverted_index: invertedIndex(teaser),
            }),
            upstreamWork("W2", {
              abstract_inverted_index: invertedIndex(brief),
            }),
          ],
        })),
      ))

    const { papers } = await fetchCatalogPage("Economics", "newest", 1, 0)

    expect(brief.split(" ").length).toBeGreaterThanOrEqual(minAbstractWords)
    expect(papers.map((paper) => [paper.id, paper.abstract])).toEqual([
      ["https://openalex.org/W2", brief],
    ])
  })
})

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

describe("Catalog breaker warning", () => {
  it("logs one warning naming the source and the streak when the breaker opens", async () => {
    // The breaker is module state: a fresh module keeps it out of other tests.
    vi.resetModules()
    const catalog = await import("@/lib/openalex")
    vi.useFakeTimers({ toFake: ["setTimeout"] })
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(null, { status: 503 }))
    )
    vi.stubGlobal("fetch", fetchMock)

    const logged: Array<unknown> = []
    const logger = Logger.make<unknown, void>(
      ({ fiber, logLevel, message }) => {
        logged.push({
          logLevel,
          message,
          annotations: fiber.getRef(CurrentLogAnnotations),
        })
      },
    )
    const now = Date.UTC(2026, 11, 10, 12)
    const read = (at: number) =>
      Effect
        .tryPromise(() => catalog.fetchCatalogPage("All", "newest", 1, at))
        .pipe(
          Effect.ignore,
          Effect.provide(Logger.layer([logger])),
          Effect.runPromise,
        )

    const failed = read(now)
    await vi.runAllTimersAsync()
    await failed
    // Refused inside the cooldown: the source is not asked and nothing is said.
    await read(now + 60_000)

    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(logged).toEqual([{
      logLevel: "Warn",
      message: ["catalog.breaker.opened"],
      annotations: { source: "openalex", streak: 3 },
    }])
  })
})
