// @vitest-environment node

import {
  type FeedQuery,
  type FeedSnapshot,
  frontPageQuery,
  type Paper,
  Topic,
  type TopicFilter,
} from "@/api/paper-schema"
import type { ReaderStateRepository } from "@/db/reader-state-repository"
import type { CatalogRefresh } from "@/features/papers/catalog-refresh"
import type { CatalogOrder } from "@/lib/openalex"
import { topicsOf, topicSources } from "@/lib/openalex-taxonomy"
import type { ReaderId } from "@/lib/reader-id"
import { PGlite } from "@electric-sql/pglite"
import * as EffectArray from "effect/Array"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"

const day = 86_400_000
const directories: Array<string> = []

type FeedEffect<A> = Effect.Effect<
  A,
  never,
  ReaderStateRepository | ReaderId | CatalogRefresh
>

/**
 * Loads a fresh module graph, so each test starts with an idle request queue
 * and a closed circuit breaker.
 * @returns The application and repository modules of one graph, and a runner
 * bound to an empty database.
 */
const loadFeed = async () => {
  vi.resetModules()
  const [application, db, reader, refresh] = await Promise.all([
    import("@/features/papers/application"),
    import("@/db/reader-state-repository"),
    import("@/lib/reader-id"),
    import("@/features/papers/catalog-refresh"),
  ])
  const dataDir = await mkdtemp(join(tmpdir(), "academitok-feed-"))
  directories.push(dataDir)

  const run = <A>(effect: FeedEffect<A>) =>
    Effect.runPromise(
      effect.pipe(
        Effect.provide([
          db.ReaderStateRepository.layer,
          refresh.CatalogRefresh.layer,
          Layer.succeed(reader.ReaderId, "reader-under-test"),
        ]),
        Effect.provide(
          ConfigProvider.layer(
            ConfigProvider.fromEnv({
              env: { PGLITE_READER_STATE_DIR: dataDir },
            }),
          ),
        ),
        Effect.scoped,
      ),
    )
  /**
   * Runs an effect as another reader: another cookie.
   * @param readerId - The other reader's id.
   * @returns A function that rebinds an effect to that reader.
   */
  const as =
    (readerId: string) =>
    <A, R>(effect: Effect.Effect<A, never, R | ReaderId>) =>
      Effect.provideService(effect, reader.ReaderId, readerId)
  /** Gives the current reader a signed-in profile without telling the feed anything. */
  const onboard = Effect.gen(function*() {
    const repository = yield* db.ReaderStateRepository
    const readerId = yield* reader.ReaderId
    const now = new Date()
    const tokenHash = `feed-test-${readerId}`
    yield* Effect.promise(() =>
      repository.accounts.requestLink({
        email: `${readerId}@example.org`,
        readerId,
        tokenHash,
        codeHash: `code-${readerId}`,
        now,
        expiresAt: new Date(now.getTime() + 60_000),
      })
    )
    yield* Effect.promise(() =>
      repository.accounts.consumeLink({
        tokenHash,
        readerId,
        now,
      })
    )
    yield* repository.onboard({
      keptPaperIds: [],
      rejectedPaperIds: [],
      skipped: true,
    })
  })
  /**
   * Reads consecutive pages of one session, as a swiping reader would.
   * @param query - Topic and edition order.
   * @param sessionId - Feed session.
   * @param count - Pages to read at most.
   * @returns The pages, stopping early if the feed ends.
   */
  const readPages = (query: FeedQuery, sessionId: string, count: number) =>
    Effect.gen(function*() {
      const pages: Array<FeedSnapshot> = []
      let cursor: string | null = null
      while (pages.length < count) {
        const page: FeedSnapshot = yield* application.getPaperFeedSnapshot({
          query,
          cursor,
          sessionId,
        })
        yield* (yield* refresh.CatalogRefresh).drain
        pages.push(page)
        cursor = page.nextCursor
        if (cursor === null) {
          break
        }
      }
      return pages
    })

  return { application, as, dataDir, db, onboard, readPages, refresh, run }
}

type Call = {
  readonly topic: TopicFilter
  readonly order: CatalogOrder
  readonly page: number
}

/** How long ago each stream's works were published, in days, at the least. */
const streamAges: Record<CatalogOrder, number> = {
  acclaimed: 400,
  rising: 30,
  newest: 1,
  "most-cited": 4_000,
}

const streamCitations: Record<CatalogOrder, number> = {
  acclaimed: 50_000,
  rising: 5_000,
  newest: 0,
  "most-cited": 900_000,
}

const isoDay = (ageInDays: number) =>
  new Date(Date.now() - ageInDays * day).toISOString().slice(0, 10)

