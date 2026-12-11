import { SignInRequired } from "@/api/auth-schema"
import {
  anonymousPaperLimit,
  type FeedItem,
  type FeedQuery,
  type FeedRequest,
  frontPageQuery,
  type OnboardProfileInput,
  type ReactToPaperInput,
  type RecordGuestViewInput,
  type SaveProfileInput,
  Topic,
  type TrackPaperViewsInput,
} from "@/api/paper-schema"
import { curatedPapers } from "@/data/papers"
import { ReaderStateRepository } from "@/db/reader-state-repository"
import { feedPageSize, sourceCandidates } from "@/features/papers/catalog"
import { CatalogRefresh } from "@/features/papers/catalog-refresh"
import { engagementWeights } from "@/features/papers/engagement"
import { sanitizeTags } from "@/features/papers/labels"
import {
  buildFeedItems,
  buildFeedPage,
  decodeFeedCursor,
  deriveReaderTaste,
  encodeFeedCursor,
  everyPaper,
  followedTopics,
  holdsReaction,
  markedPaperIds,
  savedPaperIds,
  sequencePaperIds,
  spreadAcrossTopics,
  viewedPaperIds,
} from "@/features/papers/recommendation"
import { splitTrending } from "@/features/papers/trending"
import { ClientIp, guestSubjects } from "@/lib/client-ip"
import { ReaderId } from "@/lib/reader-id"
import * as Clock from "effect/Clock"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"

/** Reader activity older than this no longer puts a paper in the trending lead. */
const trendingHeatWindowMs = 7 * 24 * 60 * 60 * 1_000

/** Clippings a new reader is shown to choose from. */
const onboardingPicks = 15

/**
 * Served papers a session remembers. Anything older has either been viewed,
 * and is then kept out by its impression, or scrolled out of reach.
 */
const sessionMemory = 400

/**
 * Resolves papers by id from the pool, falling back to the seed edition for
 * the clippings an offline feed served.
 * @param ids - Paper ids.
 * @returns The papers that are known, in no particular order.
 */
const knownPapers = (ids: ReadonlyArray<string>) =>
  Effect.gen(function*() {
    const repository = yield* ReaderStateRepository
    const pooled = yield* repository.papersByIds(ids)
    const found = new Set(pooled.map((paper) => paper.id))
    return [
      ...pooled,
      ...curatedPapers.filter((paper) =>
        ids.includes(paper.id) && !found.has(paper.id)
      ),
    ]
  })

/**
 * Attaches what other readers did with the papers on a page.
 * @param items - The page.
 * @returns The page, its exploration count, and how many other readers filed
 * and liked each paper.
 */
const withAudience = (items: ReadonlyArray<FeedItem>) =>
  Effect.gen(function*() {
    const repository = yield* ReaderStateRepository
    const readerId = yield* ReaderId
    const ids = items.map((item) => item.paper.id)
    return {
      items,
      exploration: items.filter((item) => item.exploration).length,
      alsoKeptBy: yield* repository.filedByOthers(ids, readerId),
      alsoLikedBy: yield* repository.likedByOthers(ids, readerId),
    }
  })

/**
 * Builds one feed page, in the stages of X's For You pipeline:
 *
 * 1. Query hydration: the reader's action sequence and the papers in it.
 * 2. Candidate sourcing (`catalog.ts`): followed topics deep, the rest wide.
 * 3. Filtering: nothing dismissed, liked or saved, shown while that showing
 * is on record, already served this session, or outside the deck asked for.
 * 4. Scoring: predicted engagement, author diversity, out-of-network discount.
 * 5. Selection: the best ten that keep the page diverse.
 * 6. Side effects: the session remembers what it served.
 * @param request - Topics, keywords, edition order, cursor and session.
 * @returns The page and the reader it was built for.
 */
