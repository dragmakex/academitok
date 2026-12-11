// @vitest-environment node

import { migrations } from "@/db/migrations"
import {
  impressionCutoff,
  pingReaderStateRepository,
  ReaderStateRepository,
} from "@/db/reader-state-repository"
import { PgliteLockError } from "@/db/reader-state-repository"
import { savedPaperIds } from "@/features/papers/recommendation"
import { defaultReaderId, ReaderId } from "@/lib/reader-id"
import { PGlite } from "@electric-sql/pglite"
import * as EffectArray from "effect/Array"
import * as Cause from "effect/Cause"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import * as Layer from "effect/Layer"
import { spawn } from "node:child_process"
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"

const directories: Array<string> = []

// An abstract long enough to stay pooled: the boot sweep drops teasers.
const fullAbstract = (id: string) =>
  `Abstract ${id}: ${"a finding the paper states in full ".repeat(4).trim()}.`

// A dated pool paper; only what a window ranks and filters by varies.
const pooledPaper = (
  id: string,
  topics: ReadonlyArray<"Computer Science" | "Health" | "Physics">,
  citations: number,
  publishedOn: string | undefined = "2025-06-01",
) => ({
  id,
  title: `Paper ${id}`,
  authors: [`Author ${id}`],
  abstract: fullAbstract(id),
  summary: `Summary ${id}.`,
  year: Number(publishedOn?.slice(0, 4) ?? 2025),
  publishedOn,
  venue: "Pool Journal",
  establishedJournal: false,
  topics: [...topics],
  tags: [],
  access: "open" as const,
  citations,
  readMinutes: 1,
  site: "OpenAlex" as const,
  source: "openalex" as const,
})

const event = (
  paperId: string,
  kind: "view" | "dwell" | "read-through",
  dwellMs = 0,
) => ({ paperId, kind, dwellMs, position: 0, exploration: false })

const paperIds = (papers: ReadonlyArray<{ readonly id: string }>) =>
  papers.map((paper) => paper.id)

const provideDatabase = <A>(
  dataDir: string,
  effect: Effect.Effect<A, never, ReaderStateRepository | ReaderId>,
) =>
  effect.pipe(
    Effect.provide([
      ReaderStateRepository.layer,
      Layer.succeed(ReaderId, defaultReaderId),
    ]),
    Effect.provide(
      ConfigProvider.layer(
        ConfigProvider.fromEnv({
          env: { PGLITE_READER_STATE_DIR: dataDir },
        }),
      ),
    ),
    Effect.scoped,
  )

const runWithDatabase = <A>(
  dataDir: string,
  effect: Effect.Effect<A, never, ReaderStateRepository | ReaderId>,
) => Effect.runPromise(provideDatabase(dataDir, effect))

const runWithDatabaseExit = <A>(
  dataDir: string,
  effect: Effect.Effect<A, never, ReaderStateRepository | ReaderId>,
) => Effect.runPromiseExit(provideDatabase(dataDir, effect))

afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) =>
      rm(directory, { force: true, recursive: true })
    ),
  )
})

const inspectRetention = async (dataDir: string) => {
  const inspection = new PGlite(dataDir)
  const impressions = await inspection.query<{ id: string }>(
    "SELECT id FROM impressions ORDER BY id",
  )
  const reactions = await inspection.query<{ id: string }>(
    "SELECT id FROM reactions ORDER BY id",
  )
  await inspection.close()
  return {
    impressions: impressions.rows.map((row) => row.id),
    reactions: reactions.rows.map((row) => row.id),
  }
}

const inspectLedger = async (dataDir: string) => {
  const inspection = new PGlite(dataDir)
  const ledger = await inspection.query<{ id: string; applied_at: Date }>(
    "SELECT id, applied_at FROM schema_migrations ORDER BY id",
  )
  await inspection.close()
  return ledger.rows
}