const placeAt = (subfield: number) => ({
  subfield: { id: `https://openalex.org/subfields/${subfield}` },
  field: { id: `https://openalex.org/fields/${Math.floor(subfield / 100)}` },
})

// A place in the taxonomy that only the topic's own stream returns.
const placeOf = (topic: Topic) => {
  const { fields = [], subfields = [] } = topicSources[topic]
  const [field] = fields
  return placeAt(field === undefined ? subfields[0] ?? 0 : field * 100 + 99)
}

const readCall = (url: string): Call => {
  const params = new URL(url).searchParams
  const filter = params.get("filter") ?? ""
  const place = /primary_topic\.subfield\.id:(\d+)/.exec(filter)
  const from = /from_publication_date:([\d-]+)/.exec(filter)?.[1]
  const to = /to_publication_date:([\d-]+)/.exec(filter)?.[1] ?? ""
  return {
    topic: place?.[1] === undefined
      ? "All"
      : topicsOf(placeAt(Number(place[1])), [])[0] ?? "All",
    order: params.get("sort") === "publication_date:desc"
      ? "newest"
      : from === undefined
      ? "most-cited"
      : Date.parse(to) - Date.parse(from) > 400 * day
      ? "acclaimed"
      : "rising",
    page: Number(params.get("page")),
  }
}

/** The keyword one work in ten carries, as the source spells it. */
const rareTag = "Rare Finding"

/**
 * Stands in for the source. Every stream of every topic is `depth` pages of a
 * hundred works, most cited first, each classified under the topic asked for;
 * the unfiltered stream deals its works across all topics. One work in ten
 * carries the rare keyword.
 * @param options - How deep each stream runs and when the source is down.
 * @param options.depth - Pages per stream.
 * @param options.down - Says whether a request should fail.
 * @returns Every request the catalog made, in order.
 */
const fakeSource = (
  options: {
    readonly depth?: number
    readonly down?: (call: Call) => boolean
  } = {},
) => {
  const calls: Array<Call> = []
  vi.stubGlobal("fetch", (url: string) => {
    const call = readCall(url)
    calls.push(call)
    if (options.down?.(call) === true) {
      return Promise.reject(new Error("offline"))
    }
    return Promise.resolve(
      new Response(JSON.stringify({
        results: call.page > (options.depth ?? 100)
          ? []
          : EffectArray.makeBy(100, (index) => {
            const topic = call.topic === "All"
              ? Topic.literals[index % Topic.literals.length]
                ?? "Computer Science"
              : call.topic
            const key = [call.topic, topic, call.order, call.page, index]
              .join("-")
              .toLowerCase()
              .replaceAll(" ", "")
            return {
              id: `https://openalex.org/W-${key}`,
              title:
                `${topic} ${call.order} ${call.page} ${index} ${call.topic}`,
              publication_year: Number(
                isoDay(streamAges[call.order] + index).slice(0, 4),
              ),
              publication_date: isoDay(streamAges[call.order] + index),
              authorships: [{ author: { display_name: `Author ${key}` } }],
              // A whole abstract: the catalog turns away a one-line teaser.
              abstract_inverted_index: {
                [key]: [0],
                study: [1],
                finding: EffectArray.makeBy(24, (word) => word + 2),
              },
              keywords: index % 10 === 3
                ? [{ display_name: rareTag }, { display_name: "study" }]
                : [{ display_name: "study" }],
              cited_by_count: Math.max(
                0,
                streamCitations[call.order] - call.page * 100 - index,
              ),
              open_access: { is_oa: true },
              primary_topic: placeOf(topic),
              topics: [placeOf(topic)],
            }
          }),
      })),
    )
  })
  return calls
}

const pooled = (
  id: string,
  topic: Topic,
  overrides: Partial<Paper> = {},
): Paper => ({
  id,
  title: `Paper ${id}`,
  authors: [`Author ${id}`],
  abstract: `Abstract ${id}: ${"what the study measured and found ".repeat(5)}`,
  summary: `Abstract ${id}.`,
  year: Number(isoDay(500).slice(0, 4)),
  publishedOn: isoDay(500),
  venue: `Journal ${id}`,
  establishedJournal: false,
  topics: [topic],
  tags: [],
  access: "open",
  citations: 10,
  readMinutes: 1,
  site: "OpenAlex",
  source: "openalex",
  ...overrides,
})

const ids = (page: { readonly items: FeedSnapshot["items"] }) =>
  page.items.map((item) => item.paper.id)

const primaryTopics = (page: { readonly items: FeedSnapshot["items"] }) =>
  page.items.map((item) => item.paper.topics[0])

afterEach(async () => {
  vi.unstubAllGlobals()
  await Promise.all(
    directories.splice(0).map((directory) =>
      rm(directory, { force: true, recursive: true })
    ),
  )
})