export const getPaperFeedSnapshot = (request: FeedRequest) =>
  Effect
    .gen(function*() {
      const repository = yield* ReaderStateRepository
      const readerId = yield* ReaderId
      const ipHash = Option.getOrNull(yield* Effect.serviceOption(ClientIp))
      const session = yield* Effect.promise(() =>
        repository.accounts.session(readerId)
      )
      const signedIn = session.email !== null
      const subjects = guestSubjects(readerId, ipHash)
      const state = yield* repository.load
      const now = yield* Clock.currentTimeMillis
      const { sort, tags, topics } = request.query
      const history = yield* knownPapers(sequencePaperIds(state))

      // What every page says about the reader and deck it was built for.
      const reader = { profile: state.profile, query: request.query }

      // A shared edition is served as it was shared: no sourcing, no paging.
      if (request.edition !== undefined) {
        const shared = new Map(
          buildFeedItems(
            state,
            yield* knownPapers(request.edition),
            everyPaper,
            "recommended",
            history,
            now,
          )
            .map((item) => [item.paper.id, item] as const),
        )
        return {
          ...reader,
          ...(yield* withAudience(request.edition.flatMap((id) => {
            const item = shared.get(id)
            return item === undefined ? [] : [item]
          }))),
          origin: "pool" as const,
          pinned: true,
          accountRequired: false,
          guestRemaining: null,
          nextCursor: null,
        }
      }

      // Anonymous readers may scroll at most `anonymousPaperLimit` distinct
      // papers across refreshes (by reader cookie) and cookie resets (by IP
      // digest). Once exhausted, even a fresh cookie on the same IP skips
      // onboarding and goes straight to the account gate.
      const guestViewed = signedIn
        ? []
        : yield* repository.guestViewedPaperIds(subjects)
      const guestRemaining = signedIn
        ? null
        : Math.max(0, anonymousPaperLimit - guestViewed.length)
      if (guestRemaining === 0) {
        return {
          ...reader,
          items: [],
          exploration: 0,
          alsoKeptBy: {},
          alsoLikedBy: {},
          origin: "pool" as const,
          pinned: false,
          accountRequired: true,
          guestRemaining: 0,
          nextCursor: null,
        }
      }

      // Without an explicit session id, key the persisted session to the reader
      // so refreshing the page or loading the next batch serves a fresh batch.
      const sessionId = request.sessionId ?? `reader:${readerId}`
      const served = new Set([
        ...(yield* repository.loadFeedSession(sessionId)),
        ...decodeFeedCursor(request.cursor),
      ])
      // Papers the reader has liked, saved or hidden are never offered again,
      // in the pool, in trending heat, in the seed fallback or in repeats.
      const marked = markedPaperIds(state)
      const viewed = viewedPaperIds(state)
      const keptOut = new Set([
        ...marked,
        ...viewed,
        ...served,
        ...guestViewed,
      ])

      const sourced = yield* sourceCandidates({
        query: request.query,
        followed: followedTopics(state, history, now),
        excluded: [...marked, ...served, ...guestViewed],
        taste: sort === "recommended"
          ? deriveReaderTaste(state, history, now)
          : undefined,
        landing: request.cursor === null,
        now,
      })
      // With the source down and nothing pooled, the seed edition still
      // prints. A reader who has merely read everything gets no such refill.
      const papers = sourced.held
        ? sourced.papers
        : curatedPapers.filter((paper) => !keptOut.has(paper.id))

      // The trending edition is the reader's own feed led by what is being
      // picked up: by the literature (the rising stream) and by readers here.
      const today = new Date(now).toISOString().slice(0, 10)
      const sourcedIds = new Set(papers.map((paper) => paper.id))
      const heat = new Map((sort === "trending"
        ? yield* repository.trendingHeat({
          since: new Date(now - trendingHeatWindowMs),
          until: today,
          year: new Date(now).getUTCFullYear(),
          reader: yield* ReaderId,
          filter: request.query,
          excluded: [...marked, ...served],
          sourced: [...sourcedIds],
          perTopic: 20,
          weights: engagementWeights,
        })
        : [])
        .map(({ paperId, heat }) => [paperId, heat] as const))
      const heated = (yield* repository.papersByIds(
        [...heat.keys()].filter((id) =>
          !sourcedIds.has(id) && !keptOut.has(id)
        ),
      ))
        .filter((paper) =>
          paper.publishedOn !== undefined && paper.publishedOn <= today
        )

      const scored = buildFeedItems(
        state,
        [...papers, ...heated],
        request.query,
        sort,
        history,
        now,
      )
      const onboarding = state.profile === null
      // A reader who skipped the picks has told the feed nothing yet: until
      // they have looked at twenty papers, every slot is exploration.
      const unknownTaste = state.profile?.interests.length === 0
        && !state.reactions.some((reaction) =>
          reaction.kind === "onboard-keep"
          || reaction.kind === "onboard-reject"
        )
        && state
            .reactions
            .filter((reaction) => reaction.kind === "view")
            .length < 20
      const feed = unknownTaste
        ? scored.map((item) => ({ ...item, exploration: true }))
        : scored
      const edition = sort === "trending"
        ? splitTrending(
          feed,
          sourced.rising,
          heat,
          new Date(now).getUTCFullYear(),
        )
        : { lead: [], rest: feed }

      const pageLimit = guestRemaining === null
        ? feedPageSize
        : Math.min(feedPageSize, guestRemaining)
      // Only a reader who has run the pool dry is shown a paper again, and
      // never one they already liked, saved, hid or were served in this session.
      const repeats = onboarding || feed.length >= pageLimit || !signedIn
        ? []
        : buildFeedItems(
          state,
          yield* knownPapers(
            [...viewed].filter((id) => !served.has(id) && !marked.has(id)),
          ),
          request.query,
          sort,
          history,
          now,
        )
      const pageOptions = {
        limit: pageLimit,
        // A narrowed deck holds what the reader chose: a keyword may live in
        // one field, so a keyword deck lifts the cap from every topic.
        requestedTopics: tags.length > 0 ? Topic.literals : topics,
        ordered: sort === "latest" || sort === "citations",
      }
      const items = onboarding
        ? spreadAcrossTopics(
          [...edition.lead, ...edition.rest],
          onboardingPicks,
        )
        : buildFeedPage(edition.rest, {
          ...pageOptions,
          placed: buildFeedPage(edition.lead, pageOptions),
          repeats,
        })

      // Record the first paper served to an anonymous reader on a real deck so
      // refreshing or switching filters without client view calls still spends
      // from their five-paper allowance.
      const lead = items[0]
      if (!signedIn && !onboarding && lead !== undefined) {
        yield* repository.recordGuestViews(subjects, [lead.paper.id])
      }

      // A page with papers on it always points on: the next request sources
      // again and reads the catalog deeper if it has to. Only an empty page,
      // with nothing left to offer and nothing arriving, ends the feed.
      //
      // Anonymous readers never page past their remaining five-paper allowance.
      // The client asks for each cursor once, so no two pages may share one.
      // A session remembers what it served; its cursor only has to name the
      // page it follows. Without a session the cursor is the memory.
      const pageIds = items.map((item) => item.paper.id)
      const nowServed = [...served, ...pageIds]
      const nextCursor = onboarding || !signedIn || items.length === 0
        ? null
        : encodeFeedCursor(pageIds)
      if (!onboarding && pageIds.length > 0) {
        yield* repository.saveFeedSession(
          sessionId,
          nowServed.slice(-sessionMemory),
          nextCursor,
        )
      }

      return {
        ...reader,
        ...(yield* withAudience(items)),
        origin: !sourced.held
          ? "seed" as const
          : sourced.fetched
          ? "live" as const
          : "pool" as const,
        pinned: false,
        accountRequired: false,
        guestRemaining,
        nextCursor,
      }
    })
    .pipe(Effect.withSpan("feed.next"))

