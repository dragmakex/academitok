// @vitest-environment node

import { type FeedRequest, frontPageQuery } from "@/api/paper-schema"
import { curatedPapers } from "@/data/papers"
import { ReaderStateRepository } from "@/db/reader-state-repository"
import { getPaperFeedSnapshot } from "@/features/papers/application"
import { CatalogRefresh } from "@/features/papers/catalog-refresh"
import { defaultReaderId, ReaderId } from "@/lib/reader-id"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"

const directories: Array<string> = []

const requestFor = (sessionId: string): FeedRequest => ({
  query: frontPageQuery,
  cursor: null,
  sessionId,
})

const runFeed = <A,>(
  dataDir: string,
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
    ),
  )

const crashDirectory = async (prefix: string) => {
  const dataDir = await mkdtemp(join(tmpdir(), prefix))
  directories.push(dataDir)
  return dataDir
}

afterEach(async () => {
  vi.unstubAllGlobals()
  await Promise.all(
    directories.splice(0).map((directory) =>
      rm(directory, { force: true, recursive: true })
    ),
  )
})

describe("edition origin", () => {
  it("names the frozen seed file as the offline edition", async () => {
    const dataDir = await crashDirectory("academitok-origin-seed-")
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))))

    const page = await runFeed(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.onboard({
          keptPaperIds: [],
          rejectedPaperIds: [],
          skipped: true,
        })
        return yield* getPaperFeedSnapshot(requestFor("seed-a"))
      }),
    )

    expect(page.origin).toBe("seed")
    expect(page.pinned).toBe(false)
    const seedIds = new Set(curatedPapers.map((paper) => paper.id))
    expect(page.items.length).toBeGreaterThan(0)
    expect(page.items.every((item) => seedIds.has(item.paper.id))).toBe(true)
  }, 20_000)
})
