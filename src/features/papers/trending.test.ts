// @vitest-environment node

import type { FeedItem, FeedRequest } from "@/api/paper-schema"
import type { ReaderStateRepository } from "@/db/reader-state-repository"
import { leadWithTrending } from "@/features/papers/trending"
import type { ReaderId } from "@/lib/reader-id"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"

const feedItem = (
  id: string,
  score: number,
  citations = 0,
  year = 2026,
): FeedItem => ({
  paper: {
    id,
    title: `Paper ${id}`,
    authors: [`Author ${id}`],
    abstract: "An abstract.",
    summary: "An abstract.",
    year,
    venue: "Test Journal",
    establishedJournal: false,
    topics: ["AI"],
    tags: [],
    access: "open",
    citations,
    readMinutes: 1,
    site: "OpenAlex",
    source: "openalex",
  },
  score,
  accessible: true,
  liked: false,
  bookmarked: false,
  hidden: false,
  exploration: false,
  again: false,
})

const reaction = (
  paperId: string,
  readerId: string,
  kind: string,
  active = true,
) => ({ paperId, readerId, kind, active })

const ids = (items: ReadonlyArray<FeedItem>) =>
  items.map((item) => item.paper.id)

describe("trending lead", () => {
  it("leads with the cited works by citations per year, then keeps the feed's order", () => {
    const edition = leadWithTrending(
      [
        feedItem("feed-a", 9),
        feedItem("classic", 3, 900, 2017),
        feedItem("feed-b", 2),
        feedItem("fresh", 1, 400, 2026),
      ],
      new Set(["classic", "fresh"]),
      [],
      2026,
    )

    expect(ids(edition)).toEqual(["fresh", "classic", "feed-a", "feed-b"])
  })

  it("scores every lead paper above the whole feed so paging serves the lead first", () => {
    const edition = leadWithTrending(
      [feedItem("feed-a", 42), feedItem("uncited", 0), feedItem("feed-b", 7)],
      new Set(["uncited"]),
      [],
      2026,
    )

    expect(edition[0]?.paper.id).toBe("uncited")
    expect(edition[0]?.score).toBeGreaterThan(42)
    expect(edition.slice(1).map((item) => item.score)).toEqual([42, 7])
  })

  it("puts a paper readers picked up this week in the lead, above an equally cited one", () => {
    const edition = leadWithTrending(
      [
        feedItem("feed-a", 9),
        feedItem("a-quiet", 1, 50),
        feedItem("b-read", 1, 50),
        feedItem("uncited-but-saved", 1),
      ],
      new Set(["a-quiet", "b-read"]),
      [
        reaction("b-read", "reader-1", "like"),
        reaction("uncited-but-saved", "reader-2", "bookmark"),
      ],
      2026,
    )

    expect(ids(edition)).toEqual([
      "b-read",
      "a-quiet",
      "uncited-but-saved",
      "feed-a",
    ])
  })

  it("counts a reader once per kind and ignores an undone like", () => {
    const undone = leadWithTrending(
      [feedItem("feed-a", 9), feedItem("undone", 1)],
      new Set(),
      [
        // Newest first: the undo is the reader's current word on the paper.
        reaction("undone", "reader-1", "like", false),
        reaction("undone", "reader-1", "like"),
      ],
      2026,
    )
    const repeatedOpens = leadWithTrending(
      [feedItem("a-liked", 1), feedItem("b-opened", 1)],
      new Set(),
      [
        reaction("a-liked", "reader-1", "like"),
        reaction("b-opened", "reader-2", "open-site"),
        reaction("b-opened", "reader-2", "open-site"),
        reaction("b-opened", "reader-2", "open-site"),
        reaction("b-opened", "reader-2", "open-site"),
        reaction("b-opened", "reader-2", "open-site"),
      ],
      2026,
    )

    expect(ids(undone)).toEqual(["feed-a", "undone"])
    expect(ids(repeatedOpens)).toEqual(["a-liked", "b-opened"])
  })

  it("does not let hides or views put a paper in the lead", () => {
    const edition = leadWithTrending(
      [feedItem("feed-a", 9), feedItem("hidden-by-many", 1)],
      new Set(),
      [
        reaction("hidden-by-many", "reader-1", "hide"),
        reaction("hidden-by-many", "reader-2", "view"),
      ],
      2026,
    )

    expect(ids(edition)).toEqual(["feed-a", "hidden-by-many"])
  })

  it("orders equal lead papers the same way on every request", () => {
    const items = [
      feedItem("b", 1, 7),
      feedItem("c", 1, 7),
      feedItem("a", 1, 7),
    ]
    const cited = new Set(["a", "b", "c"])

    expect(ids(leadWithTrending(items, cited, [], 2026)))
      .toEqual(["a", "b", "c"])
    expect(ids(leadWithTrending([...items].reverse(), cited, [], 2026)))
      .toEqual(["a", "b", "c"])
  })
})

const directories: Array<string> = []

/**
 * Loads a fresh module graph, so each test starts with an empty catalog cache
 * and a closed circuit breaker.
 * @returns The application, repository and reader modules of one graph.
 */