describe("topic supply", () => {
  it("lands on a topic with that topic's own papers, read from the source once", async () => {
    const calls = fakeSource()
    const { application, onboard, run } = await loadFeed()
    const query = {
      ...frontPageQuery,
      topics: ["Anthropology"],
    } as const

    const [first, again] = await run(Effect.gen(function*() {
      yield* onboard
      return [
        yield* application.getPaperFeedSnapshot({
          query,
          cursor: null,
          sessionId: "first",
        }),
        yield* application.getPaperFeedSnapshot({
          query,
          cursor: null,
          sessionId: "again",
        }),
      ] as const
    }))

    expect(calls).toEqual([
      { topic: "Anthropology", order: "acclaimed", page: 1 },
    ])
    expect(first.items).toHaveLength(10)
    expect(new Set(primaryTopics(first))).toEqual(new Set(["Anthropology"]))
    expect(first.origin).toBe("live")
    expect(first.nextCursor).not.toBeNull()
    // The pool now holds the topic: landing on it again asks no one.
    expect(again.origin).toBe("pool")
    expect(again.items).toHaveLength(10)
  })

  it("keeps every topic supplied with its own papers, page after page", {
    timeout: 120_000,
  }, async () => {
    const calls = fakeSource()
    const { onboard, readPages, run } = await loadFeed()

    const byTopic = await run(Effect.gen(function*() {
      yield* onboard
      const read: Array<readonly [Topic, ReadonlyArray<FeedSnapshot>]> = []
      for (const topic of Topic.literals) {
        read.push([
          topic,
          yield* readPages(
            { ...frontPageQuery, topics: [topic] },
            `s-${topic}`,
            3,
          ),
        ])
      }
      return read
    }))

    for (const [topic, pages] of byTopic) {
      const served = pages.flatMap(ids)
      expect(served, topic).toHaveLength(30)
      expect(new Set(served).size, topic).toBe(30)
      expect(new Set(pages.flatMap(primaryTopics)), topic).toEqual(
        new Set([topic]),
      )
      expect(pages.at(-1)?.nextCursor, topic).not.toBeNull()
    }
    // A topic is fetched by its own place in the taxonomy, never as a slice
    // of an unfiltered search.
    expect(calls.some((call) => call.topic === "All")).toBe(false)
    expect(new Set(calls.map((call) => call.topic)).size).toBe(
      Topic.literals.length,
    )
  })

  it("does not end: one topic reads on past three hundred papers", {
    timeout: 120_000,
  }, async () => {
    const calls = fakeSource()
    const { onboard, readPages, run } = await loadFeed()

    const pages = await run(Effect.gen(function*() {
      yield* onboard
      return yield* readPages(
        { ...frontPageQuery, topics: ["Philosophy"] },
        "deep",
        35,
      )
    }))
    const served = pages.flatMap(ids)

    expect(pages).toHaveLength(35)
    expect(pages.every((page) => page.items.length === 10)).toBe(true)
    expect(new Set(served).size).toBe(350)
    // The client asks for each cursor once: a repeated one would end the feed.
    expect(new Set(pages.map((page) => page.nextCursor)).size).toBe(35)
    expect(new Set(pages.flatMap(primaryTopics))).toEqual(
      new Set(["Philosophy"]),
    )
    // The catalog went deeper as the reader did, and never read a page twice.
    const read = calls.map((call) => `${call.order} ${call.page}`)
    expect(new Set(read).size).toBe(read.length)
    expect(read).toEqual(
      expect.arrayContaining(["acclaimed 1", "acclaimed 2", "rising 1"]),
    )
    expect(calls.every((call) => call.topic === "Philosophy")).toBe(true)
  })

  it("honours the newest and most-cited orders from their own streams", {
    timeout: 60_000,
  }, async () => {
    const calls = fakeSource()
    const { onboard, readPages, run } = await loadFeed()

    const [latest, cited] = await run(Effect.gen(function*() {
      yield* onboard
      return [
        yield* readPages(
          { ...frontPageQuery, topics: ["Geology"], sort: "latest" },
          "latest",
          2,
        ),
        yield* readPages(
          { ...frontPageQuery, topics: ["Geology"], sort: "citations" },
          "cited",
          2,
        ),
      ] as const
    }))
    const days = latest.flatMap((page) =>
      page.items.map((item) => item.paper.publishedOn ?? "")
    )
    const counts = cited.flatMap((page) =>
      page.items.map((item) => item.paper.citations)
    )

    expect(days).toHaveLength(20)
    expect(days).toEqual([...days].sort().reverse())
    expect(counts).toHaveLength(20)
    expect(counts).toEqual([...counts].sort((left, right) => right - left))
    expect(new Set(calls.map((call) => call.order))).toEqual(
      new Set(["newest", "most-cited"]),
    )
  })

  it("draws an unfiltered feed from every field, no topic above two a page", {
    timeout: 60_000,
  }, async () => {
    const calls = fakeSource()
    const { application, onboard, run } = await loadFeed()
    const query = frontPageQuery

    const { pages, callsPerPage } = await run(Effect.gen(function*() {
      yield* onboard
      const pages: Array<FeedSnapshot> = []
      const callsPerPage: Array<number> = []
      let cursor: string | null = null
      for (let page = 0; page < 8; page += 1) {
        const before = calls.length
        const snapshot: FeedSnapshot = yield* application
          .getPaperFeedSnapshot({ query, cursor, sessionId: "front" })
        pages.push(snapshot)
        callsPerPage.push(calls.length - before)
        cursor = snapshot.nextCursor
      }
      return { pages, callsPerPage }
    }))

    for (const page of pages) {
      const counts = new Map<string | undefined, number>()
      for (const topic of primaryTopics(page)) {
        counts.set(topic, (counts.get(topic) ?? 0) + 1)
      }
      expect(page.items).toHaveLength(10)
      expect(Math.max(...counts.values())).toBeLessThanOrEqual(2)
    }
    expect(new Set(pages.flatMap(ids)).size).toBe(80)
    expect(new Set(pages.flatMap(primaryTopics)).size).toBeGreaterThanOrEqual(
      12,
    )
    // Landing reads the one page that covers every field; each later page
    // starts up to two nonessential top-ups without waiting for them.
    expect(calls[0]).toEqual({ topic: "All", order: "acclaimed", page: 1 })
    expect(callsPerPage[0]).toBe(1)
    expect(Math.max(...callsPerPage)).toBeLessThanOrEqual(2)
  })

  it("reads a stream's first page again after a day, so new work arrives", async () => {
    const calls = fakeSource()
    const { application, db, onboard, readPages, refresh, run } =
      await loadFeed()
    const query = {
      ...frontPageQuery,
      topics: ["Ecology"],
    } as const

    const heads = await run(Effect.gen(function*() {
      const repository = yield* db.ReaderStateRepository
      yield* onboard
      const [, second] = yield* readPages(query, "daily", 2)
      const fresh = calls.length
      for (const stream of yield* repository.catalogStreams) {
        yield* repository.saveCatalogStream({
          ...stream,
          headFetchedAt: new Date(Date.now() - 2 * day),
        })
      }
      yield* application.getPaperFeedSnapshot({
        query,
        cursor: second?.nextCursor ?? null,
        sessionId: "daily",
      })
      yield* (yield* refresh.CatalogRefresh).drain
      return {
        reread: calls.slice(fresh),
        streams: yield* repository.catalogStreams,
      }
    }))

    expect(heads.reread).toHaveLength(2)
    expect(heads.reread).toEqual(expect.arrayContaining([
      { topic: "Ecology", order: "acclaimed", page: 1 },
      { topic: "Ecology", order: "rising", page: 1 },
    ]))
    expect(
      heads.streams.every((stream) =>
        Date.now() - stream.headFetchedAt.getTime() < day
      ),
    )
      .toBe(true)
    // Rereading the head does not lose the stream's depth.
    expect(heads.streams.every((stream) => stream.pages === 1)).toBe(true)
  })

  it("serves what it holds while the source is down", {
    timeout: 30_000,
  }, async () => {
    let down = false
    fakeSource({ down: () => down })
    const { application, onboard, readPages, run } = await loadFeed()
    const query = {
      ...frontPageQuery,
      topics: ["History"],
    } as const

    const pages = await run(Effect.gen(function*() {
      yield* onboard
      const [first] = yield* readPages(query, "outage", 1)
      down = true
      return [
        first,
        yield* application.getPaperFeedSnapshot({
          query,
          cursor: first?.nextCursor ?? null,
          sessionId: "outage",
        }),
      ] as const
    }))

    expect(pages[1].items).toHaveLength(10)
    expect(pages[1].origin).toBe("pool")
    expect(
      ids(pages[1]).filter((id) =>
        pages[0]?.items.some((item) => item.paper.id === id)
      ),
    )
      .toHaveLength(0)
  })
})

