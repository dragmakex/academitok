/**
 * Candidate sourcing: the stage of the pipeline that decides which papers a
 * reader can be offered at all, before anything is scored.
 *
 * X's For You feed draws candidates from the accounts a viewer follows and
 * from retrieval across everything else. Here the sources are streams of the
 * catalog, read through the pool: the topics a reader follows are read deeper,
 * every other topic is read for its best few. The pool is asked only for
 * papers this reader has not been shown, so each request finds what lies below
 * what they have already seen; when a topic's unseen supply runs thin the
 * catalog reads that topic's stream one page deeper. That is the whole reason
 * the feed does not end.
 */

import {
  type FeedQuery,
  type FeedSort,
  type Paper,
  Topic,
  type TopicFilter,
} from "@/api/paper-schema"
import type { CatalogStream } from "@/db/paper-pool"
import { ReaderStateRepository } from "@/db/reader-state-repository"
import { CatalogRefresh } from "@/features/papers/catalog-refresh"
import type { ReaderTaste } from "@/features/papers/recommendation"
import { type CatalogOrder, fetchCatalogPage, streamDays } from "@/lib/openalex"
import { ReaderId } from "@/lib/reader-id"
import * as Effect from "effect/Effect"

/** Papers on a feed page. */
export const feedPageSize = 10

/** Unseen papers of a topic below which its stream is read deeper: three pages. */
const lowWater = feedPageSize * 3

/** Nonessential upstream top-ups scheduled per page, bounded again by the runtime. */
const continuationBudget = 2

/** A stream's first page is read again after a day, so new work keeps arriving. */
const headTtlMs = 24 * 60 * 60 * 1_000

/** Papers read for a selected topic, and for every topic of a keyword deck. */
const topicWindow = 200

/** Papers read per followed topic in the unfiltered feed. */
const followedWindow = 60

/** Papers read per other topic in the unfiltered feed: six pages at two a page. */
const spreadWindow = 12

/**
 * The streams behind each edition order, main stream first. The front page and
 * the trending edition read the same two: established recent work and what is
 * being picked up now. They differ only in which of the two leads.
 */
const streamsBySort: Readonly<Record<FeedSort, ReadonlyArray<CatalogOrder>>> = {
  recommended: ["acclaimed", "rising"],
  trending: ["rising", "acclaimed"],
  latest: ["newest"],
  citations: ["most-cited"],
}

/** One pool query: a stream read back for some topics, so many papers each. */
type Read = {
  readonly order: CatalogOrder
  /** Primary topics; the empty string is the works no topic claims. */
  readonly topics: ReadonlyArray<Topic | "">
  readonly perTopic: number
}

/** One stream of one topic. */
type Want = { readonly topic: TopicFilter; readonly order: CatalogOrder }

/** One upstream page the catalog wants. */
type Fetch = Want & {
  readonly page: number
  /** What is already known of the stream, when it was fetched before. */
  readonly stream: CatalogStream | undefined
}

// Streams are told apart by topic and order; a newline occurs in neither.
const keyOf = (want: Want) => `${want.topic}\n${want.order}`

export type Candidates = {
  /** Every paper the reader may be offered, each once. */
  readonly papers: ReadonlyArray<Paper>
  /** Ids read from the `rising` stream: what the trending edition leads with. */
  readonly rising: ReadonlySet<string>
  /** Whether the source was asked for more while answering this request. */
  readonly fetched: boolean
  /**
   * Whether the pool holds anything for this request, shown to the reader or
   * not. A reader who has seen it all is not the same as a pool that is empty.
   */
  readonly held: boolean
}

/**
 * Names the streams a deck reads, main stream first. A stream that holds only
 * recent work cannot supply years before its window, so a deck asking for
 * them reads the all-time most-cited stream in its place.
 * @param query - Requested deck.
 * @param now - Current time.
 * @returns The streams to read, each once.
 */