const loadFeed = async () => {
  vi.resetModules()
  const [application, db, reader] = await Promise.all([
    import("@/features/papers/application"),
    import("@/db/reader-state-repository"),
    import("@/lib/reader-id"),
  ])
  const dataDir = await mkdtemp(join(tmpdir(), "academitok-trending-"))
  directories.push(dataDir)

  const run = <A>(
    effect: Effect.Effect<A, never, ReaderStateRepository | ReaderId>,
  ) =>
    Effect.runPromise(
      effect.pipe(
        Effect.provide([
          db.ReaderStateRepository.layer,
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

  return { application, db, reader, run }
}

// One topic word per work keeps the page builder's two-per-topic cap out of the way.
const topicWords = [
  "anthropology",
  "archaeology",
  "astronomy",
  "chemistry",
  "ecology",
  "geology",
  "linguistics",
  "neuroscience",
  "philosophy",
  "sociology",
  "mathematics",
  "historiography",
  "engineering",
  "exoplanet",
  "catalysis",
  "biodiversity",
  "seismology",
] as const

const work = (id: string, topicWord: string, citations: number) => ({
  id: `https://openalex.org/${id}`,
  title: `${id} on ${topicWord}`,
  publication_year: new Date().getUTCFullYear(),
  authorships: [{ author: { display_name: `Author ${id}` } }],
  abstract_inverted_index: { [`abstract-${id}`]: [0] },
  cited_by_count: citations,
  open_access: { is_oa: true },
})

const trendingWorks = [
  work("T1", "astronomy", 9_000),
  work("T2", "chemistry", 5_000),
  work("T3", "geology", 40),
]
const feedWorks = topicWords.slice(0, 14).map((topicWord, index) =>
  work(`R${index}`, topicWord, 0)
)

const trendingRequest = (cursor: string | null): FeedRequest => ({
  query: { topic: "All", sort: "trending" },
  cursor,
  sessionId: "trending-session",
})

const openAlex = (id: string) => `https://openalex.org/${id}`

afterEach(async () => {
  vi.unstubAllGlobals()
  await Promise.all(
    directories.splice(0).map((directory) =>
      rm(directory, { force: true, recursive: true })
    ),
  )
})

describe("trending edition", () => {
  it("opens on what is being picked up and pages on into the reader's own feed", async () => {
    const { application, db, reader, run } = await loadFeed()
    const fetchStub = vi.fn((url: string) =>
      Promise.resolve(
        new Response(JSON.stringify({
          results: url.includes("from_publication_date")
            ? trendingWorks
            : feedWorks,
        })),
      )
    )
    vi.stubGlobal("fetch", fetchStub)

    const result = await run(Effect.gen(function*() {
      const repository = yield* db.ReaderStateRepository
      yield* repository.onboard({
        keptPaperIds: [],
        rejectedPaperIds: [],
        skipped: true,
      })
      // The feed must hold R0 before another reader can be seen saving it.
      const front = yield* application.getPaperFeedSnapshot({
        query: { topic: "All", sort: "recommended" },
        cursor: null,
      })
      yield* Effect.provideService(
        repository.react({ paperId: openAlex("R0"), kind: "bookmark" }),
        reader.ReaderId,
        "reader-b-0001",
      )
      yield* repository.react({ paperId: openAlex("T1"), kind: "hide" })

      const first = yield* application.getPaperFeedSnapshot(
        trendingRequest(null),
      )
      const second = yield* application.getPaperFeedSnapshot(
        trendingRequest(first.nextCursor),
      )
      return {
        front,
        first,
        second,
        permalink: yield* application.getPaperById(openAlex("T3")),
      }
    }))

    const firstIds = ids(result.first.items)
    const secondIds = ids(result.second.items)

    // The lead: cited works by citations per year, then the paper a reader
    // saved this week. T1 leads the wire but this reader hid it.
    expect(firstIds.slice(0, 3)).toEqual([
      openAlex("T2"),
      openAlex("T3"),
      openAlex("R0"),
    ])
    expect([...firstIds, ...secondIds]).not.toContain(openAlex("T1"))
    expect(result.first.selectedSort).toBe("trending")
    // The front page never fetched the trending wire.
    expect(ids(result.front.items)).not.toContain(openAlex("T2"))

    // Past the lead the deck is the regular feed, and it does not repeat.
    expect(result.first.items).toHaveLength(10)
    expect(result.first.nextCursor).not.toBeNull()
    expect(secondIds.length).toBeGreaterThan(0)
    expect(secondIds.every((id) => id.startsWith(openAlex("R")))).toBe(true)
    expect(new Set([...firstIds, ...secondIds]).size).toBe(
      firstIds.length + secondIds.length,
    )
    expect(new Set([...firstIds, ...secondIds])).toEqual(
      new Set([
        openAlex("T2"),
        openAlex("T3"),
        ...feedWorks.map((entry) => entry.id),
      ]),
    )

    // A trending paper has a permalink, and the wire was fetched once.
    expect(result.permalink?.title).toBe("T3 on geology")
    expect(
      fetchStub.mock.calls.filter(([url]) =>
        url.includes("from_publication_date")
      ),
    )
      .toHaveLength(1)
  })

  it(
    "falls back to the reader's feed, led by reader activity, when the wire is down",
    { timeout: 20_000 },
    async () => {
      const { application, db, reader, run } = await loadFeed()
      vi.stubGlobal(
        "fetch",
        (url: string) =>
          url.includes("from_publication_date")
            ? Promise.reject(new Error("offline"))
            : Promise.resolve(
              new Response(JSON.stringify({ results: feedWorks })),
            ),
      )

      const page = await run(Effect.gen(function*() {
        const repository = yield* db.ReaderStateRepository
        yield* repository.onboard({
          keptPaperIds: [],
          rejectedPaperIds: [],
          skipped: true,
        })
        yield* application.getPaperFeedSnapshot({
          query: { topic: "All", sort: "recommended" },
          cursor: null,
        })
        yield* Effect.provideService(
          repository.react({ paperId: openAlex("R5"), kind: "like" }),
          reader.ReaderId,
          "reader-b-0001",
        )
        return yield* application.getPaperFeedSnapshot(trendingRequest(null))
      }))

      expect(page.items[0]?.paper.id).toBe(openAlex("R5"))
      expect(page.items).toHaveLength(10)
    },
  )
})