describe("narrowed decks", () => {
  it("serves only the chosen topics, from their own streams, full pages", {
    timeout: 60_000,
  }, async () => {
    const calls = fakeSource()
    const { onboard, readPages, run } = await loadFeed()

    const pages = await run(Effect.gen(function*() {
      yield* onboard
      return yield* readPages(
        { ...frontPageQuery, topics: ["Geology", "History"] },
        "pair",
        3,
      )
    }))
    const served = pages.flatMap(ids)

    expect(pages.every((page) => page.items.length === 10)).toBe(true)
    expect(new Set(served).size).toBe(30)
    expect(new Set(pages.flatMap(primaryTopics)))
      .toEqual(new Set(["Geology", "History"]))
    expect(pages[0]?.query.topics).toEqual(["Geology", "History"])
    expect(new Set(calls.map((call) => call.topic)))
      .toEqual(new Set(["Geology", "History"]))
  })

  it("serves only papers carrying a chosen keyword, from every field", {
    timeout: 60_000,
  }, async () => {
    fakeSource()
    const { onboard, readPages, run } = await loadFeed()

    const pages = await run(Effect.gen(function*() {
      yield* onboard
      return yield* readPages(
        { ...frontPageQuery, tags: ["rare finding"] },
        "tagged",
        3,
      )
    }))
    const served = pages.flatMap((page) => page.items)

    expect(served).toHaveLength(30)
    expect(new Set(served.map((item) => item.paper.id)).size).toBe(30)
    expect(served.every((item) => item.paper.tags.includes(rareTag)))
      .toBe(true)
    expect(new Set(pages.flatMap(primaryTopics)).size).toBeGreaterThan(2)
    expect(pages[0]?.query.tags).toEqual(["rare finding"])
    expect(pages.at(-1)?.nextCursor).not.toBeNull()
  })

  it("never serves nor fetches a hidden topic", {
    timeout: 60_000,
  }, async () => {
    const calls = fakeSource()
    const { onboard, readPages, run } = await loadFeed()
    const hidden: ReadonlyArray<Topic> = ["Computer Science", "Physics"]

    const pages = await run(Effect.gen(function*() {
      yield* onboard
      return yield* readPages(
        { ...frontPageQuery, excludedTopics: hidden },
        "hidden",
        3,
      )
    }))

    expect(pages.every((page) => page.items.length === 10)).toBe(true)
    expect(
      pages.flatMap(primaryTopics).some((topic) =>
        hidden.some((excluded) => excluded === topic)
      ),
    )
      .toBe(false)
    expect(
      calls.some((call) => hidden.some((excluded) => excluded === call.topic)),
    )
      .toBe(false)
  })

  it(
    "serves only the chosen years, read from the all-time stream when they are old",
    {
      timeout: 60_000,
    },
    async () => {
      const calls = fakeSource()
      const { onboard, readPages, run } = await loadFeed()
      // Inside the fake most-cited stream, years before any recent window.
      const year = Number(isoDay(4_050).slice(0, 4))

      const pages = await run(Effect.gen(function*() {
        yield* onboard
        return yield* readPages(
          { ...frontPageQuery, fromYear: year, toYear: year },
          "years",
          2,
        )
      }))
      const served = pages.flatMap((page) => page.items)

      expect(served.length).toBeGreaterThan(0)
      expect(served.every((item) => item.paper.year === year)).toBe(true)
      expect(new Set(calls.map((call) => call.order)))
        .toEqual(new Set(["most-cited"]))
    },
  )
})