function ordersFor(
  query: FeedQuery,
  now: number,
): ReadonlyArray<CatalogOrder> {
  const orders = streamsBySort[query.sort]
  if (query.fromYear === null && query.toYear === null) {
    return orders
  }
  const start = query.fromYear === null ? "" : `${query.fromYear}-01-01`
  return [
    ...new Set(orders.map((order) => {
      const { since } = streamDays(order, now)
      return since === undefined || start >= since ? order : "most-cited"
    })),
  ]
}

/**
 * Names the publication days one read covers: the stream's own window,
 * narrowed to the deck's years.
 * @param order - The stream read.
 * @param query - Requested deck.
 * @param now - Current time.
 * @returns First day, when bounded, and last day.
 */
function daysFor(order: CatalogOrder, query: FeedQuery, now: number) {
  const stream = streamDays(order, now)
  const start = query.fromYear === null ? undefined : `${query.fromYear}-01-01`
  const end = query.toYear === null ? undefined : `${query.toYear}-12-31`
  return {
    since: stream.since === undefined
        || (start !== undefined && start > stream.since)
      ? start
      : stream.since,
    until: end !== undefined && end < stream.until ? end : stream.until,
  }
}

/**
 * Lays out the pool queries of one request. Selected topics are read deep, in
 * one query per order. A keyword deck without topics reads every topic deep:
 * its windows count tagged papers only, and those may sit in any field. The
 * unfiltered feed reads every topic, the followed ones deeper, so no field is
 * left out and no field can crowd the rest out of the candidates. Excluded
 * topics are never read, so they are never fetched either.
 * @param query - Requested deck.
 * @param followed - Topics the reader follows.
 * @param now - Current time.
 * @returns The queries to run.
 */
function readsFor(
  query: FeedQuery,
  followed: ReadonlyArray<Topic>,
  now: number,
): ReadonlyArray<Read> {
  const orders = ordersFor(query, now)
  const excluded: ReadonlySet<string> = new Set(query.excludedTopics)
  const kept = (topic: Topic | "") => !excluded.has(topic)
  if (query.topics.length > 0 || query.tags.length > 0) {
    const wanted: ReadonlyArray<Topic | ""> = query.topics.length > 0
      ? query.topics
      : [...Topic.literals, ""]
    const topics = wanted.filter(kept)
    return orders.map((order) => ({ order, topics, perTopic: topicWindow }))
  }

  const others = [
    ...Topic.literals.filter((other) => !followed.includes(other)),
    "",
  ] as const
  return orders.flatMap((order) => [
    { order, topics: followed.filter(kept), perTopic: followedWindow },
    { order, topics: others.filter(kept), perTopic: spreadWindow },
  ])
}

/**
 * Decides which upstream pages would help this reader most, most needed
 * first: the unfiltered head when it was never read or the whole pool cannot
 * fill three pages, then each stream the request reads that was never
 * fetched, then each stream whose topic has run thin for this reader
 * (thinnest first), then each stream whose first page is more than a day old
 * (oldest first).
 * @param topics - Requested topics; none reads the unfiltered head too.
 * @param reads - The request's pool queries, main stream first.
 * @param windows - What each query returned.
 * @param streams - How far every stream has been read.
 * @param now - Current time.
 * @returns Pages to fetch, one per stream at most.
 */
