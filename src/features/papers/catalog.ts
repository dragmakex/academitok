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
import { type CatalogOrder, fetchCatalogPage, streamDays } from "@/lib/openalex"
import * as Effect from "effect/Effect"

/** Papers on a feed page. */
export const feedPageSize = 10

/** Unseen papers of a topic below which its stream is read deeper: three pages. */
const lowWater = feedPageSize * 3

/**
 * Upstream requests a continuation page waits for. Each takes about a second,
 * and the reader is still four slides from needing the page.
 */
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
 * Lays out the pool queries of one request. Selected topics are read deep, in
 * one query per order. A keyword deck without topics reads every topic deep:
 * its windows count tagged papers only, and those may sit in any field. The
 * unfiltered feed reads every topic, the followed ones deeper, so no field is
 * left out and no field can crowd the rest out of the candidates.
 * @param deck - Requested topics and keywords.
 * @param sort - Requested edition order.
 * @param followed - Topics the reader follows.
 * @returns The queries to run.
 */
function readsFor(
  deck: Pick<FeedQuery, "topics" | "tags">,
  sort: FeedSort,
  followed: ReadonlyArray<Topic>,
): ReadonlyArray<Read> {
  const orders = streamsBySort[sort]
  if (deck.topics.length > 0 || deck.tags.length > 0) {
    const topics = deck.topics.length > 0
      ? deck.topics
      : [...Topic.literals, ""] as const
    return orders.map((order) => ({ order, topics, perTopic: topicWindow }))
  }

  const others = [
    ...Topic.literals.filter((other) => !followed.includes(other)),
    "",
  ] as const
  return orders.flatMap((order) => [
    { order, topics: followed, perTopic: followedWindow },
    { order, topics: others, perTopic: spreadWindow },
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
 * whatever else the pool happens to hold). Every later page, which the reader
 * is still slides away from, tops up what has run thin.
 * @param request - Deck, edition order and the reader it is for.
 * @param request.topics - Requested topics; none is every topic.
 * @param request.tags - Requested source keywords; none is every paper. The
 * pool is asked for tagged papers only, so a window is that many of them.
 * @param request.sort - Requested edition order.
 * @param request.followed - Topics the reader follows.
 * @param request.excluded - Papers the reader must not be offered.
 * @param request.landing - Whether this is the first page of an edition.
 * @param request.now - Current time.
 * @returns The candidates, which of them are rising, whether the source was
 * asked for more, and whether the pool holds anything for the request at all.
 */
export const sourceCandidates = (request: {
  readonly topics: ReadonlyArray<Topic>
  readonly tags: ReadonlyArray<string>
  readonly sort: FeedSort
  readonly followed: ReadonlyArray<Topic>
  readonly excluded: ReadonlyArray<string>
  readonly landing: boolean
  readonly now: number
}) =>
  Effect
    .gen(function*() {
      const repository = yield* ReaderStateRepository
      const reads = readsFor(request, request.sort, request.followed)
      /**
       * Reads the request's windows from the pool.
       * @param excluded - Papers to leave out.
       * @param perTopic - Papers per topic, or each read's own when absent.
       * @returns One window per read.
       */
      const readPool = (
        excluded: ReadonlyArray<string>,
        perTopic?: number,
      ) =>
        Effect.forEach(
          reads,
          (read) =>
            repository.candidatePapers({
              topics: read.topics,
              tags: request.tags,
              perTopic: perTopic ?? read.perTopic,
              ranking: read.order === "newest" ? "latest" : "citations",
              excluded,
              ...streamDays(read.order, request.now),
            }),
          { concurrency: "unbounded" },
        )

      const pooled = yield* readPool(request.excluded)
      const wanted = wantedPages(
        request.topics,
        reads,
        pooled,
        yield* repository.catalogStreams,
        request.now,
      )
      // The deck's own main stream: the unfiltered head, or a chosen topic's.
      const ownStream = (topic: TopicFilter) =>
        topic === "All"
          ? request.topics.length === 0
          : request.topics.includes(topic)
      const [first] = wanted
      const essential = first !== undefined && (
        new Set(pooled.flat().map((paper) => paper.id)).size < feedPageSize
        || (first.stream === undefined
          && ownStream(first.topic)
          && first.order === reads[0]?.order)
      )
      const arrived = yield* Effect.forEach(
        wanted.slice(
          0,
          request.landing ? (essential ? 1 : 0) : continuationBudget,
        ),
        (fetch) => readDeeper(fetch, request.now),
        { concurrency: "unbounded" },
      )
      const fetched = arrived.includes(true)
      const windows = fetched ? yield* readPool(request.excluded) : pooled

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

      return {
        papers: [...papers.values()],
        rising,
        fetched,
        held: papers.size > 0
          || (request.excluded.length > 0
            && (yield* readPool([], 1)).some((window) => window.length > 0)),
      } satisfies Candidates
    })
    .pipe(
      Effect.withSpan("feed.source", {
        attributes: {
          topics: request.topics.join(","),
          tags: request.tags.join(","),
          sort: request.sort,
        },
      }),
    )