/**
 * Builds the first page of a deck the reader asked for and, when they are
 * signed in, keeps its filters with their account, so their next visit opens
 * on the same deck. Pages further down, and shared editions, change nothing.
 * The trending edition keeps its filters but not its order, which is the
 * edition's own.
 * @param request - The deck, cursor and session.
 * @returns The page.
 */
export const getRequestedFeedSnapshot = (request: FeedRequest) =>
  Effect.gen(function*() {
    if (request.cursor === null && request.edition === undefined) {
      const repository = yield* ReaderStateRepository
      const readerId = yield* ReaderId
      const { sort, ...filters } = request.query
      yield* Effect.promise(() =>
        repository.accounts.keepDeck(
          readerId,
          sort === "trending" ? filters : request.query,
        )
      )
    }
    return yield* getPaperFeedSnapshot(request)
  })

/**
 * Names the deck an edition opens on: the one a signed-in reader last asked
 * for, otherwise the whole edition (filters are not kept without an account).
 * @param edition - Which edition the page prints.
 * @returns The deck to print.
 */
export const openingDeck = (edition: "for-you" | "trending") =>
  Effect.gen(function*() {
    const repository = yield* ReaderStateRepository
    const readerId = yield* ReaderId
    const kept = yield* Effect.promise(() =>
      repository.accounts.keptDeck(readerId)
    )
    const deck: FeedQuery = kept ?? frontPageQuery
    return edition === "trending"
      ? { ...deck, sort: "trending" as const }
      : deck
  })

