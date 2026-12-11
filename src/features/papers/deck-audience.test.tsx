// @vitest-environment node

import { type FeedRequest, frontPageQuery } from "@/api/paper-schema"
import { ReaderStateRepository } from "@/db/reader-state-repository"
import { getPaperFeedSnapshot } from "@/features/papers/application"
import { CatalogRefresh } from "@/features/papers/catalog-refresh"
import { ReaderId } from "@/lib/reader-id"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"

const directories: Array<string> = []

const readerA = "0f8c7f4e-1c3e-4f22-9a1a-9b4b1c0a1d11"
const readerB = "7b2c9d10-4a55-4f8e-8c1f-2d6e3a5b7c99"
const readerC = "9d4e5f60-7b88-4c99-8d1e-3f2a4b5c6d77"

const runAs = <A,>(
  dataDir: string,
  readerId: string,
  effect: Effect.Effect<
    A,
    never,
    ReaderStateRepository | ReaderId | CatalogRefresh
  >,
) =>
  Effect.runPromise(
    effect.pipe(
      Effect.provide([
        ReaderStateRepository.layer,
        CatalogRefresh.layer,
        Layer.succeed(ReaderId, readerId),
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

const crashDirectory = async (prefix: string) => {
  const dataDir = await mkdtemp(join(tmpdir(), prefix))
  directories.push(dataDir)
  return dataDir
}

const signIn = (readerId: string) =>
  Effect.gen(function*() {
    const repository = yield* ReaderStateRepository
    const now = new Date()
    const tokenHash = `audience-${readerId}`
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
  })

const file = (paperId: string) =>
  Effect.gen(function*() {
    const repository = yield* ReaderStateRepository
    yield* repository.react({ paperId, kind: "bookmark" })
  })

const like = (paperId: string) =>
  Effect.gen(function*() {
    const repository = yield* ReaderStateRepository
    yield* repository.react({ paperId, kind: "like" })
  })

const requestFor = (sessionId: string): FeedRequest => ({
  query: frontPageQuery,
  cursor: null,
  sessionId,
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await Promise.all(
    directories.splice(0).map((directory) =>
      rm(directory, { force: true, recursive: true })
    ),
  )
})

describe("feed audience", () => {
  it("reports other readers' filings on the served page", async () => {
    const dataDir = await crashDirectory("academitok-deck-audience-")
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))))

    const page = await runAs(
      dataDir,
      readerA,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* signIn(readerA)
        yield* repository.onboard({
          keptPaperIds: [],
          rejectedPaperIds: [],
          skipped: true,
        })
        return yield* getPaperFeedSnapshot(requestFor("deck-audience-a"))
      }),
    )
    const paperId = page.items[0]?.paper.id
    if (paperId === undefined) {
      throw new Error("empty feed fixture")
    }

    await runAs(dataDir, readerB, file(paperId))
    await runAs(dataDir, readerC, file(paperId))
    const shared = await runAs(
      dataDir,
      readerA,
      getPaperFeedSnapshot(requestFor("deck-audience-b")),
    )

    expect(shared.alsoKeptBy[paperId]).toBe(2)

    // Reader B undoes their filing; the count drops back to one.
    await runAs(dataDir, readerB, file(paperId))
    const undone = await runAs(
      dataDir,
      readerA,
      getPaperFeedSnapshot(requestFor("deck-audience-c")),
    )

    expect(undone.alsoKeptBy[paperId]).toBe(1)
  }, 30_000)

  it("reports other readers' likes on the served page", async () => {
    const dataDir = await crashDirectory("academitok-deck-likes-")
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))))

    const page = await runAs(
      dataDir,
      readerA,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* signIn(readerA)
        yield* repository.onboard({
          keptPaperIds: [],
          rejectedPaperIds: [],
          skipped: true,
        })
        return yield* getPaperFeedSnapshot(requestFor("deck-likes-a"))
      }),
    )
    const paperId = page.items[0]?.paper.id
    if (paperId === undefined) {
      throw new Error("empty feed fixture")
    }

    // Reader B and C like the paper; a filing alone is not a like.
    await runAs(dataDir, readerB, like(paperId))
    await runAs(dataDir, readerC, file(paperId))
    await runAs(dataDir, readerC, like(paperId))
    const shared = await runAs(
      dataDir,
      readerA,
      getPaperFeedSnapshot(requestFor("deck-likes-b")),
    )

    expect(shared.alsoLikedBy[paperId]).toBe(2)

    // Reader B undoes their like; the count drops back to one.
    await runAs(dataDir, readerB, like(paperId))
    const undone = await runAs(
      dataDir,
      readerA,
      getPaperFeedSnapshot(requestFor("deck-likes-c")),
    )

    expect(undone.alsoLikedBy[paperId]).toBe(1)

    // Once Reader A likes the paper, it never repeats in their feed, and a
    // pinned edition still excludes Reader A's own like from `alsoLikedBy`.
    await runAs(dataDir, readerA, Effect.all([like(paperId), file(paperId)]))
    const afterLike = await runAs(
      dataDir,
      readerA,
      getPaperFeedSnapshot(requestFor("deck-likes-d")),
    )
    expect(afterLike.items.map((item) => item.paper.id)).not.toContain(paperId)

    const pinned = await runAs(
      dataDir,
      readerA,
      getPaperFeedSnapshot({
        ...requestFor("deck-likes-e"),
        edition: [paperId],
      }),
    )
    expect(pinned.alsoLikedBy[paperId]).toBe(1)
  }, 30_000)
})
