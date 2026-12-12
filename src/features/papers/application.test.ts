// @vitest-environment node

import { SignInRequired } from "@/api/auth-schema"
import {
  anonymousPaperLimit,
  type FeedRequest,
  frontPageQuery,
  type ReactToPaperInput,
} from "@/api/paper-schema"
import { curatedPapers } from "@/data/papers"
import { ReaderStateRepository } from "@/db/reader-state-repository"
import {
  getPaperById,
  getPaperFeedSnapshot,
  getRequestedFeedSnapshot,
  getSavedPapers,
  getTopicTags,
  openingDeck,
  reactToPaper,
  recordGuestView,
} from "@/features/papers/application"
import { CatalogRefresh } from "@/features/papers/catalog-refresh"
import { recordReaderReaction } from "@/features/papers/reactions"
import { encodeFeedCursor } from "@/features/papers/recommendation"
import { ClientIp, clientIpHash } from "@/lib/client-ip"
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

const runFeed = <A>(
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

const paperIds = (page: { items: ReadonlyArray<{ paper: { id: string } }> }) =>
  page.items.map((item) => item.paper.id)

const asReader = (readerId: string) =>
<A, E, R>(
  effect: Effect.Effect<A, E, ReaderId | R>,
): Effect.Effect<A, E, R> => Effect.provideService(effect, ReaderId, readerId)

afterEach(async () => {
  vi.unstubAllGlobals()
  await Promise.all(
    directories.splice(0).map((directory) =>
      rm(directory, { force: true, recursive: true })
    ),
  )
})

describe("papers application", () => {
  // The offline stub walks the source guard's retry ladder (1s + 2s) before the
  // fallback, so this test needs more than the default budget.
  it("does not persist the onboarding candidate page into the feed session", {
    timeout: 15_000,
  }, async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-onboard-session-"))
    directories.push(dataDir)
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")))

    const [candidates, firstEdition] = await runFeed(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        const candidates = yield* getPaperFeedSnapshot(
          requestFor("onboard-session"),
        )
        yield* repository.onboard({
          keptPaperIds: [],
          rejectedPaperIds: [],
          skipped: true,
        })
        return [
          candidates,
          yield* getPaperFeedSnapshot(requestFor("onboard-session")),
        ] as const
      }),
    )

    expect(paperIds(candidates).length).toBeGreaterThan(0)
    // The first edition is MMR-ordered and capped, so it must be a non-empty
    // subset of the onboarding candidates rather than the same sequence.
    expect(paperIds(firstEdition).length).toBeGreaterThan(0)
    expect(
      paperIds(firstEdition).every((id) => paperIds(candidates).includes(id)),
    )
      .toBe(true)
  })

  it("keeps a persisted feed session clean across a stale cursor", {
    timeout: 15_000,
  }, async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-feed-session-"))
    directories.push(dataDir)
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")))

    const [first, second, fresh] = await runFeed(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.onboard({
          keptPaperIds: [],
          rejectedPaperIds: [],
          skipped: true,
        })

        return [
          yield* getPaperFeedSnapshot(requestFor("session-a")),
          yield* getPaperFeedSnapshot(requestFor("session-a")),
          yield* getPaperFeedSnapshot(requestFor("session-b")),
        ] as const
      }),
    )

    const firstIds = paperIds(first)
    const secondIds = paperIds(second)

    expect(firstIds.length).toBeGreaterThan(0)
    expect(secondIds.filter((id) => firstIds.includes(id))).toHaveLength(0)
    expect(
      fresh.items.some((item) => firstIds.includes(item.paper.id)),
    )
      .toBe(true)
  })

  it("keeps two readers' feed sessions apart under one session id", {
    timeout: 20_000,
  }, async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-reader-feed-"))
    directories.push(dataDir)
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")))
    const readerA = "0f8c7f4e-1c3e-4f22-9a1a-9b4b1c0a1d11"
    const readerB = "7b2c9d10-4a55-4f8e-8c1f-2d6e3a5b7c99"

    const pages = await runFeed(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        const onboard = repository.onboard({
          keptPaperIds: [],
          rejectedPaperIds: [],
          skipped: true,
        })
        const readAs = (readerId: string) =>
          asReader(readerId)(getPaperFeedSnapshot(requestFor("shared")))

        yield* asReader(readerA)(onboard)
        yield* asReader(readerB)(onboard)

        return {
          firstA: yield* readAs(readerA),
          secondA: yield* readAs(readerA),
          firstB: yield* readAs(readerB),
        }
      }),
    )

    expect(paperIds(pages.firstA).length).toBeGreaterThan(0)
    expect(
      paperIds(pages.secondA).filter((id) =>
        paperIds(pages.firstA).includes(id)
      ),
    )
      .toHaveLength(0)
    expect(
      paperIds(pages.firstB).some((id) => paperIds(pages.firstA).includes(id)),
    )
      .toBe(true)
  })

  it("drops a paper the reader has viewed from the next page", {
    timeout: 20_000,
  }, async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-repeat-window-"))
    directories.push(dataDir)
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")))

    const [before, after, target] = await runFeed(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.onboard({
          keptPaperIds: [],
          rejectedPaperIds: [],
          skipped: true,
        })
        const first = yield* getPaperFeedSnapshot(requestFor("repeat-a"))
        const viewed = first.items.at(-1)
        if (viewed === undefined) {
          throw new Error("missing first page")
        }
        yield* repository.track([{
          paperId: viewed.paper.id,
          position: first.items.length - 1,
          exploration: false,
          kind: "view",
          dwellMs: 0,
        }])
        return [
          first,
          yield* getPaperFeedSnapshot(requestFor("repeat-b")),
          viewed,
        ] as const
      }),
    )

    const beforeIds = paperIds(before)
    expect(beforeIds).toContain(target.paper.id)
    expect(paperIds(after)).not.toContain(target.paper.id)
    expect(
      paperIds(after).some((id) =>
        id !== target.paper.id && beforeIds.includes(id)
      ),
    )
      .toBe(true)
  })

  it(
    "serves a pinned edition in page order without ranking or a session write",
    {
      timeout: 15_000,
    },
    async () => {
      const dataDir = await mkdtemp(join(tmpdir(), "academitok-edition-pin-"))
      directories.push(dataDir)
      vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")))
      const ids = curatedPapers.slice(0, 3).map((paper) => paper.id)

      const [pinned, sessionSeen] = await runFeed(
        dataDir,
        Effect.gen(function*() {
          const repository = yield* ReaderStateRepository
          yield* repository.onboard({
            keptPaperIds: [],
            rejectedPaperIds: [],
            skipped: true,
          })
          const page = yield* getPaperFeedSnapshot({
            query: frontPageQuery,
            cursor: null,
            sessionId: "edition-a",
            edition: [...ids, "missing-paper"],
          })
          return [
            page,
            yield* repository.loadFeedSession("edition-a"),
          ] as const
        }),
      )

      expect(paperIds(pinned)).toEqual(ids)
      expect(pinned.pinned).toBe(true)
      expect(pinned.nextCursor).toBeNull()
      expect(pinned.items.every((item) => item.exploration === false)).toBe(
        true,
      )
      expect(sessionSeen).toHaveLength(0)
    },
  )

  it("serves a skipped reader's cold start as all exploration", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-exploration-"))
    directories.push(dataDir)
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")))

    const snapshot = await runFeed(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.onboard({
          keptPaperIds: [],
          rejectedPaperIds: [],
          skipped: true,
        })
        return yield* getPaperFeedSnapshot(requestFor("exploration-share"))
      }),
    )

    expect(snapshot.items.length).toBeGreaterThan(0)
    expect(snapshot.exploration).toBe(snapshot.items.length)
  })

  it("files bookmarked papers in the saved list and drops them on unsave", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-saved-"))
    directories.push(dataDir)
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")))
    const target = curatedPapers[0]
    if (target === undefined) {
      throw new Error("missing curated paper fixture")
    }

    const [afterSave, afterUnsave, empty] = await runFeed(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.onboard({
          keptPaperIds: [],
          rejectedPaperIds: [],
          skipped: true,
        })
        yield* getPaperFeedSnapshot(requestFor("saved-a"))
        yield* repository.react({ paperId: target.id, kind: "bookmark" })
        const saved = yield* getSavedPapers
        yield* repository.react({ paperId: target.id, kind: "bookmark" })
        const unsaved = yield* getSavedPapers
        return [saved, unsaved, yield* getSavedPapers] as const
      }),
    )

    expect(paperIds(afterSave)).toEqual([target.id])
    expect(afterSave.items[0]?.bookmarked).toBe(true)
    expect(afterUnsave.items).toHaveLength(0)
    expect(empty.items).toHaveLength(0)
  })

  it("asks for an account to like or save, never to take one back or to hide", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-sign-in-gate-"))
    directories.push(dataDir)
    const now = new Date()

    // A reaction that must be refused: its error, or a defect if it is taken.
    const refused = (input: ReactToPaperInput) =>
      reactToPaper(input).pipe(Effect.flip, Effect.orDie)

    const outcome = await runFeed(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        // A like given before the rule, which the reader may still take back.
        yield* repository.react({ paperId: "earlier", kind: "like" })
        const anonymous = {
          like: yield* refused({ paperId: "paper-a", kind: "like" }),
          save: yield* refused({ paperId: "paper-a", kind: "bookmark" }),
          unlike: yield* Effect.orDie(
            reactToPaper({ paperId: "earlier", kind: "like" }),
          ),
          relike: yield* refused({ paperId: "earlier", kind: "like" }),
          hide: yield* Effect.orDie(
            reactToPaper({ paperId: "paper-a", kind: "hide" }),
          ),
        }
        yield* Effect.promise(() =>
          repository.accounts.requestLink({
            email: "ada@example.org",
            readerId: defaultReaderId,
            tokenHash: "gate-token",
            codeHash: "gate-code",
            now,
            expiresAt: new Date(now.getTime() + 60_000),
          })
        )
        yield* Effect.promise(() =>
          repository.accounts.consumeLink({
            tokenHash: "gate-token",
            readerId: defaultReaderId,
            now,
          })
        )
        return {
          anonymous,
          signedIn: yield* Effect.orDie(
            reactToPaper({ paperId: "paper-a", kind: "like" }),
          ),
        }
      }),
    )

    expect(outcome.anonymous.like).toEqual(new SignInRequired({ kind: "like" }))
    expect(outcome.anonymous.save).toEqual(
      new SignInRequired({ kind: "bookmark" }),
    )
    expect(outcome.anonymous.unlike).toEqual({
      paperId: "earlier",
      kind: "like",
      active: false,
    })
    // Taken back, it is a new like again.
    expect(outcome.anonymous.relike).toEqual(
      new SignInRequired({ kind: "like" }),
    )
    expect(outcome.anonymous.hide.active).toBe(true)
    expect(outcome.signedIn).toEqual({
      paperId: "paper-a",
      kind: "like",
      active: true,
    })
  })

  it("reopens a signed-in reader's last deck and never an anonymous one's", {
    timeout: 60_000,
  }, async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-kept-deck-"))
    directories.push(dataDir)
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")))
    const now = new Date()
    const forYou = {
      ...frontPageQuery,
      excludedTopics: ["Computer Science"],
      fromYear: 2020,
      sort: "latest",
    } as const
    const trending = {
      ...frontPageQuery,
      excludedTopics: ["Physics"],
      sort: "trending",
    } as const

    const opened = await runFeed(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        const open = Effect.all([
          openingDeck("for-you"),
          openingDeck("trending"),
        ])
        yield* getRequestedFeedSnapshot({ query: forYou, cursor: null })
        const anonymous = yield* open
        yield* Effect.promise(() =>
          repository.accounts.requestLink({
            email: "ada@example.org",
            readerId: defaultReaderId,
            tokenHash: "deck-token",
            codeHash: "deck-code",
            now,
            expiresAt: new Date(now.getTime() + 60_000),
          })
        )
        yield* Effect.promise(() =>
          repository.accounts.consumeLink({
            tokenHash: "deck-token",
            readerId: defaultReaderId,
            now,
          })
        )
        const fresh = yield* open
        yield* getRequestedFeedSnapshot({ query: forYou, cursor: null })
        const afterForYou = yield* open
        // Paging further down a different deck asks for nothing new.
        yield* getRequestedFeedSnapshot({
          query: { ...forYou, fromYear: null },
          cursor: encodeFeedCursor(["paper-served"]),
        })
        yield* getRequestedFeedSnapshot({ query: trending, cursor: null })
        return { anonymous, fresh, afterForYou, afterTrending: yield* open }
      }),
    )

    expect(opened.anonymous).toEqual([
      frontPageQuery,
      { ...frontPageQuery, sort: "trending" },
    ])
    expect(opened.fresh).toEqual(opened.anonymous)
    expect(opened.afterForYou).toEqual([forYou, {
      ...forYou,
      sort: "trending",
    }])
    // Trending keeps its filters for both editions, and For you its order.
    expect(opened.afterTrending).toEqual([
      { ...trending, sort: "latest" },
      trending,
    ])
  })

  it("resolves a permalink from the pool, the curated catalog, or nothing", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-permalink-"))
    directories.push(dataDir)
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")))
    const curated = curatedPapers[0]
    if (curated === undefined) {
      throw new Error("missing curated paper fixture")
    }
    const pooled = { ...curated, id: "pooled-only", title: "Pooled Only" }

    const [known, fromPool, missing] = await runFeed(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        yield* repository.savePapers([pooled])
        return [
          yield* getPaperById(curated.id),
          yield* getPaperById(pooled.id),
          yield* getPaperById("missing-paper"),
        ] as const
      }),
    )

    expect(known?.title).toBe(curated.title)
    expect(fromPool?.title).toBe("Pooled Only")
    expect(missing).toBeNull()
  })

  it("returns specific tags for selected topics from the pool or falls back to curated seed papers", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-topic-tags-app-"))
    directories.push(dataDir)
    const curated = curatedPapers[0]
    if (curated === undefined) {
      throw new Error("missing curated paper fixture")
    }

    const result = await runFeed(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        const emptySelection = yield* getTopicTags([])
        // Cold pool falls back to curated papers filed under Computer Science.
        const fromSeed = yield* getTopicTags(["Computer Science"])
        const emptyTopic = yield* getTopicTags(["Archaeology"])

        yield* repository.savePapers([
          {
            ...curated,
            id: "pool-health-1",
            topics: ["Health", "Economics"],
            tags: ["Health", "Cancer Incidence", "Oncology"],
          },
          {
            ...curated,
            id: "pool-health-2",
            topics: ["Health"],
            tags: ["cancer incidence", "Epidemiology"],
          },
        ])
        const fromPool = yield* getTopicTags(["Health"])

        return { emptySelection, fromSeed, emptyTopic, fromPool }
      }),
    )

    expect(result.emptySelection).toEqual([])
    expect(result.fromSeed).toContain("large language models")
    expect(result.fromSeed).not.toContain("Computer Science")
    expect(result.emptyTopic).toEqual([])
    expect(result.fromPool).toEqual([
      "Cancer Incidence",
      "Epidemiology",
      "Oncology",
    ])
  })

  it("owns the 5-paper guest allowance by reader across refreshes and sign-in", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "academitok-guest-limit-"))
    directories.push(dataDir)
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")))
    const ip = clientIpHash("203.0.113.42")
    const asGuest = (readerId: string, ipHash: string | null) =>
    <A>(
      effect: Effect.Effect<
        A,
        never,
        ReaderStateRepository | CatalogRefresh | ReaderId
      >,
    ) =>
      effect.pipe(
        Effect.provideService(ReaderId, readerId),
        Effect.provideService(ClientIp, ipHash),
      )

    const outcome = await runFeed(
      dataDir,
      Effect.gen(function*() {
        const repository = yield* ReaderStateRepository
        const readerA = "guest-cookie-a"
        const readerB = "guest-cookie-b-after-clear"

        // Onboarding still serves 15 picks before the guest limit is reached.
        const onboardingPage = yield* asGuest(readerA, ip)(
          getPaperFeedSnapshot(requestFor("g-onboard")),
        )
        yield* asGuest(readerA, ip)(
          repository.onboard({
            keptPaperIds: [],
            rejectedPaperIds: [],
            skipped: true,
          }),
        )

        // First anonymous deck caps at 5 papers with no nextCursor.
        const firstDeck = yield* asGuest(readerA, ip)(
          getPaperFeedSnapshot(requestFor("g-1")),
        )
        // The client records the first paper after it becomes visible.
        // Fetching a feed snapshot alone must not spend the allowance.
        yield* asGuest(readerA, ip)(
          recordGuestView({ paperId: firstDeck.items[0]!.paper.id }),
        )
        // Scrolling papers 2 and 3 records two more distinct papers.
        const afterTwo = yield* asGuest(readerA, ip)(
          recordGuestView({ paperId: firstDeck.items[1]!.paper.id }),
        )
        const afterThree = yield* asGuest(readerA, ip)(
          recordGuestView({ paperId: firstDeck.items[2]!.paper.id }),
        )

        // Refreshing with the same cookie only serves the 2 remaining papers.
        const afterRefresh = yield* asGuest(readerA, ip)(
          getPaperFeedSnapshot(requestFor("g-2")),
        )
        // The first paper shown after refresh is a visible read too.
        yield* asGuest(readerA, ip)(
          recordGuestView({ paperId: afterRefresh.items[0]!.paper.id }),
        )
        const afterFive = yield* asGuest(readerA, ip)(
          recordGuestView({ paperId: afterRefresh.items[1]!.paper.id }),
        )

        // Refreshing again with the same cookie hits the account gate.
        const blockedByCookie = yield* asGuest(readerA, ip)(
          getPaperFeedSnapshot(requestFor("g-3")),
        )

        // Another cookie on the same network starts with unblocked picks.
        // Once its own reader has onboarded, both editions offer five papers.
        const freshCookieOnboarding = yield* asGuest(readerB, ip)(
          getPaperFeedSnapshot(requestFor("g-4")),
        )
        yield* asGuest(readerB, ip)(
          repository.onboard({
            keptPaperIds: [],
            rejectedPaperIds: [],
            skipped: true,
          }),
        )
        const freshForYou = yield* asGuest(readerB, ip)(
          getPaperFeedSnapshot(requestFor("fresh-for-you")),
        )
        const freshTrending = yield* asGuest(readerB, ip)(
          getPaperFeedSnapshot({
            ...requestFor("fresh-trending"),
            query: { ...frontPageQuery, sort: "trending" },
          }),
        )

        // Signing in unlocks full 10-paper pages and pagination immediately.
        const now = new Date()
        yield* Effect.promise(() =>
          repository.accounts.requestLink({
            email: "member@example.org",
            readerId: readerA,
            tokenHash: "guest-unlock-token",
            codeHash: "guest-unlock-code",
            now,
            expiresAt: new Date(now.getTime() + 60_000),
          })
        )
        yield* Effect.promise(() =>
          repository.accounts.consumeLink({
            tokenHash: "guest-unlock-token",
            readerId: readerA,
            now,
          })
        )
        const signedInDeck = yield* asGuest(readerA, ip)(
          getPaperFeedSnapshot(requestFor("g-5")),
        )

        return {
          onboardingCount: onboardingPage.items.length,
          firstCount: firstDeck.items.length,
          firstCursor: firstDeck.nextCursor,
          firstRemaining: firstDeck.guestRemaining,
          afterTwo,
          afterThree,
          refreshCount: afterRefresh.items.length,
          refreshRemaining: afterRefresh.guestRemaining,
          afterFive,
          blockedByCookie,
          freshCookieOnboarding,
          freshForYou,
          freshTrending,
          signedInCount: signedInDeck.items.length,
          signedInCursor: signedInDeck.nextCursor,
          signedInRequired: signedInDeck.accountRequired,
          signedInRemaining: signedInDeck.guestRemaining,
        }
      }),
    )

    expect(outcome.onboardingCount).toBe(15)
    expect(outcome.firstCount).toBe(anonymousPaperLimit)
    expect(outcome.firstCursor).toBeNull()
    expect(outcome.firstRemaining).toBe(anonymousPaperLimit)
    expect(outcome.afterTwo).toEqual({ count: 2, limitReached: false })
    expect(outcome.afterThree).toEqual({ count: 3, limitReached: false })
    expect(outcome.refreshCount).toBe(2)
    expect(outcome.refreshRemaining).toBe(2)
    expect(outcome.afterFive).toEqual({ count: 5, limitReached: true })
    expect(outcome.blockedByCookie.items).toEqual([])
    expect(outcome.blockedByCookie.accountRequired).toBe(true)
    expect(outcome.blockedByCookie.guestRemaining).toBe(0)
    expect(outcome.freshCookieOnboarding.accountRequired).toBe(false)
    expect(outcome.freshCookieOnboarding.items).toHaveLength(15)
    for (
      const [edition, deck] of [
        ["For you", outcome.freshForYou],
        ["Trending", outcome.freshTrending],
      ] as const
    ) {
      expect(deck.accountRequired).toBe(false)
      expect(deck.items, edition).toHaveLength(anonymousPaperLimit)
      expect(deck.guestRemaining, edition).toBe(anonymousPaperLimit)
      expect(deck.nextCursor, edition).toBeNull()
    }
    expect(outcome.signedInCount).toBe(10)
    expect(outcome.signedInCursor).not.toBeNull()
    expect(outcome.signedInRequired).toBe(false)
    expect(outcome.signedInRemaining).toBeNull()
  })

  it(
    "serves a completely different batch on refresh and never repeats a liked paper in seed fallback",
    { timeout: 20_000 },
    async () => {
      const dataDir = await mkdtemp(join(tmpdir(), "academitok-refresh-like-"))
      directories.push(dataDir)
      vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")))

      const outcome = await runFeed(
        dataDir,
        Effect.gen(function*() {
          const repository = yield* ReaderStateRepository
          const now = new Date()
          yield* repository.onboard({
            keptPaperIds: [],
            rejectedPaperIds: [],
            skipped: true,
          })
          yield* Effect.promise(() =>
            repository.accounts.requestLink({
              email: "reader@example.org",
              readerId: defaultReaderId,
              tokenHash: "refresh-like-token",
              codeHash: "refresh-like-code",
              now,
              expiresAt: new Date(now.getTime() + 60_000),
            })
          )
          yield* Effect.promise(() =>
            repository.accounts.consumeLink({
              tokenHash: "refresh-like-token",
              readerId: defaultReaderId,
              now,
            })
          )

          const first = yield* getPaperFeedSnapshot({
            query: frontPageQuery,
            cursor: null,
          })
          const likedId = first.items[0]!.paper.id
          yield* Effect.orDie(reactToPaper({ paperId: likedId, kind: "like" }))

          const refreshed = yield* getPaperFeedSnapshot({
            query: frontPageQuery,
            cursor: null,
          })
          const laterSession = yield* getPaperFeedSnapshot(
            requestFor("later-session-after-like"),
          )

          return {
            firstIds: paperIds(first),
            refreshedIds: paperIds(refreshed),
            laterSessionIds: paperIds(laterSession),
            likedId,
          }
        }),
      )

      expect(outcome.firstIds.length).toBeGreaterThan(0)
      expect(outcome.refreshedIds.length).toBeGreaterThan(0)
      expect(
        outcome.refreshedIds.filter((id) => outcome.firstIds.includes(id)),
      )
        .toHaveLength(0)
      expect(outcome.refreshedIds).not.toContain(outcome.likedId)
      expect(outcome.laterSessionIds).not.toContain(outcome.likedId)
    },
  )

  it("toggles desk reactions but keeps open-site as an append-only signal", () => {
    const toggledOn = recordReaderReaction([], {
      paperId: "paper-1",
      kind: "like",
    })

    expect(toggledOn[0]).toMatchObject({
      paperId: "paper-1",
      kind: "like",
      active: true,
    })

    const toggledOff = recordReaderReaction(toggledOn, {
      paperId: "paper-1",
      kind: "like",
    })

    expect(toggledOff[0]).toMatchObject({
      paperId: "paper-1",
      kind: "like",
      active: false,
    })

    const toggledOnAgain = recordReaderReaction(toggledOff, {
      paperId: "paper-1",
      kind: "like",
    })

    expect(toggledOnAgain[0]).toMatchObject({
      paperId: "paper-1",
      kind: "like",
      active: true,
    })

    const openedOnce = recordReaderReaction([], {
      paperId: "paper-1",
      kind: "open-site",
    })
    const openedTwice = recordReaderReaction(openedOnce, {
      paperId: "paper-1",
      kind: "open-site",
    })

    expect(openedTwice[0]).toMatchObject({
      paperId: "paper-1",
      kind: "open-site",
      active: true,
    })
    expect(openedTwice[1]).toMatchObject({
      paperId: "paper-1",
      kind: "open-site",
      active: true,
    })

    const dwelled = recordReaderReaction([], {
      paperId: "paper-1",
      kind: "dwell",
      dwellMs: 12_000,
      position: 0,
      exploration: false,
    })
    expect(dwelled[0]).toMatchObject({ kind: "dwell", dwellMs: 12_000 })
  })
})