function wantedPages(
  topics: ReadonlyArray<Topic>,
  reads: ReadonlyArray<Read>,
  windows: ReadonlyArray<ReadonlyArray<Paper>>,
  streams: ReadonlyArray<CatalogStream>,
  now: number,
): ReadonlyArray<Fetch> {
  const known = new Map(streams.map((stream) => [keyOf(stream), stream]))
  const unread: Array<Want> = []
  const thin: Array<Want & { readonly have: number }> = []
  const inUse = new Set<string>()
  const distinct = new Set<string>()

  for (const [index, read] of reads.entries()) {
    const have = new Map<string, number>()
    for (const paper of windows[index] ?? []) {
      distinct.add(paper.id)
      const primary = paper.topics[0] ?? ""
      have.set(primary, (have.get(primary) ?? 0) + 1)
    }
    for (const wanted of read.topics) {
      if (wanted === "") {
        continue
      }
      const want = { topic: wanted, order: read.order }
      const count = have.get(wanted) ?? 0
      inUse.add(keyOf(want))
      if (!known.has(keyOf(want))) {
        unread.push(want)
      } else if (count < Math.min(read.perTopic, lowWater)) {
        thin.push({ ...want, have: count })
      }
    }
  }
  thin.sort((left, right) => left.have - right.have)

  // One page of the unfiltered stream covers every field at once, which is
  // what a cold pool needs before anything else.
  const [main] = reads
  const everything: ReadonlyArray<Want> = topics.length === 0
      && main !== undefined
    ? [{ topic: "All", order: main.order }]
    : []
  for (const want of everything) {
    inUse.add(keyOf(want))
  }

  const pages = new Map<string, Fetch>()
  for (
    const want of [
      ...everything.filter((want) =>
        !known.has(keyOf(want)) || distinct.size < lowWater
      ),
      ...unread,
      ...thin,
    ]
  ) {
    const stream = known.get(keyOf(want))
    if (!pages.has(keyOf(want)) && stream?.exhausted !== true) {
      pages.set(keyOf(want), {
        ...want,
        page: (stream?.pages ?? 0) + 1,
        stream,
      })
    }
  }
  for (
    const stream of streams
      .filter((candidate) =>
        inUse.has(keyOf(candidate))
        && now - candidate.headFetchedAt.getTime() > headTtlMs
      )
      .sort((left, right) =>
        left.headFetchedAt.getTime() - right.headFetchedAt.getTime()
      )
  ) {
    if (!pages.has(keyOf(stream))) {
      pages.set(keyOf(stream), {
        topic: stream.topic,
        order: stream.order,
        page: 1,
        stream,
      })
    }
  }
  return [...pages.values()]
}

/**
 * Reads one upstream page into the pool and records how far the stream has
 * now been read. A failed request leaves the pool as it was.
 * @param fetch - The page to read.
 * @param now - Current time.
 * @returns Whether the page arrived.
 */
const readDeeper = (fetch: Fetch, now: number) => {
  const { order, page, stream, topic } = fetch
  return Effect
    .gen(function*() {
      const repository = yield* ReaderStateRepository
      const fetched = yield* Effect.tryPromise({
        try: () => fetchCatalogPage(topic, order, page, now),
        catch: () => new Error("OpenAlex catalog request failed"),
      })
      yield* repository.savePapers(fetched.papers)
      yield* repository.saveCatalogStream({
        topic,
        order,
        pages: Math.max(stream?.pages ?? 0, page),
        // Rereading the head says nothing about where the stream ends.
        exhausted: fetched.exhausted
          || (page === 1 && stream?.exhausted === true),
        headFetchedAt: page === 1 || stream === undefined
          ? new Date(now)
          : stream.headFetchedAt,
      })
      return true
    })
    .pipe(
      Effect.catch(() => Effect.succeed(false)),
      Effect.withSpan("catalog.refresh", {
        attributes: { topic, order, page },
      }),
    )
}

/**
 * Sources the papers one reader may be offered.
 *
 * The first page of an edition waits on the source only for what it cannot
 * do without: a page it could not otherwise fill, or the head of the edition's
 * own stream when that was never read (a "most cited" page must not be
 * whatever else the pool happens to hold). Nonessential top-ups run in the
 * server runtime's scope and never delay a page already supplied by the pool.
 * @param request - Deck and the reader it is for.
 * @param request.query - Requested deck: topics (none is every topic) less
 * the excluded ones, source keywords (none is every paper), years and order.
 * The pool is asked for tagged papers of those years only, so a window is
 * that many of them.
 * @param request.followed - Topics the reader follows.
 * @param request.excluded - Papers left out by id: what this session has
 * already served and what the reader has marked. What the reader was shown
 * the pool leaves out by itself.
 * @param request.taste - Optional learned content and authors for recommended retrieval.
 * @param request.landing - First page: only indispensable upstream work is started.
 * @param request.now - Current time.
 * @returns The candidates, which of them are rising, whether the source was
 * asked for more, and whether the pool holds anything for the request at all.
 */