describe("trending edition", () => {
  const rising = (id: string, topic: Topic, citations: number) =>
    pooled(id, topic, {
      citations,
      publishedOn: isoDay(30),
      year: Number(isoDay(30).slice(0, 4)),
    })
  // One topic per paper keeps the two-per-topic cap out of the way.
  const feedTopics = Topic.literals.filter((topic) =>
    !["Astronomy", "Chemistry", "Geology"].includes(topic)
  )
  const regulars = feedTopics.slice(0, 14).map((topic, index) =>
    pooled(`regular-${index}`, topic, { citations: index })
  )
  const trending = { ...frontPageQuery, sort: "trending" } as const

  it(
    "opens on what is being picked up across every topic, then pages into the reader's own feed",
    {
      timeout: 30_000,
    },
    async () => {
      fakeSource({ depth: 0 })
      const { application, as, db, onboard, readPages, run } = await loadFeed()

      const result = await run(Effect.gen(function*() {
        const repository = yield* db.ReaderStateRepository
        yield* onboard
        yield* repository.savePapers([
          rising("wire-1", "Astronomy", 9_000),
          rising("wire-2", "Chemistry", 5_000),
          rising("wire-3", "Geology", 40),
          ...regulars,
        ])
        yield* as("reader-b-0001")(
          repository.react({ paperId: "regular-0", kind: "bookmark" }),
        )
        yield* repository.react({ paperId: "wire-1", kind: "hide" })

        return {
          front: yield* application.getPaperFeedSnapshot({
            query: frontPageQuery,
            cursor: null,
          }),
          pages: yield* readPages(trending, "trending", 4),
        }
      }))
      const [first, second, third] = result.pages
      const served = result.pages.flatMap(ids)

      // The lead: rising works by citations per year, then the paper a reader
      // saved this week. wire-1 tops the wire, but this reader hid it.
      expect(ids(first ?? { items: [] }).slice(0, 3)).toEqual([
        "wire-2",
        "wire-3",
        "regular-0",
      ])
      expect(served).not.toContain("wire-1")
      expect(first?.query.sort).toBe("trending")
      // On the front page the same papers are ranked for the reader, not led.
      expect(ids(result.front).slice(0, 3)).not.toEqual([
        "wire-2",
        "wire-3",
        "regular-0",
      ])

      // Past the lead the deck is the regular feed, and it does not repeat.
      expect(first?.items).toHaveLength(10)
      expect(new Set(served).size).toBe(served.length)
      expect(new Set(served)).toEqual(
        new Set(["wire-2", "wire-3", ...regulars.map((paper) => paper.id)]),
      )
      // The feed ends only on a page with nothing left to put on it.
      expect(second?.nextCursor).not.toBeNull()
      expect(third?.items).toHaveLength(0)
      expect(third?.nextCursor).toBeNull()
    },
  )

  it("leads a selected topic with that topic's own rising papers", async () => {
    fakeSource({ depth: 0 })
    const { application, db, onboard, run } = await loadFeed()

    const page = await run(Effect.gen(function*() {
      const repository = yield* db.ReaderStateRepository
      yield* onboard
      yield* repository.savePapers([
        rising("astro-quiet", "Astronomy", 50),
        rising("astro-loud", "Astronomy", 900),
        rising("chem-louder", "Chemistry", 9_000),
        ...EffectArray.makeBy(
          12,
          (index) =>
            pooled(`astro-regular-${index}`, "Astronomy", {
              citations: 20_000 + index,
            }),
        ),
      ])
      return yield* application.getPaperFeedSnapshot({
        query: { ...frontPageQuery, topics: ["Astronomy"], sort: "trending" },
        cursor: null,
        sessionId: "astro",
      })
    }))

    expect(ids(page).slice(0, 2)).toEqual(["astro-loud", "astro-quiet"])
    expect(new Set(primaryTopics(page))).toEqual(new Set(["Astronomy"]))
    expect(page.items).toHaveLength(10)
  })

  it("is led by what readers here picked up when nothing is rising", async () => {
    fakeSource({ depth: 0 })
    const { application, as, db, onboard, run } = await loadFeed()

    const page = await run(Effect.gen(function*() {
      const repository = yield* db.ReaderStateRepository
      yield* onboard
      yield* repository.savePapers(regulars)
      yield* as("reader-b-0001")(
        repository.react({ paperId: "regular-5", kind: "like" }),
      )
      return yield* application.getPaperFeedSnapshot({
        query: trending,
        cursor: null,
        sessionId: "quiet",
      })
    }))

    expect(ids(page)[0]).toBe("regular-5")
    expect(page.items).toHaveLength(10)
  })
})