describe("ReaderStateRepository", () => {
  it("persists onboarding picks and accepts an explicit skip", async () => {
    const picksDir = await mkdtemp(join(tmpdir(), "academitok-onboarding-"))
    const skipDir = await mkdtemp(join(tmpdir(), "academitok-onboarding-skip-"))
    directories.push(picksDir, skipDir)

    const fresh = await runWithDatabase(
      picksDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        const state = yield* repository.load
        yield* repository.onboard({
          keptPaperIds: ["1", "2", "3", "4", "5"],
          rejectedPaperIds: ["6", "7"],
          skipped: false,
        })
        return state
      }),
    )
    expect(fresh.profile).toBeNull()

    const onboarded = await runWithDatabase(
      picksDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        return yield* repository.load
      }),
    )
    expect(onboarded.profile).toMatchObject({
      name: "Guest Reader",
      interests: [],
    })
    expect(onboarded.reactions).toEqual(expect.arrayContaining([
      expect.objectContaining({ paperId: "1", kind: "onboard-keep" }),
      expect.objectContaining({ paperId: "6", kind: "onboard-reject" }),
    ]))

    const skipped = await runWithDatabase(
      skipDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.onboard({
          keptPaperIds: [],
          rejectedPaperIds: [],
          skipped: true,
        })
        return yield* repository.load
      }),
    )
    expect(skipped.profile).not.toBeNull()
    expect(skipped.reactions).toEqual([])
    // Three PGlite boots; under coverage instrumentation they outrun the 5s default.
  }, 15_000)

  it("migrates the JSON source once and preserves normalized events across restarts", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-reader-state-"))
    directories.push(dataDir)
    const sourceState = {
      profile: {
        name: "Ada",
        institution: "MIT",
        interests: ["Computer Science", "Health"],
      },
      reactions: [
        {
          paperId: "paper-1",
          kind: "bookmark",
          active: true,
          timestamp: 2_000,
        },
        {
          paperId: "paper-2",
          kind: "hide",
          active: true,
          timestamp: 1_000,
        },
      ],
    }
    const seed = new PGlite(dataDir)
    await seed.exec(`
      CREATE TABLE reader_state (
        id text PRIMARY KEY,
        state_json text NOT NULL,
        updated_at timestamptz NOT NULL
      )
    `)
    await seed.query(
      "INSERT INTO reader_state VALUES ($1, $2, $3)",
      ["singleton", JSON.stringify(sourceState), new Date()],
    )
    await seed.close()

    const firstLoad = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        const state = yield* repository.load
        yield* repository.react({ paperId: "paper-3", kind: "like" })
        yield* repository.track([{
          paperId: "paper-3",
          kind: "view",
          dwellMs: 0,
          position: 4,
          exploration: true,
        }])
        yield* repository.track([{
          paperId: "paper-3",
          kind: "dwell",
          dwellMs: 8_000,
          position: 4,
          exploration: true,
        }])
        return state
      }),
    )

    expect(firstLoad.profile?.name).toBe("Ada")
    expect(firstLoad.reactions.map(({ kind }) => kind)).toEqual([
      "bookmark",
      "hide",
    ])

    const restarted = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        return yield* repository.load
      }),
    )
    expect(restarted.profile?.interests).toEqual(["Computer Science", "Health"])
    expect(restarted.reactions).toEqual(expect.arrayContaining([
      expect.objectContaining({
        paperId: "paper-1",
        kind: "bookmark",
        active: true,
      }),
      expect.objectContaining({
        paperId: "paper-2",
        kind: "hide",
        active: true,
      }),
      expect.objectContaining({
        paperId: "paper-3",
        kind: "like",
        active: true,
      }),
      expect.objectContaining({
        paperId: "paper-3",
        kind: "dwell",
        dwellMs: 8_000,
      }),
    ]))

    const inspection = new PGlite(dataDir)
    const sourceRows = await inspection.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM reader_state",
    )
    const impressionRows = await inspection.query<{
      dwell_ms: number
      exploration: boolean
      position: number
    }>("SELECT dwell_ms, exploration, position FROM impressions")
    await inspection.close()

    expect(sourceRows.rows[0]?.count).toBe(0)
    expect(impressionRows.rows).toEqual([{
      dwell_ms: 8_000,
      exploration: true,
      position: 4,
    }])
  })

  it("persists feed session progress and starts a fresh session clean", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-feed-session-"))
    directories.push(dataDir)

    await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.saveFeedSession(
          "session-a",
          ["paper-1", "paper-2"],
          null,
        )
      }),
    )

    const sessions = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        return {
          saved: yield* repository.loadFeedSession("session-a"),
          fresh: yield* repository.loadFeedSession("session-b"),
        }
      }),
    )

    expect(sessions.saved).toEqual(["paper-1", "paper-2"])
    expect(sessions.fresh).toEqual([])
  })

  it("keeps a read at the source as the reader's own act, with how long it lasted", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-read-through-"))
    directories.push(dataDir)

    const state = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.track([{
          paperId: "paper-1",
          kind: "read-through",
          dwellMs: 240_000,
          position: 2,
          exploration: false,
        }])
        return yield* repository.load
      }),
    )

    const events = state.reactions.filter(({ paperId }) =>
      paperId === "paper-1"
    )
    expect(events).toEqual([
      expect.objectContaining({
        kind: "read-through",
        active: true,
        dwellMs: 240_000,
      }),
    ])
  })

  it("writes a flush of showings as the reader lived them, completing an earlier one", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-flush-"))
    directories.push(dataDir)

    const state = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        // An earlier flush ended on a showing not yet timed.
        yield* repository.track([event("carried", "view")])
        yield* repository.track([
          event("carried", "dwell", 9_000),
          event("read", "view"),
          event("read", "dwell", 12_000),
          event("glimpsed", "view"),
          event("read", "read-through", 180_000),
        ])
        return yield* repository.load
      }),
    )
    const told = (paperId: string) =>
      state
        .reactions
        .filter((reaction) => reaction.paperId === paperId)
        .map(({ dwellMs, kind }) => `${kind} ${dwellMs ?? "-"}`)
        .sort()

    // The late dwell completes the stored showing: one showing, not two.
    expect(told("carried")).toEqual(["dwell 9000", "view -"])
    expect(told("read")).toEqual([
      "dwell 12000",
      "read-through 180000",
      "view -",
    ])
    expect(told("glimpsed")).toEqual(["view -"])
  })

  it("builds a reader's state from their newest showings and every mark that stands", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-bounded-load-"))
    directories.push(dataDir)

    // First pass creates the tables the seed below writes into.
    await runWithDatabase(dataDir, Effect.void)
    const seeding = new PGlite(dataDir)
    await seeding.exec(`
      INSERT INTO impressions
        (id, reader_id, paper_id, shown_at, dwell_ms, position, exploration)
      SELECT 'shown-' || n, 'singleton', 'paper-' || n,
        now() - n * interval '1 minute', NULL, 0, false
      FROM generate_series(1, 600) AS n;
      INSERT INTO reactions
        (id, reader_id, paper_id, kind, active, created_at)
      VALUES
        ('liked-long-ago', 'singleton', 'old-favourite', 'like', true,
          now() - interval '80 days'),
        ('saved', 'singleton', 'shelf', 'bookmark', true,
          now() - interval '3 days'),
        ('unsaved', 'singleton', 'shelf', 'bookmark', false,
          now() - interval '2 days'),
        ('saved-again', 'singleton', 'shelf', 'bookmark', true,
          now() - interval '1 day'),
        ('liked', 'singleton', 'regret', 'like', true,
          now() - interval '2 days'),
        ('unliked', 'singleton', 'regret', 'like', false,
          now() - interval '1 day');
    `)
    await seeding.close()

    const state = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        return yield* repository.load
      }),
    )
    const shown = state
      .reactions
      .filter(({ kind }) => kind === "view")
      .map(({ paperId }) => paperId)
    const marks = state
      .reactions
      .filter(({ kind }) => kind !== "view")
      .map(({ active, kind, paperId }) => ({ paperId, kind, active }))
      .sort((left, right) => left.paperId.localeCompare(right.paperId))

    // The showings are a bounded slice: the newest is there, the oldest not.
    expect(shown).toContain("paper-1")
    expect(shown).not.toContain("paper-600")
    // A mark is not: however old or often toggled, it is there once, as it
    // stands now.
    expect(marks).toEqual([
      { paperId: "old-favourite", kind: "like", active: true },
      { paperId: "regret", kind: "like", active: false },
      { paperId: "shelf", kind: "bookmark", active: true },
    ])
  })

  it("keeps two readers' saves and feed sessions apart", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-readers-"))
    directories.push(dataDir)

    const readerA = "0f8c7f4e-1c3e-4f22-9a1a-9b4b1c0a1d11"
    const readerB = "7b2c9d10-4a55-4f8e-8c1f-2d6e3a5b7c99"
    const asReader = <A, E, R>(
      readerId: string,
      effect: Effect.Effect<A, E, ReaderId | R>,
    ): Effect.Effect<A, E, R> =>
      Effect.provideService(effect, ReaderId, readerId)

    const result = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository

        yield* asReader(
          readerA,
          repository.react({ paperId: "paper-1", kind: "bookmark" }),
        )
        yield* asReader(
          readerA,
          repository.saveFeedSession("shared", ["paper-1"], null),
        )
        yield* asReader(
          readerB,
          repository.react({ paperId: "paper-2", kind: "bookmark" }),
        )

        return {
          a: savedPaperIds(yield* asReader(readerA, repository.load)),
          b: savedPaperIds(yield* asReader(readerB, repository.load)),
          aSession: yield* asReader(
            readerA,
            repository.loadFeedSession("shared"),
          ),
          bSession: yield* asReader(
            readerB,
            repository.loadFeedSession("shared"),
          ),
        }
      }),
    )

    expect(result.a).toEqual(["paper-1"])
    expect(result.b).toEqual(["paper-2"])
    expect(result.aSession).toEqual(["paper-1"])
    expect(result.bSession).toEqual([])
  })

  it("counts the readers who filed a clipping and skips undone saves", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-audience-"))
    directories.push(dataDir)
    const readerA = "0f8c7f4e-1c3e-4f22-9a1a-9b4b1c0a1d11"
    const readerB = "7b2c9d10-4a55-4f8e-8c1f-2d6e3a5b7c99"
    const readerC = "9d4e5f60-7b88-4c99-8d1e-3f2a4b5c6d77"
    const asReader = <A, E, R>(
      readerId: string,
      effect: Effect.Effect<A, E, ReaderId | R>,
    ): Effect.Effect<A, E, R> =>
      Effect.provideService(effect, ReaderId, readerId)

    const counts = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        const file = (readerId: string, paperId: string) =>
          asReader(readerId, repository.react({ paperId, kind: "bookmark" }))

        yield* file(readerA, "paper-1")
        yield* file(readerB, "paper-1")
        const twoReaders = yield* repository.savedByReaders("paper-1")
        yield* file(readerC, "paper-2")
        // The log orders filings by `createdAt`, so the undo must land later.
        yield* Effect.sleep("2 millis")
        yield* file(readerC, "paper-2")

        return {
          twoReaders,
          undone: yield* repository.savedByReaders("paper-2"),
          unfiled: yield* repository.savedByReaders("paper-3"),
        }
      }),
    )

    expect(counts.twoReaders).toBe(2)
    expect(counts.undone).toBe(0)
    expect(counts.unfiled).toBe(0)
  })

  it("counts the readers who opened a clipping's source, once each", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-opened-"))
    directories.push(dataDir)
    const readerA = "21b6c8d4-3e2f-4a77-9b55-8c1d0e2f4a66"
    const readerB = "5a3f1e70-9c48-4d26-b8e1-7f0a2c6d9e33"
    const readerC = "c47e2b91-0a63-4f58-9d14-6e8b3a0f7d22"
    const asReader = <A, E, R>(
      readerId: string,
      effect: Effect.Effect<A, E, ReaderId | R>,
    ): Effect.Effect<A, E, R> =>
      Effect.provideService(effect, ReaderId, readerId)

    const counts = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        const open = (readerId: string, paperId: string) =>
          asReader(readerId, repository.react({ paperId, kind: "open-site" }))

        yield* open(readerA, "paper-1")
        yield* open(readerB, "paper-1")
        yield* open(readerA, "paper-1")

        return {
          twoReaders: yield* repository.openedByReaders("paper-1"),
          strangerSees: yield* asReader(
            readerC,
            repository.openedByReaders("paper-1"),
          ),
          unopened: yield* asReader(
            readerC,
            repository.openedByReaders("paper-2"),
          ),
        }
      }),
    )

    expect(counts.twoReaders).toBe(2)
    expect(counts.strangerSees).toBe(2)
    expect(counts.unopened).toBe(0)
  })

  it("counts the readers who liked a clipping, once each", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-liked-"))
    directories.push(dataDir)
    const readerA = "3e5a7c91-2b04-4d68-8f17-0a9c6e4b2d18"
    const readerB = "6b8d0f23-5c47-4e91-a026-1d3f8b5c7e44"
    const readerC = "8c1e3a65-7d92-4b05-9e38-2f4a6c8d1b07"
    const asReader = <A, E, R>(
      readerId: string,
      effect: Effect.Effect<A, E, ReaderId | R>,
    ): Effect.Effect<A, E, R> =>
      Effect.provideService(effect, ReaderId, readerId)

    const counts = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        const like = (readerId: string, paperId: string) =>
          asReader(readerId, repository.react({ paperId, kind: "like" }))

        yield* like(readerA, "paper-1")
        yield* like(readerB, "paper-1")
        const twoReaders = yield* repository.likedByReaders("paper-1")
        yield* like(readerC, "paper-2")
        // The log orders reactions by `createdAt`, so the undo must land later.
        yield* Effect.sleep("2 millis")
        yield* like(readerC, "paper-2")

        return {
          twoReaders,
          strangerSees: yield* asReader(
            readerC,
            repository.likedByReaders("paper-1"),
          ),
          undone: yield* repository.likedByReaders("paper-2"),
          unliked: yield* repository.likedByReaders("paper-3"),
        }
      }),
    )

    expect(counts.twoReaders).toBe(2)
    expect(counts.strangerSees).toBe(2)
    expect(counts.undone).toBe(0)
    expect(counts.unliked).toBe(0)
  })

  it("counts the readers who hid a clipping, once each", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-hidden-"))
    directories.push(dataDir)
    const readerA = "0c4d8b17-6e29-4f53-a8d0-31b7e5c9f242"
    const readerB = "7d2f9a40-8b15-4c67-9e02-5a1d3f8b6c94"
    const readerC = "4e9b1c72-3a58-4d06-b7f1-9c2e6a0d8b35"
    const asReader = <A, E, R>(
      readerId: string,
      effect: Effect.Effect<A, E, ReaderId | R>,
    ): Effect.Effect<A, E, R> =>
      Effect.provideService(effect, ReaderId, readerId)

    const counts = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        const hide = (readerId: string, paperId: string) =>
          asReader(readerId, repository.react({ paperId, kind: "hide" }))

        yield* hide(readerA, "paper-1")
        yield* hide(readerB, "paper-1")
        const twoReaders = yield* repository.hiddenByReaders("paper-1")
        yield* hide(readerC, "paper-2")
        // The log orders reactions by `createdAt`, so the undo must land later.
        yield* Effect.sleep("2 millis")
        yield* hide(readerC, "paper-2")

        return {
          twoReaders,
          strangerSees: yield* asReader(
            readerC,
            repository.hiddenByReaders("paper-1"),
          ),
          undone: yield* repository.hiddenByReaders("paper-2"),
          unhidden: yield* repository.hiddenByReaders("paper-3"),
        }
      }),
    )

    expect(counts.twoReaders).toBe(2)
    expect(counts.strangerSees).toBe(2)
    expect(counts.undone).toBe(0)
    expect(counts.unhidden).toBe(0)
  })

  it("puts the impression retention boundary 90 days before now", () => {
    const now = new Date("2026-05-01T12:00:00.000Z")
    expect(now.getTime() - impressionCutoff(now).getTime()).toBe(
      90 * 24 * 60 * 60 * 1000,
    )
  })

  it("sweeps impressions and reads at the source older than 90 days and keeps other reactions", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-retention-"))
    directories.push(dataDir)

    // First pass creates the tables the seed below writes into.
    await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.saveFeedSession("seed-session", [], null)
      }),
    )

    const seeding = new PGlite(dataDir)
    await seeding.exec(`
      INSERT INTO reader_profiles (id, name, institution, beats, onboarded_at)
      VALUES ('singleton', 'Guest Reader', 'Guest', '[]'::jsonb, now());
      INSERT INTO impressions
        (id, reader_id, paper_id, shown_at, dwell_ms, position, exploration)
      VALUES
        ('old-impression', 'singleton', 'paper-old',
          now() - interval '91 days', 4000, 0, false),
        ('recent-impression', 'singleton', 'paper-recent',
          now() - interval '89 days', 5000, 1, false);
      INSERT INTO reactions
        (id, reader_id, paper_id, kind, active, dwell_ms, created_at)
      VALUES
        ('old-reaction', 'singleton', 'paper-old', 'like', true, NULL,
          now() - interval '400 days'),
        ('old-read', 'singleton', 'paper-old', 'read-through', true, 240000,
          now() - interval '91 days'),
        ('recent-read', 'singleton', 'paper-recent', 'read-through', true,
          240000, now() - interval '89 days');
    `)
    await seeding.close()

    const sweep = () =>
      runWithDatabase(
        dataDir,
        Effect.gen(function*() {
          const repository = yield* ReaderStateRepository
          yield* repository.loadFeedSession("sweep-session")
        }),
      )

    await sweep()
    const afterFirst = await inspectRetention(dataDir)
    await sweep()
    const afterSecond = await inspectRetention(dataDir)

    const kept = {
      impressions: ["recent-impression"],
      reactions: ["old-reaction", "recent-read"],
    }
    expect(afterFirst).toEqual(kept)
    expect(afterSecond).toEqual(kept)
  })

  it("sweeps at most once an hour in one process, and reads no expired session meanwhile", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-sweep-gate-"))
    directories.push(dataDir)
    const minute = 60 * 1000
    const day = 24 * 60 * minute
    const start = Date.UTC(2026, 0, 1)

    vi.useFakeTimers({ toFake: ["Date"] })
    try {
      vi.setSystemTime(start)
      const seen = await runWithDatabase(
        dataDir,
        Effect.gen(function*() {
          const repository = yield* ReaderStateRepository
          const shown = Effect.map(
            repository.load,
            (state) =>
              state.reactions.some(({ paperId }) => paperId === "paper-1"),
          )
          yield* repository.track([event("paper-1", "view")])
          vi.setSystemTime(start + 89 * day)
          yield* repository.saveFeedSession("reading", ["paper-1"], null)

          // Half an hour before the showing turns 90 days old, and the
          // session a day: the process's first sweep keeps both.
          vi.setSystemTime(start + 90 * day - 30 * minute)
          const live = yield* repository.loadFeedSession("reading")
          const early = yield* shown
          // Forty minutes on both are past their keep and the hour is not up.
          vi.setSystemTime(start + 90 * day + 10 * minute)
          const expired = yield* repository.loadFeedSession("reading")
          const waiting = yield* shown
          // Once the hour is up, the next request sweeps.
          vi.setSystemTime(start + 90 * day + 30 * minute)
          yield* repository.loadFeedSession("reading")
          return { live, early, expired, waiting, swept: yield* shown }
        }),
      )

      expect(seen).toEqual({
        live: ["paper-1"],
        early: true,
        expired: [],
        waiting: true,
        swept: false,
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it("keeps a local paper pool so saved papers resolve by id", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-pool-"))
    directories.push(dataDir)
    const paper = {
      id: "pool-paper-1",
      title: "A Pooled Paper",
      authors: ["Ada Lovelace"],
      abstract: fullAbstract("pool-paper-1"),
      summary: "A pooled summary.",
      year: 2025,
      venue: "Pool Journal",
      establishedJournal: true,
      topics: ["Computer Science"],
      tags: ["pooling", "caches"],
      access: "institution",
      allowedInstitutions: ["MIT"],
      citations: 7,
      readMinutes: 4,
      site: "OpenAlex",
      source: "openalex",
      externalUrl: "https://example.com/pool-paper-1",
    } as const

    await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.savePapers([paper])
        yield* repository.savePapers([paper])
      }),
    )

    const pooled = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        return {
          single: yield* repository.papersByIds(["pool-paper-1"]),
          missing: yield* repository.papersByIds(["nope"]),
          none: yield* repository.papersByIds([]),
        }
      }),
    )

    expect(pooled.single).toEqual([paper])
    expect(pooled.missing).toEqual([])
    expect(pooled.none).toEqual([])
  })

  it("reads a paper from memory until it is stored again", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-pool-memory-"))
    directories.push(dataDir)
    const fetched = pooledPaper("refetched", ["Computer Science"], 10)

    const read = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.savePapers([fetched])
        const [first] = yield* repository.papersByIds(["refetched"])
        const [second] = yield* repository.papersByIds(["refetched"])
        yield* repository.savePapers([{ ...fetched, citations: 11 }])
        const [refetched] = yield* repository.papersByIds(["refetched"])
        const [offered] = yield* repository.candidatePapers({
          topics: ["Computer Science"],
          tags: [],
          perTopic: 5,
          ranking: "citations",
          excluded: [],
          until: "2026-01-01",
        })
        return {
          sameObject: first === second,
          first: first?.citations,
          refetched: refetched?.citations,
          offered: offered === refetched,
        }
      }),
    )

    expect(read).toEqual({
      sameObject: true,
      first: 10,
      refetched: 11,
      offered: true,
    })
  })

  it("lists the most frequent specific tags for selected topics without broad topic overlap", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-topic-tags-"))
    directories.push(dataDir)
    const tags = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.savePapers([
          {
            ...pooledPaper("cs-1", ["Computer Science"], 100),
            tags: [
              "Computer Science",
              "Economics",
              "Large Language Models",
              "Artificial Intelligence",
            ],
          },
          {
            ...pooledPaper("cs-2", ["Computer Science"], 90),
            tags: ["large language models", "Robotics"],
          },
          {
            ...pooledPaper("health-1", ["Health", "Physics"], 80),
            tags: ["Health", "Economics", "Cancer Incidence", "Oncology"],
          },
        ])
        return {
          none: yield* repository.topicTags([]),
          cs: yield* repository.topicTags(["Computer Science"]),
          both: yield* repository.topicTags(["Computer Science", "Health"], 3),
          emptyTopic: yield* repository.topicTags(["Astronomy"]),
        }
      }),
    )

    expect(tags.none).toEqual([])
    expect(tags.cs).toEqual([
      "Large Language Models",
      "Artificial Intelligence",
      "Robotics",
    ])
    expect(tags.both).toEqual([
      "Large Language Models",
      "Artificial Intelligence",
      "Cancer Incidence",
    ])
    expect(tags.emptyTopic).toEqual([])
  })

  it("counts pooled papers by tag without case sensitivity", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-tag-count-"))
    directories.push(dataDir)
    const counts = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.savePapers([
          {
            ...pooledPaper("sec-1", ["Computer Science"], 100),
            tags: ["Cybersecurity", "Malware"],
          },
          {
            ...pooledPaper("sec-2", ["Computer Science"], 90),
            tags: ["cybersecurity", "Cryptography"],
          },
          {
            ...pooledPaper("health-1", ["Health"], 80),
            tags: ["Genomics"],
          },
        ])
        return {
          cyber: yield* repository.countTaggedPapers("Cybersecurity"),
          empty: yield* repository.countTaggedPapers(" "),
          missing: yield* repository.countTaggedPapers("Robotics"),
        }
      }),
    )

    expect(counts).toEqual({ cyber: 2, empty: 0, missing: 0 })
  })

  it("tracks distinct guest views across cookie and ip subjects and expires them after 90 days", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-guest-views-"))
    directories.push(dataDir)
    vi.useFakeTimers({ toFake: ["Date"] })
    try {
      const start = new Date("2026-01-01T00:00:00Z")
      vi.setSystemTime(start)
      const first = await runWithDatabase(
        dataDir,
        Effect.gen(function*() {
          const repository = yield* ReaderStateRepository
          yield* repository.recordGuestViews(
            ["reader:r1", "ip:hash-a"],
            ["p1", "p2", "p1"],
          )
          yield* repository.recordGuestViews(
            ["reader:r2", "ip:hash-a"],
            ["p2", "p3"],
          )
          return {
            r1Only: yield* repository.guestViewedPaperIds(["reader:r1"]),
            clearedCookieSameIp: yield* repository.guestViewedPaperIds([
              "reader:r3",
              "ip:hash-a",
            ]),
            differentIpSameCookie: yield* repository.guestViewedPaperIds([
              "reader:r1",
              "ip:hash-b",
            ]),
          }
        }),
      )

      expect([...first.r1Only].sort()).toEqual(["p1", "p2"])
      expect([...first.clearedCookieSameIp].sort()).toEqual(["p1", "p2", "p3"])
      expect([...first.differentIpSameCookie].sort()).toEqual(["p1", "p2"])

      vi.setSystemTime(new Date(start.getTime() + 91 * 24 * 60 * 60 * 1_000))
      const expired = await runWithDatabase(
        dataDir,
        Effect.gen(function*() {
          const repository = yield* ReaderStateRepository
          return yield* repository.guestViewedPaperIds([
            "reader:r1",
            "ip:hash-a",
          ])
        }),
      )
      expect(expired).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it("offers the best papers of each topic a reader has not been shown", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-window-"))
    directories.push(dataDir)
    const windows = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.savePapers([
          pooledPaper("ai-top", ["Computer Science"], 900),
          pooledPaper("ai-seen", ["Computer Science"], 800, "2025-06-02"),
          {
            ...pooledPaper(
              "ai-mid",
              ["Computer Science", "Health"],
              700,
              "2025-06-03",
            ),
            tags: ["large language models", "attention"],
          },
          pooledPaper("ai-low", ["Computer Science"], 10, "2026-03-01"),
          pooledPaper("ai-old", ["Computer Science"], 5_000, "2019-01-01"),
          pooledPaper("ai-future", ["Computer Science"], 0, "2031-01-01"),
          {
            ...pooledPaper("ai-undated", ["Computer Science"], 9_999),
            publishedOn: undefined,
          },
          pooledPaper("health-top", ["Health"], 300),
          {
            ...pooledPaper(
              "health-second",
              ["Health", "Computer Science"],
              200,
            ),
            tags: ["Trials"],
          },
          pooledPaper("unfiled", [], 50),
        ])
        const base = {
          tags: [],
          perTopic: 2,
          ranking: "citations",
          excluded: ["ai-seen"],
          since: "2023-06-15",
          until: "2026-06-15",
        } as const

        return {
          byCitations: paperIds(
            yield* repository.candidatePapers({
              ...base,
              topics: ["Computer Science", "Health", "Physics", ""],
            }),
          ),
          latest: paperIds(
            yield* repository.candidatePapers({
              ...base,
              topics: ["Computer Science"],
              ranking: "latest",
            }),
          ),
          allTime: paperIds(
            yield* repository.candidatePapers({
              ...base,
              topics: ["Computer Science"],
              since: undefined,
              excluded: [],
              perTopic: 3,
            }),
          ),
          none: yield* repository.candidatePapers({ ...base, topics: [] }),
          tagged: paperIds(
            yield* repository.candidatePapers({
              ...base,
              topics: ["Computer Science", "Health"],
              tags: ["Large Language Models", "trials"],
              excluded: [],
              perTopic: 1,
            }),
          ),
        }
      }),
    )

    // Each topic is ranked on its own by its primary topic; the seen paper,
    // the one from before the window, the one dated ahead and the one with
    // no date at all are left out.
    expect(windows.byCitations).toEqual([
      "ai-top",
      "ai-mid",
      "health-top",
      "health-second",
      "unfiled",
    ])
    expect(windows.latest).toEqual(["ai-low", "ai-mid"])
    expect(windows.allTime).toEqual(["ai-old", "ai-top", "ai-seen"])
    expect(windows.none).toEqual([])
    // A keyword window counts tagged papers only, matched without case: the
    // best AI paper carries no chosen keyword and does not use the slot.
    expect(windows.tagged).toEqual(["ai-mid", "health-second"])
  })

  it("sweeps teaser abstracts from the pool at boot unless a reader filed one", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-teasers-"))
    directories.push(dataDir)
    const teaser = "Research is needed to estimate how jobs may be affected."
    await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.savePapers([
          {
            ...pooledPaper("teaser", ["Computer Science"], 10),
            abstract: teaser,
          },
          {
            ...pooledPaper("filed-teaser", ["Computer Science"], 10),
            abstract: teaser,
          },
          pooledPaper("full", ["Computer Science"], 10),
        ])
        yield* repository.react({ paperId: "filed-teaser", kind: "bookmark" })
      }),
    )

    const kept = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        return paperIds(
          yield* repository.papersByIds(["teaser", "filed-teaser", "full"]),
        )
      }),
    )

    expect(new Set(kept)).toEqual(new Set(["filed-teaser", "full"]))
  })

  it("remembers how far each stream of a topic has been read", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-streams-"))
    directories.push(dataDir)
    const stream = {
      topic: "Physics",
      order: "acclaimed",
      pages: 1,
      exhausted: false,
      headFetchedAt: new Date("2026-05-01T12:00:00.000Z"),
    } as const
    const deeper = { ...stream, pages: 2, exhausted: true }
    const sibling = { ...stream, order: "newest" } as const

    await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.saveCatalogStream(stream)
        yield* repository.saveCatalogStream(sibling)
        yield* repository.saveCatalogStream(deeper)
      }),
    )
    const streams = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        return yield* repository.catalogStreams
      }),
    )

    // One row per topic and order: reading deeper replaces, never duplicates.
    expect(streams).toHaveLength(2)
    expect(streams).toEqual(expect.arrayContaining([deeper, sibling]))
  })

  it("empties a keyword-filed pool once, keeping what readers hold", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-pool-upgrade-"))
    directories.push(dataDir)
    const legacy = new PGlite(dataDir)
    await legacy.exec(`
      CREATE TABLE papers (
        id text PRIMARY KEY,
        title text NOT NULL,
        abstract text NOT NULL,
        summary text NOT NULL DEFAULT '',
        year integer NOT NULL,
        venue text NOT NULL,
        authors jsonb NOT NULL,
        topics jsonb NOT NULL,
        citations integer NOT NULL,
        read_minutes integer NOT NULL DEFAULT 0,
        site text NOT NULL,
        source text NOT NULL DEFAULT 'openalex',
        external_url text,
        is_open_access boolean NOT NULL,
        allowed_institutions jsonb,
        fetched_at timestamptz NOT NULL
      );
      CREATE TABLE reactions (
        id text PRIMARY KEY,
        reader_id text NOT NULL,
        paper_id text NOT NULL,
        kind text NOT NULL,
        active boolean NOT NULL,
        created_at timestamptz NOT NULL
      );
      INSERT INTO papers
        (id, title, abstract, year, venue, authors, topics, citations, site,
          source, external_url, is_open_access, fetched_at)
      VALUES
        ('saved-work', 'A Saved Work', 'An abstract.', 2025, 'Nature',
          '["Ada Lovelace"]'::jsonb, '["Health"]'::jsonb, 4, 'OpenAlex',
          'openalex', 'https://doi.org/10.1000/saved', true, now()),
        ('unseen-work', 'An Unseen Work', 'An abstract.', 2031, 'Nature',
          '["Grace Hopper"]'::jsonb, '["Education"]'::jsonb, 0, 'OpenAlex',
          'openalex', 'https://doi.org/10.1000/unseen', true, now()),
        ('invented-seed', 'An Invented Clipping', 'An abstract.', 2025,
          'Nature', '["Nobody"]'::jsonb, '["Computer Science"]'::jsonb, 118, 'arXiv',
          'curated', 'https://arxiv.org/', true, now());
      INSERT INTO reactions (id, reader_id, paper_id, kind, active, created_at)
      VALUES ('r1', 'reader-a', 'saved-work', 'bookmark', true, now());
    `)
    await legacy.close()

    const readPool = Effect.gen(function*() {
      const repository = yield* ReaderStateRepository
      return yield* repository.papersByIds([
        "saved-work",
        "unseen-work",
        "invented-seed",
      ])
    })
    const upgraded = await runWithDatabase(dataDir, readPool)
    const refiled = { ...upgraded[0], topics: ["Health"] } as const
    await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.savePapers(
          upgraded.map((paper) => ({ ...paper, topics: ["Health"] })),
        )
      }),
    )
    const rebooted = await runWithDatabase(dataDir, readPool)

    // The saved paper survives without the topic its text was matched to;
    // nothing else does.
    expect(upgraded).toHaveLength(1)
    expect(upgraded[0]).toMatchObject({
      id: "saved-work",
      establishedJournal: false,
      tags: [],
      topics: [],
    })
    // The upgrade runs once: a later boot leaves a refiled paper filed.
    expect(rebooted).toEqual([refiled])
  })

  it("aggregates identified readers' recent standing reactions, once per kind", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-reactions-"))
    directories.push(dataDir)
    const readerA = "1f6c8e20-4b7d-4a93-8e15-7c2d9a0b3f64"
    const readerB = "9a3d5b71-6e08-4c2f-b4a9-0d1e7f5c8a26"

    const listed = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.savePapers([
          pooledPaper("paper-1", ["Computer Science"], 0),
          pooledPaper("paper-2", ["Computer Science"], 0),
        ])
        const react = (
          readerId: string,
          paperId: string,
          kind: "like" | "bookmark",
        ) =>
          Effect.provideService(
            repository.react({ paperId, kind }),
            ReaderId,
            readerId,
          )

        // The cookie-less reader must not be able to move a shared readout.
        yield* react(defaultReaderId, "paper-1", "like")
        yield* react(readerA, "paper-1", "like")
        yield* Effect.sleep("2 millis")
        yield* react(readerB, "paper-2", "bookmark")
        yield* Effect.sleep("2 millis")
        yield* react(readerA, "paper-1", "like")

        const window = {
          since: new Date(Date.now() - 60_000),
          until: "2026-12-31",
          year: 2026,
          reader: "spectator",
          filter: {
            topics: [],
            excludedTopics: [],
            tags: [],
            fromYear: null,
            toYear: null,
          },
          excluded: [],
          sourced: [],
          perTopic: 20,
          weights: { like: 10, bookmark: 7, openSite: 2.8 },
        }
        return {
          recent: yield* repository.trendingHeat(window),
          later: yield* repository.trendingHeat({
            ...window,
            since: new Date(Date.now() + 60_000),
          }),
        }
      }),
    )

    expect(listed.recent).toEqual([{ paperId: "paper-2", heat: 7 }])
    expect(listed.later).toEqual([])
  })

  it("bounds heated candidates after deck and seen filters, retaining sourced heat", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-heat-window-"))
    directories.push(dataDir)
    const result = await runWithDatabase(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        const papers = [
          ...EffectArray.makeBy(24, (index) => ({
            ...pooledPaper(`ai-${index}`, ["Computer Science"], index),
            tags: ["Signal"],
          })),
          {
            ...pooledPaper("wrong-topic", ["Physics"], 9_999),
            tags: ["Signal"],
          },
          pooledPaper("wrong-tag", ["Computer Science"], 9_999),
          {
            ...pooledPaper("future", ["Computer Science"], 9_999, "2027-01-01"),
            tags: ["Signal"],
          },
          {
            ...pooledPaper("old", ["Computer Science"], 9_999, "2024-01-01"),
            tags: ["Signal"],
          },
          {
            ...pooledPaper("guest-only", ["Computer Science"], 9_999),
            tags: ["Signal"],
          },
        ]
        yield* repository.savePapers(papers)
        for (const paper of papers) {
          yield* Effect.provideService(
            repository.react({ paperId: paper.id, kind: "like" }),
            ReaderId,
            paper.id === "guest-only" ? defaultReaderId : "engaged-reader",
          )
        }
        yield* Effect.provideService(
          repository.track([event("ai-22", "view")]),
          ReaderId,
          "spectator",
        )
        for (const kind of ["bookmark", "open-site", "open-site"] as const) {
          yield* Effect.provideService(
            repository.react({ paperId: "ai-21", kind }),
            ReaderId,
            "engaged-reader",
          )
        }
        return yield* repository.trendingHeat({
          since: new Date(Date.now() - 60_000),
          until: "2026-12-31",
          year: 2026,
          reader: "spectator",
          filter: {
            topics: [],
            excludedTopics: ["Physics"],
            tags: ["signal"],
            fromYear: 2025,
            toYear: null,
          },
          excluded: ["ai-23"],
          sourced: ["ai-0"],
          perTopic: 2,
          weights: { like: 10, bookmark: 7, openSite: 2.8 },
        })
      }),
    )

    expect(result).toEqual([
      { paperId: "ai-0", heat: 10 },
      { paperId: "ai-20", heat: 10 },
      { paperId: "ai-21", heat: 19.8 },
    ])
  })

  it("refuses a second live process on the same data directory", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-locked-"))
    directories.push(dataDir)
    const holder = spawn("sleep", ["30"])
    try {
      await mkdir(`${dataDir}.lock`, { recursive: true })
      await writeFile(
        join(`${dataDir}.lock`, "owner"),
        `${holder.pid}\n`,
        "utf8",
      )

      const exit = await runWithDatabaseExit(dataDir, Effect.void)
      if (!Exit.isFailure(exit)) {
        throw new Error("expected the locked data directory to fail")
      }
      const error = Cause.squash(exit.cause)
      if (!(error instanceof PgliteLockError)) {
        throw new Error(`expected PgliteLockError, got ${String(error)}`)
      }
      expect(error.ownerPid).toBe(holder.pid)
    } finally {
      holder.kill()
    }
  })

  it("rebuilds a damaged data directory and keeps the damaged copy aside", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-damaged-"))
    directories.push(dataDir)
    await writeFile(join(dataDir, "base"), "not a directory")

    const loaded = await runWithDatabaseExit(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        return yield* repository.load
      }),
    )
    expect(Exit.isSuccess(loaded)).toBe(true)

    const siblings = await readdir(dirname(dataDir))
    const damaged = siblings.find((name) =>
      name.startsWith(`${basename(dataDir)}.corrupt-`)
    )
    expect(damaged).toBeDefined()

    const reopened = await runWithDatabaseExit(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        return yield* repository.load
      }),
    )
    expect(Exit.isSuccess(reopened)).toBe(true)
  })

  it("records the schema a boot applied and applies nothing on the next boot", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-ledger-"))
    directories.push(dataDir)

    await runWithDatabase(dataDir, Effect.void)
    const recorded = await inspectLedger(dataDir)
    await runWithDatabase(dataDir, Effect.void)

    expect(recorded.map((row) => row.id)).toEqual(
      migrations.map((migration) => migration.id),
    )
    // Same rows, same instants: the second boot recorded nothing anew.
    expect(await inspectLedger(dataDir)).toEqual(recorded)
  })

  it("adopts a database built before migrations were recorded", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-adopted-"))
    directories.push(dataDir)
    // What every boot did before the ledger: run the whole schema, record nothing.
    const legacy = new PGlite(dataDir)
    await legacy.exec(migrations[0].sql)
    await legacy.exec(`
      INSERT INTO reactions (id, reader_id, paper_id, kind, active, created_at)
      VALUES ('r1', 'reader-a', 'paper-1', 'bookmark', true, now())
    `)
    await legacy.close()

    await runWithDatabase(dataDir, Effect.void)

    expect((await inspectLedger(dataDir)).map((row) => row.id)).toEqual(
      migrations.map((migration) => migration.id),
    )
    expect((await inspectRetention(dataDir)).reactions).toEqual(["r1"])
  })

  it("fails the boot on a migration that cannot apply and keeps the directory", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-unmigrated-"))
    directories.push(dataDir)
    // A table the baseline cannot index: its own columns are missing.
    const seed = new PGlite(dataDir)
    await seed.exec(`
      CREATE TABLE reactions (id text PRIMARY KEY);
      INSERT INTO reactions VALUES ('kept');
    `)
    await seed.close()

    const exit = await runWithDatabaseExit(dataDir, pingReaderStateRepository)

    if (!Exit.isFailure(exit)) {
      throw new Error("expected the unmigrated boot to fail")
    }
    expect(String(Cause.squash(exit.cause))).toContain("reader_id")
    // A failed migration is not a damaged directory: nothing is moved aside.
    const siblings = await readdir(dirname(dataDir))
    expect(
      siblings.filter((name) =>
        name.startsWith(`${basename(dataDir)}.corrupt-`)
      ),
    )
      .toEqual([])
    expect(await inspectLedger(dataDir)).toEqual([])
    // The tables the migration made before it failed went with it.
    const inspection = new PGlite(dataDir)
    const state = await inspection.query(
      "SELECT id, to_regclass('papers') AS papers FROM reactions",
    )
    await inspection.close()
    expect(state.rows).toEqual([{ id: "kept", papers: null }])
  })
})