export const sourceCandidates = (request: {
  readonly query: FeedQuery
  readonly followed: ReadonlyArray<Topic>
  readonly excluded: ReadonlyArray<string>
  readonly taste: ReaderTaste | undefined
  readonly landing: boolean
  readonly now: number
}) =>
  Effect
    .gen(function*() {
      const repository = yield* ReaderStateRepository
      const readerId = yield* ReaderId
      const { query } = request
      const reads = readsFor(query, request.followed, request.now)
      /**
       * Reads the request's windows from the pool.
       * @param reader - The reader whose shown papers are left out, with the
       * papers the request excludes, or undefined to read the pool as it stands.
       * @param perTopic - Papers per topic, or each read's own when absent.
       * @returns One window per read.
       */
      const readPool = (reader: string | undefined, perTopic?: number) =>
        Effect.forEach(
          reads,
          (read) =>
            repository.candidatePapers({
              topics: read.topics,
              tags: query.tags,
              perTopic: perTopic ?? read.perTopic,
              ranking: read.order === "newest" ? "latest" : "citations",
              excluded: reader === undefined ? [] : request.excluded,
              reader,
              ...daysFor(read.order, query, request.now),
            }),
          { concurrency: "unbounded" },
        )

      const pooled = yield* readPool(readerId)
      const wanted = wantedPages(
        query.topics,
        reads,
        pooled,
        yield* repository.catalogStreams,
        request.now,
      )
      // The deck's own main stream: the unfiltered head, or a chosen topic's.
      const ownStream = (topic: TopicFilter) =>
        topic === "All"
          ? query.topics.length === 0
          : query.topics.includes(topic)
      const [first] = wanted
      const essential = first !== undefined && (
        new Set(pooled.flat().map((paper) => paper.id)).size < feedPageSize
        || (first.stream === undefined
          && ownStream(first.topic)
          && first.order === reads[0]?.order)
      )
      // Only indispensable supply blocks a response, on landing or on a deep
      // page whose pool is dry. Other work outlives the request, not the server.
      const fetched = essential && first !== undefined
        ? yield* readDeeper(first, request.now)
        : false
      const refresh = yield* CatalogRefresh
      if (!request.landing) {
        for (
          const fetch of wanted.slice(
            essential ? 1 : 0,
            (essential ? 1 : 0) + continuationBudget,
          )
        ) {
          yield* refresh.start(
            keyOf(fetch),
            readDeeper(fetch, request.now)
              .pipe(
                Effect
                  .provideService(ReaderStateRepository, repository),
                Effect.asVoid,
              ),
          )
        }
      }
      const windows = fetched ? yield* readPool(readerId) : pooled

      const papers = new Map<string, Paper>()
      const rising = new Set<string>()
      for (const [index, read] of reads.entries()) {
        for (const paper of windows[index] ?? []) {
          papers.set(paper.id, paper)
          if (read.order === "rising") {
            rising.add(paper.id)
          }
        }
      }
      if (query.sort === "recommended" && request.taste !== undefined) {
        for (
          const paper of yield* repository.relatedPapers({
            taste: request.taste,
            filter: query,
            excluded: request.excluded,
            reader: readerId,
            until: new Date(request.now).toISOString().slice(0, 10),
            limit: 200,
          })
        ) {
          papers.set(paper.id, paper)
        }
      }

      return {
        papers: [...papers.values()],
        rising,
        fetched,
        // A reader who has seen it all is not a pool that is empty: when
        // nothing is left for them, look once at the pool as it stands.
        held: papers.size > 0
          || (yield* readPool(undefined, 1)).some((window) =>
            window.length > 0
          ),
      } satisfies Candidates
    })
    .pipe(
      Effect.withSpan("feed.source", {
        attributes: {
          topics: request.query.topics.join(","),
          excludedTopics: request.query.excludedTopics.join(","),
          tags: request.query.tags.join(","),
          fromYear: request.query.fromYear ?? "",
          toYear: request.query.toYear ?? "",
          sort: request.query.sort,
        },
      }),
    )