/** Specific tags offered per topic selection in the Filters sheet. */
const maxTopicTags = 16

/**
 * Lists the most frequent specific tags that subdivide the given broad topics.
 * Reads from the stored pool first and falls back to the frozen seed papers
 * when the pool holds nothing for those topics yet.
 * @param topics - Broad topics chosen in Filters.
 * @returns Distinct specific tags, never overlapping any broad topic name.
 */
export const getTopicTags = (topics: ReadonlyArray<Topic>) =>
  Effect
    .gen(function*() {
      if (topics.length === 0) {
        return [] as ReadonlyArray<string>
      }
      const repository = yield* ReaderStateRepository
      const pooled = yield* repository.topicTags(topics, maxTopicTags)
      if (pooled.length > 0) {
        return sanitizeTags(pooled, maxTopicTags)
      }
      const selected = new Set<string>(topics)
      const counts = new Map<
        string,
        { readonly label: string; count: number }
      >()
      for (const paper of curatedPapers) {
        if (!selected.has(paper.topics[0] ?? "")) {
          continue
        }
        for (const tag of sanitizeTags(paper.tags)) {
          const key = tag.toLowerCase()
          const entry = counts.get(key)
          if (entry !== undefined) {
            entry.count += 1
          } else {
            counts.set(key, { label: tag, count: 1 })
          }
        }
      }
      return [...counts.values()]
        .sort((left, right) =>
          right.count - left.count || left.label.localeCompare(right.label)
        )
        .slice(0, maxTopicTags)
        .map((entry) => entry.label)
    })
    .pipe(Effect.withSpan("papers.topicTags"))

export const getSavedPapers = Effect
  .gen(function*() {
    const repository = yield* ReaderStateRepository
    const state = yield* repository.load
    const savedIds = savedPaperIds(state)
    const items = new Map(
      buildFeedItems(state, yield* knownPapers(savedIds), everyPaper, "latest")
        .map((item) => [item.paper.id, item] as const),
    )

    return {
      items: savedIds.flatMap((id) => {
        const item = items.get(id)
        return item === undefined ? [] : [item]
      }),
      nextCursor: null,
      exploration: 0,
    }
  })
  .pipe(Effect.withSpan("saved.list"))

export const getPaperById = (id: string) =>
  knownPapers([id]).pipe(
    Effect.map(([paper]) => paper ?? null),
    Effect.withSpan("paper.byId"),
  )

export const getPaperAudience = (id: string) =>
  Effect
    .gen(function*() {
      const repository = yield* ReaderStateRepository
      return yield* repository.savedByReaders(id)
    })
    .pipe(Effect.withSpan("paper.audience"))

export const getPaperOpenedBy = (id: string) =>
  Effect
    .gen(function*() {
      const repository = yield* ReaderStateRepository
      return yield* repository.openedByReaders(id)
    })
    .pipe(Effect.withSpan("paper.opened-by"))

export const getPaperLikedBy = (id: string) =>
  Effect
    .gen(function*() {
      const repository = yield* ReaderStateRepository
      return yield* repository.likedByReaders(id)
    })
    .pipe(Effect.withSpan("paper.liked-by"))

export const getPaperHiddenBy = (id: string) =>
  Effect
    .gen(function*() {
      const repository = yield* ReaderStateRepository
      return yield* repository.hiddenByReaders(id)
    })
    .pipe(Effect.withSpan("paper.hidden-by"))