describe("personal feed", () => {
  it("ranks for the reader behind the cookie, and a new cookie starts clean", async () => {
    fakeSource({ depth: 0 })
    const { application, as, db, onboard, run } = await loadFeed()
    // Equal standing everywhere: only a reader's own history can reorder it.
    const otherTopics = [
      "Computer Science",
      "Biology",
      "Chemistry",
      "Ecology",
      "Geology",
      "History",
    ] as const
    const pool = [
      ...otherTopics.flatMap((topic, index) => [
        pooled(`a-${index}-first`, topic),
        pooled(`a-${index}-second`, topic),
      ]),
      ...EffectArray.makeBy(
        6,
        (index) => pooled(`z-physics-${index}`, "Physics"),
      ),
    ]
    const front = (sessionId: string) =>
      application.getPaperFeedSnapshot({
        query: frontPageQuery,
        cursor: null,
        sessionId,
      })

    const feeds = await run(Effect.gen(function*() {
      const repository = yield* db.ReaderStateRepository
      yield* repository.savePapers(pool)

      // One reader reads and likes two physics papers.
      yield* onboard
      for (const paperId of ["z-physics-0", "z-physics-1"]) {
        yield* repository.track([{
          paperId,
          kind: "view",
          dwellMs: 0,
          position: 0,
          exploration: false,
        }])
        yield* repository.react({ paperId, kind: "like" })
      }
      const stranger = as("another-cookie-0001")
      const cleared = as("cleared-cookie-0001")
      yield* stranger(onboard)
      yield* cleared(onboard)

      return {
        reader: yield* front("reader"),
        stranger: yield* stranger(front("stranger")),
        cleared: yield* cleared(front("cleared")),
      }
    }))

    // The reader's page opens on physics they have not read yet.
    expect(primaryTopics(feeds.reader).slice(0, 2)).toEqual([
      "Physics",
      "Physics",
    ])
    expect(ids(feeds.reader)).not.toContain("z-physics-0")
    // Someone else's cookie sees none of that, and neither does a new one.
    expect(primaryTopics(feeds.stranger).slice(0, 2)).not.toEqual([
      "Physics",
      "Physics",
    ])
    expect(ids(feeds.cleared)).toEqual(ids(feeds.stranger))
  })
})

