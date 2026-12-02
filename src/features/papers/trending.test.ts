// @vitest-environment node

import type { Paper } from "@/api/paper-schema"
import type { ReaderStateRepository } from "@/db/reader-state-repository"
import { rankTrending } from "@/features/papers/trending"
import type { ReaderId } from "@/lib/reader-id"
import * as EffectArray from "effect/Array"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"

const paper = (
  id: string,
  citations: number,
  year = 2026,
): Paper => ({
  id,
  title: `Paper ${id}`,
  authors: ["Ada Lovelace"],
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
})

const reaction = (
  paperId: string,
  readerId: string,
  kind: string,
  active = true,
) => ({ paperId, readerId, kind, active })

const ids = (papers: ReadonlyArray<Paper>) => papers.map((entry) => entry.id)

describe("trending rank", () => {
  it("orders papers by citations per year in print, not by raw count", () => {
    const ranked = rankTrending(
      [paper("classic", 900, 2017), paper("fresh", 400, 2026)],
      [],
      new Set(),
      2026,
    )

    expect(ids(ranked)).toEqual(["fresh", "classic"])
  })

  it("lifts a paper readers picked up this week over an equally cited one", () => {
    const ranked = rankTrending(
      [paper("a-quiet", 50), paper("b-read", 50)],
      [
        reaction("b-read", "reader-1", "like"),
        reaction("b-read", "reader-2", "bookmark"),
      ],
      new Set(),
      2026,
    )

    expect(ids(ranked)).toEqual(["b-read", "a-quiet"])
  })

  it("counts a reader once per kind and ignores an undone like", () => {
    const papers = [paper("a-undone", 50), paper("b-opened", 50)]
    const ranked = rankTrending(
      papers,
      [
        // Newest first: the undo is the reader's current word on the paper.
        reaction("a-undone", "reader-1", "like", false),
        reaction("a-undone", "reader-1", "like"),
        reaction("b-opened", "reader-2", "open-site"),
      ],
      new Set(),
      2026,
    )
    const repeatedOpens = rankTrending(
      [paper("a-liked", 50), paper("b-opened", 50)],
      [
        reaction("a-liked", "reader-1", "like"),
        reaction("b-opened", "reader-2", "open-site"),
        reaction("b-opened", "reader-2", "open-site"),
        reaction("b-opened", "reader-2", "open-site"),
        reaction("b-opened", "reader-2", "open-site"),
        reaction("b-opened", "reader-2", "open-site"),
      ],
      new Set(),
      2026,
    )

    expect(ids(ranked)).toEqual(["b-opened", "a-undone"])
    expect(ids(repeatedOpens)).toEqual(["a-liked", "b-opened"])
  })

  it("does not let hides or views count as readers picking a paper up", () => {
    const ranked = rankTrending(
      [paper("a-plain", 50), paper("b-hidden-by-many", 50)],
      [
        reaction("b-hidden-by-many", "reader-1", "hide"),
        reaction("b-hidden-by-many", "reader-2", "view"),
      ],
      new Set(),
      2026,
    )

    expect(ids(ranked)).toEqual(["a-plain", "b-hidden-by-many"])
  })

  it("leaves out what the reader hid and prints each paper once", () => {
    const ranked = rankTrending(
      [paper("kept", 10), paper("hidden", 900), paper("kept", 10)],
      [],
      new Set(["hidden"]),
      2026,
    )

    expect(ids(ranked)).toEqual(["kept"])
  })

  it("prints twenty papers at most, and the same twenty every time", () => {
    const papers = EffectArray.makeBy(
      30,
      (index) => paper(`paper-${String(index).padStart(2, "0")}`, 7),
    )
    const ranked = rankTrending(papers, [], new Set(), 2026)

    expect(ranked).toHaveLength(20)
    expect(ids(ranked)).toEqual(ids(papers.slice(0, 20)))
    expect(ids(rankTrending([...papers].reverse(), [], new Set(), 2026)))
      .toEqual(ids(ranked))
  })
})

const directories: Array<string> = []

/**
 * Loads a fresh module graph, so each test starts with an empty catalog cache
 * and a closed circuit breaker.
 * @returns The application, repository and reader modules of one graph.
 */
const loadTrending = async () => {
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

const upstream = (
  works: ReadonlyArray<{ readonly id: string; readonly citations: number }>,
) =>
  new Response(JSON.stringify({
    results: works.map((work) => ({
      id: `https://openalex.org/${work.id}`,
      title: `Upstream ${work.id}`,
      publication_year: new Date().getUTCFullYear(),
      abstract_inverted_index: { [`abstract-${work.id}`]: [0] },
      cited_by_count: work.citations,
      open_access: { is_oa: true },
    })),
  }))

afterEach(async () => {
  vi.unstubAllGlobals()
  await Promise.all(
    directories.splice(0).map((directory) =>
      rm(directory, { force: true, recursive: true })
    ),
  )
})

describe("trending page", () => {
  it("ranks the cited works with this week's reader activity and files them in the pool", async () => {
    const { application, db, reader, run } = await loadTrending()
    const fetchStub = vi.fn((_url: string) =>
      Promise.resolve(upstream([
        { id: "W1", citations: 5_000 },
        { id: "W2", citations: 40 },
        { id: "W3", citations: 40 },
        { id: "W4", citations: 9_000 },
      ]))
    )
    vi.stubGlobal("fetch", fetchStub)

    const result = await run(Effect.gen(function*() {
      const repository = yield* db.ReaderStateRepository
      // Two other readers pick W3 up; the reader under test hides W4.
      yield* Effect.provideService(
        repository.react({
          paperId: "https://openalex.org/W3",
          kind: "like",
        }),
        reader.ReaderId,
        "reader-b-0001",
      )
      yield* Effect.provideService(
        repository.react({
          paperId: "https://openalex.org/W3",
          kind: "bookmark",
        }),
        reader.ReaderId,
        "reader-c-0001",
      )
      yield* repository.react({
        paperId: "https://openalex.org/W4",
        kind: "hide",
      })

      const first = yield* application.getTrendingPapers
      const second = yield* application.getTrendingPapers
      return {
        first,
        second,
        permalink: yield* application.getPaperById("https://openalex.org/W2"),
      }
    }))

    expect(result.first.map((entry) => entry.id)).toEqual([
      "https://openalex.org/W1",
      "https://openalex.org/W3",
      "https://openalex.org/W2",
    ])
    expect(result.second).toEqual(result.first)
    expect(result.permalink?.title).toBe("Upstream W2")
    expect(fetchStub).toHaveBeenCalledOnce()
  })

  it(
    "ranks what is on file when the source is down, and prints nothing when nothing is",
    { timeout: 20_000 },
    async () => {
      const { application, db, run } = await loadTrending()
      vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")))

      const result = await run(Effect.gen(function*() {
        const repository = yield* db.ReaderStateRepository
        const empty = yield* application.getTrendingPapers
        yield* repository.savePapers([
          paper("pooled-low", 3),
          paper("pooled-high", 300),
        ])
        return { empty, pooled: yield* application.getTrendingPapers }
      }))

      expect(result.empty).toEqual([])
      expect(ids(result.pooled)).toEqual(["pooled-high", "pooled-low"])
    },
  )
})