export const getSavedAudience: Effect.Effect<
  Record<string, number>,
  never,
  ReaderStateRepository | ReaderId
> = Effect
  .gen(function*() {
    const repository = yield* ReaderStateRepository
    const readerId = yield* ReaderId
    const savedIds = savedPaperIds(yield* repository.load)
    return savedIds.length === 0
      ? {}
      : yield* repository.filedByOthers(savedIds, readerId)
  })
  .pipe(Effect.withSpan("saved.audience"))

export const saveReaderProfile = (
  input: SaveProfileInput,
  request: FeedRequest,
) =>
  Effect
    .gen(function*() {
      const repository = yield* ReaderStateRepository
      yield* repository.saveProfile(input)
      return yield* getPaperFeedSnapshot(request)
    })
    .pipe(Effect.withSpan("PapersApp.saveProfile"))

export const onboardReader = (input: OnboardProfileInput) =>
  Effect
    .gen(function*() {
      const repository = yield* ReaderStateRepository
      yield* repository.onboard(input)
      return { seeded: true as const }
    })
    .pipe(Effect.withSpan("profile.onboard"))

/**
 * Records a reaction. A like or a save needs an account; taking one back does
 * not, so a reader keeps control of what they gave before the rule. Hiding and
 * opening the source stay open to every reader.
 * @param input - The paper and the reaction toggled on it.
 * @returns The reaction and whether it now stands, or `SignInRequired` for a
 * like or save given without an account.
 */
export const reactToPaper = (input: ReactToPaperInput) =>
  Effect
    .gen(function*() {
      const repository = yield* ReaderStateRepository
      const { kind } = input
      if (kind === "like" || kind === "bookmark") {
        const readerId = yield* ReaderId
        const session = yield* Effect.promise(() =>
          repository.accounts.session(readerId)
        )
        if (
          session.email === null
          && !holdsReaction(yield* repository.load, kind, input.paperId)
        ) {
          return yield* new SignInRequired({ kind })
        }
      }
      const active = yield* repository.react(input)

      return {
        paperId: input.paperId,
        kind: input.kind,
        active,
      }
    })
    .pipe(Effect.withSpan("PapersApp.react"))

export const trackPaperViews = (inputs: TrackPaperViewsInput) =>
  Effect
    .gen(function*() {
      const repository = yield* ReaderStateRepository
      yield* repository.track(inputs)
      const readerId = yield* ReaderId
      const session = yield* Effect.promise(() =>
        repository.accounts.session(readerId)
      )
      if (session.email === null) {
        const viewedIds = inputs
          .filter((input) => input.kind === "view")
          .map((input) => input.paperId)
        if (viewedIds.length > 0) {
          const ipHash = Option.getOrNull(yield* Effect.serviceOption(ClientIp))
          yield* repository.recordGuestViews(
            guestSubjects(readerId, ipHash),
            viewedIds,
          )
        }
      }
    })
    .pipe(Effect.withSpan("impression.flush"))

/**
 * Records one paper scrolled by an anonymous reader under both their reader
 * cookie and hashed client IP, returning their updated guest allowance status.
 * Signed-in readers are unaffected.
 * @param input - Paper scrolled into view.
 * @returns Total distinct guest views recorded and whether the limit is hit.
 */
export const recordGuestView = (input: RecordGuestViewInput) =>
  Effect
    .gen(function*() {
      const repository = yield* ReaderStateRepository
      const readerId = yield* ReaderId
      const session = yield* Effect.promise(() =>
        repository.accounts.session(readerId)
      )
      if (session.email !== null) {
        return { count: 0, limitReached: false }
      }
      const ipHash = Option.getOrNull(yield* Effect.serviceOption(ClientIp))
      const subjects = guestSubjects(readerId, ipHash)
      yield* repository.recordGuestViews(subjects, [input.paperId])
      const count = (yield* repository.guestViewedPaperIds(subjects)).length
      return {
        count,
        limitReached: count >= anonymousPaperLimit,
      }
    })
    .pipe(Effect.withSpan("guest.recordView"))

export const PapersApplicationLive = Layer.mergeAll(
  ReaderStateRepository.layer,
  CatalogRefresh.layer,
)