describe("seen papers", () => {
  const physicsDeck = { ...frontPageQuery, topics: ["Physics" as const] }

  it("keeps a viewed paper out while its impression is kept, then offers it only as a repeat", async () => {
    fakeSource({ depth: 0 })
    const { application, dataDir, db, onboard, run } = await loadFeed()

    await run(Effect.gen(function*() {
      const repository = yield* db.ReaderStateRepository
      yield* repository.savePapers(
        EffectArray.makeBy(
          10,
          (index) => pooled(`physics-${index}`, "Physics"),
        ),
      )
      yield* onboard
      yield* repository.track([{
        paperId: "physics-0",
        kind: "view",
        dwellMs: 0,
        position: 0,
        exploration: false,
      }])
    }))
    // Twenty days on: past the fortnight a view once counted for, and well
    // inside the ninety days an impression is kept.
    const aged = new PGlite(dataDir)
    await aged.exec(
      "UPDATE impressions SET shown_at = now() - interval '20 days'",
    )
    await aged.close()

    const page = await run(application.getPaperFeedSnapshot({
      query: physicsDeck,
      cursor: null,
      sessionId: "later",
    }))

    // Nine papers are new to the reader. The tenth slot goes to the one they
    // have seen, and says so.
    expect(ids(page)).toHaveLength(10)
    expect(
      page.items.filter((item) => item.again).map((item) => item.paper.id),
    )
      .toEqual(["physics-0"])
  })

  it("does not offer again what a reader liked, saved or hid, and offers what they unhid", async () => {
    fakeSource({ depth: 0 })
    const { application, db, onboard, run } = await loadFeed()

    const page = await run(Effect.gen(function*() {
      const repository = yield* db.ReaderStateRepository
      yield* repository.savePapers(
        EffectArray.makeBy(
          13,
          (index) => pooled(`physics-${index}`, "Physics"),
        ),
      )
      yield* onboard
      // None of these was ever shown in the deck: no impression stands
      // behind them, only the reader's own mark.
      yield* repository.react({ paperId: "physics-0", kind: "like" })
      yield* repository.react({ paperId: "physics-1", kind: "bookmark" })
      yield* repository.react({ paperId: "physics-2", kind: "hide" })
      yield* repository.react({ paperId: "physics-3", kind: "hide" })
      // The log orders reactions by `createdAt`, so the undo must land later.
      yield* Effect.sleep("2 millis")
      yield* repository.react({ paperId: "physics-3", kind: "hide" })

      return yield* application.getPaperFeedSnapshot({
        query: physicsDeck,
        cursor: null,
        sessionId: "marks",
      })
    }))

    // Ten papers are left, the unhidden one among them: a full page.
    expect(ids(page)).toHaveLength(10)
    expect(ids(page)).toContain("physics-3")
    for (const marked of ["physics-0", "physics-1", "physics-2"]) {
      expect(ids(page), marked).not.toContain(marked)
    }
  })

  it("never repeats a liked or saved paper even when the pool runs dry and repeats refill the page", async () => {
    fakeSource({ depth: 0 })
    const { application, db, onboard, run } = await loadFeed()

    const page = await run(Effect.gen(function*() {
      const repository = yield* db.ReaderStateRepository
      yield* repository.savePapers(
        EffectArray.makeBy(
          10,
          (index) => pooled(`physics-${index}`, "Physics"),
        ),
      )
      yield* onboard
      // Reader viewed two papers and liked one of them; only 8 unseen papers
      // remain, so repeats try to refill the page.
      yield* repository.track([
        {
          paperId: "physics-0",
          kind: "view",
          dwellMs: 5_000,
          position: 0,
          exploration: false,
        },
        {
          paperId: "physics-1",
          kind: "view",
          dwellMs: 5_000,
          position: 1,
          exploration: false,
        },
      ])
      yield* repository.react({ paperId: "physics-0", kind: "like" })

      return yield* application.getPaperFeedSnapshot({
        query: physicsDeck,
        cursor: null,
        sessionId: "no-liked-repeat",
      })
    }))

    expect(ids(page)).not.toContain("physics-0")
    expect(
      page.items.filter((item) => item.again).map((item) => item.paper.id),
    )
      .toEqual(["physics-1"])
  })

  it("serves a completely new batch of papers on every refresh", async () => {
    fakeSource({ depth: 0 })
    const { application, db, onboard, run } = await loadFeed()

    const batches = await run(Effect.gen(function*() {
      const repository = yield* db.ReaderStateRepository
      yield* repository.savePapers(
        EffectArray.makeBy(
          30,
          (index) => pooled(`physics-${index}`, "Physics"),
        ),
      )
      yield* onboard
      const first = yield* application.getPaperFeedSnapshot({
        query: physicsDeck,
        cursor: null,
      })
      const second = yield* application.getPaperFeedSnapshot({
        query: physicsDeck,
        cursor: null,
      })
      const third = yield* application.getPaperFeedSnapshot({
        query: physicsDeck,
        cursor: null,
      })
      return [ids(first), ids(second), ids(third)] as const
    }))

    expect(batches[0]).toHaveLength(10)
    expect(batches[1]).toHaveLength(10)
    expect(batches[2]).toHaveLength(10)
    expect(new Set([...batches[0], ...batches[1], ...batches[2]]).size).toBe(30)
  })
})

describe("background catalog supply", () => {
  it("returns a pooled continuation before a stalled top-up and stores its result later", async () => {
    const { application, db, onboard, refresh, run } = await loadFeed()
    const started = await Effect.runPromise(Deferred.make<void>())
    const release = await Effect.runPromise(Deferred.make<void>())
    vi.stubGlobal("fetch", async () => {
      await Effect.runPromise(Deferred.succeed(started, undefined))
      await Effect.runPromise(Deferred.await(release))
      return new Response(JSON.stringify({ results: [] }))
    })
    const query = { ...frontPageQuery, topics: ["Physics" as const] }
    await run(
      Effect
        .gen(function*() {
          const repository = yield* db.ReaderStateRepository
          yield* onboard
          yield* repository.savePapers(
            EffectArray.makeBy(
              40,
              (index) => pooled(`ready-${index}`, "Physics"),
            ),
          )
          for (const order of ["acclaimed", "rising"] as const) {
            yield* repository
              .saveCatalogStream({
                topic: "Physics",
                order,
                pages: 1,
                exhausted: false,
                headFetchedAt: new Date(),
              })
          }
          const landing = yield* application
            .getPaperFeedSnapshot({
              query,
              cursor: null,
              sessionId: "background",
            })
          const continuation = yield* application
            .getPaperFeedSnapshot({
              query,
              cursor: landing.nextCursor,
              sessionId: "background",
            })
          expect(continuation.items).toHaveLength(10)
          expect(ids(continuation).some((id) => ids(landing).includes(id)))
            .toBe(false)
          // The response above completed while the source is still blocked.
          yield* Deferred.await(started)
          yield* Deferred.succeed(release, undefined)
          yield* (yield* refresh.CatalogRefresh).drain
          expect(
            (yield* repository.catalogStreams).some((stream) =>
              stream.topic === "Physics" && stream
                  .order === "rising" && stream
                  .pages === 2 && stream
                .exhausted
            ),
          )
            .toBe(true)
        })
        .pipe(Effect.ensuring(Deferred.succeed(release, undefined))),
    )
  })
})

describe("personalised candidate supply", () => {
  it("finds an engaged-author paper below the popularity window, without changing explicit orders", async () => {
    fakeSource({ depth: 0 })
    const { application, db, onboard, run } = await loadFeed()
    const pages = await run(Effect.gen(function*() {
      const repository = yield* db.ReaderStateRepository
      yield* onboard
      const distinctive = {
        authors: ["Engaged Group"],
        abstract: "quantum lattice entanglement tomography ".repeat(12),
        venue: "Distinctive Journal",
      }
      yield* repository.savePapers([
        ...EffectArray.makeBy(
          205,
          (index) =>
            pooled(`popular-${index}`, "Physics", { citations: 5_000 }),
        ),
        pooled("liked-history", "Physics", distinctive),
        pooled("taste-target", "Physics", {
          ...distinctive,
          citations: 0,
          publishedOn: isoDay(700),
        }),
      ])
      for (
        const order of ["acclaimed", "rising", "newest", "most-cited"] as const
      ) {
        yield* repository.saveCatalogStream({
          topic: "Physics",
          order,
          pages: 1,
          exhausted: true,
          headFetchedAt: new Date(),
        })
      }
      yield* repository.react({ paperId: "liked-history", kind: "like" })
      const result: Array<FeedSnapshot> = []
      for (const sort of ["recommended", "citations", "latest"] as const) {
        result.push(
          yield* application.getPaperFeedSnapshot({
            query: { ...frontPageQuery, topics: ["Physics"], sort },
            cursor: null,
            sessionId: `taste-${sort}`,
          }),
        )
      }
      return result
    }))
    expect(ids(pages[0] ?? { items: [] })).toContain("taste-target")
    expect(ids(pages[1] ?? { items: [] })).not.toContain("taste-target")
    expect(ids(pages[2] ?? { items: [] })).not.toContain("taste-target")
  })
})
