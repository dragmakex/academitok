/**
 * Feed benchmark and golden recorder.
 *
 * Seeds a throwaway PGlite directory through SQL alone (so the fixture does
 * not depend on the code under test), then drives the public feed API:
 *
 * With `--golden <file>` it writes every page of a fixed script of requests,
 * for five readers, as JSON: two builds that print the same file serve the
 * same feed, scores included. Without it, it times the requests a reader
 * makes, counts the statements they send and, under Node, samples what each
 * page allocates.
 *
 * Usage: `bun run scripts/bench-feed.ts [--golden out.json] [--iterations 30]
 * [--reader reader-heavy] [--deck "front page"] [--crowd 150]
 * [--concurrency 1] [--replay] [--database-url postgres://…/an-empty-database]`.
 * `--crowd` is how many other readers the fixture holds (the golden file is
 * recorded at 150); `--concurrency` is how many sessions read at once.
 * `--replay` instead runs a bounded synthetic held-out smoke evaluation, not
 * a real-world quality measurement. It does not seed or time a database.
 *
 * Under Node: `bun build scripts/bench-feed.ts --target=node
 * --packages=external --outfile .cache/bench-feed.mjs`, then
 * `node --expose-gc .cache/bench-feed.mjs`.
 */

import {
  type FeedQuery,
  type FeedRequest,
  frontPageQuery,
  type Paper,
} from "@/api/paper-schema"
import { Topic } from "@/api/paper-schema"
import {
  pgliteMigrationExecutor,
  postgresMigrationExecutor,
  runMigrations,
} from "@/db/migrations"
import type { ReaderStateRepository } from "@/db/reader-state-repository"
import {
  getPaperFeedSnapshot,
  getSavedAudience,
  getSavedPapers,
  PapersApplicationLive,
} from "@/features/papers/application"
import type { CatalogRefresh } from "@/features/papers/catalog-refresh"
import { evaluateReplay, type ReplayEvent } from "@/features/papers/replay"
import { ReaderId } from "@/lib/reader-id"
import { PGlite } from "@electric-sql/pglite"
import * as EffectArray from "effect/Array"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as ManagedRuntime from "effect/ManagedRuntime"
import { createHash } from "node:crypto"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import type { HeapProfiler } from "node:inspector"
import { Session } from "node:inspector/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import postgres from "postgres"

const day = 86_400_000
/** The instant every request is ranked at; fixed so two builds agree. */
const now = Date.UTC(2026, 11, 10, 12)
const realNow = Date.now.bind(Date)
Date.now = () => now

/**
 * Statements sent to the database and how long it was busy with them. The
 * embedded database runs one statement at a time and queues the rest, so the
 * busy time is the span in which any statement was outstanding, not the sum
 * of their waits.
 */
const database = { queries: 0, ms: 0, outstanding: 0, busySince: 0 }
for (const method of ["query", "exec", "transaction"] as const) {
  const original = PGlite.prototype[method]
  Reflect.set(
    PGlite.prototype,
    method,
    async function(this: PGlite, ...args: ReadonlyArray<unknown>) {
      if (database.outstanding === 0) {
        database.busySince = performance.now()
      }
      database.outstanding += 1
      try {
        return await Reflect.apply(original, this, args)
      } finally {
        database.queries += 1
        database.outstanding -= 1
        if (database.outstanding === 0) {
          database.ms += performance.now() - database.busySince
        }
      }
    },
  )
}

const argument = (name: string): string | undefined => {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 ? undefined : process.argv[index + 1]
}

/**
 * A small seeded generator (mulberry32), so every run seeds the same pool.
 * @param seed - Starting state.
 * @returns A function returning the next number in [0, 1).
 */
const random = (seed: number) => {
  let state = seed
  return () => {
    state = state + 0x6D2B79F5 | 0
    let mixed = Math.imul(state ^ state >>> 15, 1 | state)
    mixed = mixed + Math.imul(mixed ^ mixed >>> 7, 61 | mixed) ^ mixed
    return ((mixed ^ mixed >>> 14) >>> 0) / 4_294_967_296
  }
}

const next = random(20_261_210)
const int = (below: number) => Math.floor(next() * below)
const isoDay = (ageDays: number) =>
  new Date(now - ageDays * day).toISOString().slice(0, 10)

const papersPerTopic = 320
const topics = Topic.literals

/**
 * Writes an abstract whose wording leans on its topic, as real ones do.
 * @param topicIndex - The paper's primary topic.
 * @returns Between 120 and 260 words.
 */
const abstractOf = (topicIndex: number) => {
  const words: Array<string> = []
  const length = 120 + int(140)
  for (let index = 0; index < length; index++) {
    const roll = next()
    // Low word numbers are drawn far more often, as in real text.
    words.push(
      roll < 0.45
        ? `common${Math.floor(next() ** 3 * 400)}`
        : roll < 0.85
        ? `field${topicIndex}x${Math.floor(next() ** 2 * 300)}`
        : `rare${int(6_000)}`,
    )
  }
  return words.join(" ")
}

type SeedPaper = {
  readonly id: string
  readonly title: string
  readonly abstract: string
  readonly summary: string
  readonly year: number
  readonly published_on: string
  readonly venue: string
  readonly established_journal: boolean
  readonly authors: ReadonlyArray<string>
  readonly topics: ReadonlyArray<string>
  readonly tags: ReadonlyArray<string>
  readonly citations: number
  readonly read_minutes: number
  readonly site: string
  readonly source: string
  readonly external_url: string
  readonly is_open_access: boolean
}

const seedPapers = (): ReadonlyArray<SeedPaper> =>
  topics.flatMap((topic, topicIndex) =>
    EffectArray.makeBy(papersPerTopic, (index) => {
      // A third inside the rising window, a third acclaimed, a third older.
      const ageDays = index % 3 === 0
        ? 20 + int(330)
        : index % 3 === 1
        ? 370 + int(700)
        : 1_100 + int(3_000)
      const published = isoDay(ageDays)
      const abstract = abstractOf(topicIndex)
      const second = topics[(topicIndex + 1 + int(5)) % topics.length] ?? topic
      const id = `https://openalex.org/W${topicIndex * 10_000 + index}`
      return {
        id,
        title: `Title ${topic} ${index} ${abstract.slice(0, 60)}`,
        abstract,
        summary: abstract.slice(0, 217),
        year: Number(published.slice(0, 4)),
        published_on: published,
        venue: `Venue ${int(60)}`,
        established_journal: next() < 0.4,
        authors: EffectArray.makeBy(
          1 + int(5),
          () => `Author ${topicIndex}-${int(500)}`,
        ),
        topics: next() < 0.35 ? [topic, second] : [topic],
        tags: [
          `Tag ${topicIndex}-${int(25)}`,
          `Tag ${topicIndex}-${int(25)}`,
          ...(index % 10 === 0 ? ["Rare Finding"] : []),
        ],
        citations: Math.floor(next() ** 4 * 20_000),
        read_minutes: 1 + int(3),
        site: "OpenAlex",
        source: "openalex",
        external_url: `https://doi.org/10.1000/${topicIndex}.${index}`,
        is_open_access: next() < 0.7,
      }
    })
  )

type SeedEvent = {
  readonly id: string
  readonly reader_id: string
  readonly paper_id: string
  readonly at: string
}

/**
 * Writes one reader's history: views with dwell, likes (a few taken back),
 * saves, hides and source opens, each at its own instant.
 * @param readerId - The reader.
 * @param papers - The pool.
 * @param impressionCount - Papers the reader has been shown.
 * @returns Rows for `impressions` and `reactions`.
 */
const seedReader = (
  readerId: string,
  papers: ReadonlyArray<SeedPaper>,
  impressionCount: number,
) => {
  const impressions: Array<SeedEvent & { readonly dwell_ms: number | null }> =
    []
  const reactions: Array<
    SeedEvent & { readonly kind: string; readonly active: boolean }
  > = []
  let serial = 0
  for (let index = 0; index < impressionCount; index++) {
    // Mostly the reader's own three topics, the rest anywhere.
    const paper = papers[
      next() < 0.6
        ? int(3) * papersPerTopic + int(papersPerTopic)
        : int(papers.length)
    ]
    if (paper === undefined) {
      continue
    }
    // Spread over 80 days, never two events in one millisecond.
    const at = now - Math.floor(index / impressionCount * 80 * day) - index * 7
    const stamp = (offset: number) => new Date(at + offset).toISOString()
    const roll = next()
    impressions.push({
      id: `${readerId}-i${serial++}`,
      reader_id: readerId,
      paper_id: paper.id,
      at: stamp(0),
      dwell_ms: roll < 0.1 ? null : Math.floor(next() ** 2 * 90_000),
    })
    const kind = roll < 0.06
      ? "like"
      : roll < 0.09
      ? "bookmark"
      : roll < 0.11
      ? "hide"
      : roll < 0.16
      ? "open-site"
      : undefined
    if (kind !== undefined) {
      reactions.push({
        id: `${readerId}-r${serial++}`,
        reader_id: readerId,
        paper_id: paper.id,
        kind,
        active: true,
        at: stamp(1),
      })
      if (kind === "like" && next() < 0.15) {
        reactions.push({
          id: `${readerId}-r${serial++}`,
          reader_id: readerId,
          paper_id: paper.id,
          kind,
          active: false,
          at: stamp(2),
        })
      }
    }
  }
  return { impressions, reactions }
}

const readers = [
  { id: "reader-new", impressions: 0, interests: undefined, picks: false },
  // Skipped the picks and has seen little: every slot explores.
  { id: "reader-skipper", impressions: 8, interests: [], picks: false },
  // Kept six onboarding picks and threw nine away, all in one instant.
  { id: "reader-picker", impressions: 30, interests: [], picks: true },
  {
    id: "reader-typical",
    impressions: 300,
    interests: topics.slice(0, 3),
    picks: false,
  },
  {
    id: "reader-heavy",
    impressions: 3_000,
    interests: topics.slice(0, 3),
    picks: false,
  },
] as const

/** The empty database a run seeds: a PGlite directory or a Postgres. */
type Fixture = {
  readonly migrate: () => Promise<unknown>
  readonly query: (
    sql: string,
    params?: ReadonlyArray<string>,
  ) => Promise<unknown>
  readonly close: () => Promise<unknown>
}

/**
 * Opens the database a run seeds.
 * @param target - A Postgres URL, or an empty directory for PGlite.
 * @returns Its migration runner and a statement runner.
 */
const openFixture = async (target: string): Promise<Fixture> => {
  if (target.startsWith("postgres")) {
    const client = postgres(target, { max: 1, onnotice: () => undefined })
    return {
      migrate: () => runMigrations(postgresMigrationExecutor(client)),
      query: (sql, params = []) => client.unsafe(sql, [...params]),
      close: () => client.end(),
    }
  }
  const client = new PGlite(target)
  await client.waitReady
  return {
    migrate: () => runMigrations(pgliteMigrationExecutor(client)),
    query: (sql, params = []) => client.query(sql, [...params]),
    close: () => client.close(),
  }
}

/**
 * Builds the fixture database.
 * @param target - A Postgres URL, or an empty directory for PGlite.
 * @returns Seeding completion.
 */
const seed = async (target: string) => {
  const client = await openFixture(target)
  await client.migrate()

  const papers = seedPapers()
  for (let start = 0; start < papers.length; start += 500) {
    await client.query(
      `INSERT INTO papers (id, title, abstract, summary, year, published_on,
         venue, established_journal, authors, topics, tags, citations,
         read_minutes, site, source, external_url, is_open_access, fetched_at)
       SELECT id, title, abstract, summary, year, published_on, venue,
         established_journal, authors, topics, tags, citations, read_minutes,
         site, source, external_url, is_open_access, $2::timestamptz
       FROM jsonb_to_recordset($1::text::jsonb) AS row(id text, title text,
         abstract text, summary text, year integer, published_on date,
         venue text, established_journal boolean, authors jsonb, topics jsonb,
         tags jsonb, citations integer, read_minutes integer, site text,
         source text, external_url text, is_open_access boolean)`,
      [
        JSON.stringify(papers.slice(start, start + 500)),
        new Date(now).toISOString(),
      ],
    )
  }

  // Every stream is known, fresh and read to its end: nothing goes upstream.
  for (const topic of [...topics, "All"]) {
    for (const order of ["acclaimed", "rising", "newest", "most-cited"]) {
      await client.query(
        `INSERT INTO catalog_streams
           (topic, ordering, pages, exhausted, head_fetched_at)
         VALUES ($1, $2, 4, true, $3::timestamptz)`,
        [topic, order, new Date(realNow() + day).toISOString()],
      )
    }
  }

  const crowd = EffectArray.makeBy(
    Number(argument("crowd") ?? 150),
    (index) => ({
      id: `crowd-${index}`,
      impressions: 40,
      interests: undefined,
      picks: false,
    }),
  )
  for (const reader of [...readers, ...crowd]) {
    const rows = seedReader(reader.id, papers, reader.impressions)
    if (reader.picks) {
      const at = new Date(now - 3 * day).toISOString()
      for (let pick = 0; pick < 15; pick++) {
        rows.reactions.push({
          id: `${reader.id}-pick${pick}`,
          reader_id: reader.id,
          paper_id: papers[pick * 517]?.id ?? "",
          kind: pick < 6 ? "onboard-keep" : "onboard-reject",
          active: true,
          at,
        })
      }
    }
    if (reader.interests !== undefined) {
      await client.query(
        `INSERT INTO reader_profiles (id, name, institution, beats, onboarded_at)
         VALUES ($1, 'Reader', 'MIT', $2::text::jsonb, $3::timestamptz)`,
        [
          reader.id,
          JSON.stringify(reader.interests),
          new Date(now - 81 * day).toISOString(),
        ],
      )
    }
    await client.query(
      `INSERT INTO impressions
         (id, reader_id, paper_id, shown_at, dwell_ms, position, exploration)
       SELECT id, reader_id, paper_id, at, dwell_ms, 0, false
       FROM jsonb_to_recordset($1::text::jsonb) AS row(id text, reader_id text,
         paper_id text, at timestamptz, dwell_ms integer)`,
      [JSON.stringify(rows.impressions)],
    )
    await client.query(
      `INSERT INTO reactions (id, reader_id, paper_id, kind, active, created_at)
       SELECT id, reader_id, paper_id, kind, active, at
       FROM jsonb_to_recordset($1::text::jsonb) AS row(id text, reader_id text,
         paper_id text, kind text, active boolean, at timestamptz)`,
      [JSON.stringify(rows.reactions)],
    )
  }
  await client.query("ANALYZE")
  await client.close()
}

const deck = (query: Partial<FeedQuery>): FeedQuery => ({
  ...frontPageQuery,
  ...query,
})

/** The decks a reader opens, as the golden file records them. */
const decks: ReadonlyArray<readonly [string, FeedQuery]> = [
  ["front page", deck({})],
  ["trending", deck({ sort: "trending" })],
  [
    "latest in two topics",
    deck({ sort: "latest", topics: ["Computer Science", "Physics"] }),
  ],
  ["most cited", deck({ sort: "citations" })],
  ["one topic", deck({ topics: ["Neuroscience"] })],
  ["a tag", deck({ tags: ["rare finding"] })],
  ["trending tag", deck({ sort: "trending", tags: ["Rare Finding"] })],
  // Few enough papers that a reader runs it dry and is shown some again.
  ["narrow", deck({ topics: ["Computer Science"], tags: ["Tag 0-3"] })],
]

const percentile = (values: ReadonlyArray<number>, share: number) =>
  [...values].sort((left, right) => left - right)[
    Math.floor(values.length * share)
  ] ?? 0
const round = (value: number) => Math.round(value * 100) / 100
/**
 * Sums a sampled allocation tree.
 * @param node - A node of the profile.
 * @returns Bytes allocated at the node and below it.
 */
const allocatedBy = (node: HeapProfiler.SamplingHeapProfileNode): number =>
  node.children.reduce(
    (bytes, child) => bytes + allocatedBy(child),
    node.selfSize,
  )

if (process.argv.includes("--replay")) {
  // Replay has its own event RNG and never changes the default golden fixture.
  const replayRandom = random(20_261_211)
  const corpus: ReadonlyArray<Paper> = seedPapers()
    .filter((_, index) => index % 16 === 0)
    .map((seedPaper) => ({
      id: seedPaper.id,
      title: seedPaper.title,
      abstract: seedPaper.abstract,
      summary: seedPaper.summary,
      year: seedPaper.year,
      publishedOn: seedPaper.published_on,
      venue: seedPaper.venue,
      establishedJournal: seedPaper.established_journal,
      authors: seedPaper.authors,
      topics: topics.filter((topic) => seedPaper.topics.includes(topic)),
      tags: seedPaper.tags,
      citations: seedPaper.citations,
      readMinutes: seedPaper.read_minutes,
      site: "OpenAlex",
      source: "openalex",
      externalUrl: seedPaper.external_url,
      access: seedPaper.is_open_access ? "open" : "institution",
    }))
  const replayResults = []
  for (let reader = 0; reader < 3; reader++) {
    const preferredTopics = topics.slice(reader * 3, reader * 3 + 3)
    const preferred = corpus.filter((paper) =>
      paper.topics.some((topic) => preferredTopics.includes(topic))
    )
    const events: Array<ReplayEvent> = [{
      type: "profile",
      timestamp: now - 81 * day,
      profile: {
        name: `Synthetic ${reader}`,
        institution: "Guest",
        interests: preferredTopics,
      },
    }]
    for (let index = 0; index < 160; index++) {
      const pool = replayRandom() < 0.7 ? preferred : corpus
      const paper = pool[Math.floor(replayRandom() * pool.length)]
      if (paper === undefined) {
        continue
      }
      const timestamp = now - 80 * day + index * 3_600_000
      events.push({
        type: "reaction",
        reaction: { paperId: paper.id, kind: "view", active: true, timestamp },
      })
      const roll = replayRandom()
      if (roll < 0.4) {
        events.push({
          type: "reaction",
          reaction: {
            paperId: paper.id,
            kind: roll < 0.15
              ? "like"
              : roll < 0.3
              ? "bookmark"
              : "read-through",
            active: true,
            timestamp: timestamp + 1,
            ...(roll >= 0.3 ? { dwellMs: 60_000 } : {}),
          },
        })
      }
    }
    const result = evaluateReplay(corpus, events, 40)
    replayResults.push({
      reader: `synthetic-${reader}`,
      counts: result.counts,
      ranker: result.ranker,
      citationPopularity: result.citationPopularity,
      limitations: result.limitations,
    })
  }
  console.log(JSON.stringify(
    {
      mode: "synthetic-replay-smoke-only",
      warning:
        "Seeded synthetic feedback is not evidence of real-world recommendation quality.",
      corpusPapers: corpus.length,
      cutoff: 10,
      maxEvaluationsPerReader: 40,
      results: replayResults,
    },
    null,
    2,
  ))
  process.exit(0)
}

const seedOnly = argument("seed-only")
// An empty Postgres database instead of a PGlite directory: what production runs.
const databaseUrl = argument("database-url")
const dataDir = seedOnly ?? await mkdtemp(join(tmpdir(), "academitok-bench-"))
const seedStarted = performance.now()
await seed(databaseUrl ?? dataDir)
const seedMs = performance.now() - seedStarted
if (seedOnly !== undefined) {
  process.exit(0)
}

const runtime = ManagedRuntime.make(
  PapersApplicationLive.pipe(
    Layer.provide(
      ConfigProvider.layer(
        ConfigProvider.fromEnv({
          env: databaseUrl === undefined
            ? { PGLITE_READER_STATE_DIR: dataDir }
            : { DATABASE_URL: databaseUrl },
        }),
      ),
    ),
  ),
)

const as = <A>(
  readerId: string,
  effect: Effect.Effect<
    A,
    unknown,
    ReaderStateRepository | ReaderId | CatalogRefresh
  >,
) => runtime.runPromise(Effect.provideService(effect, ReaderId, readerId))

/**
 * Reads consecutive pages of one session, as a swiping reader does.
 * @param readerId - The reader.
 * @param query - The deck.
 * @param sessionId - The session, or none for the server-rendered path.
 * @param count - Pages to read.
 * @returns The pages.
 */
const readPages = async (
  readerId: string,
  query: FeedQuery,
  sessionId: string | undefined,
  count: number,
) => {
  const pages = []
  let cursor: string | null = null
  for (let page = 0; page < count; page++) {
    const request: FeedRequest = sessionId === undefined
      ? { query, cursor }
      : { query, cursor, sessionId }
    const snapshot = await as(readerId, getPaperFeedSnapshot(request))
    pages.push(snapshot)
    cursor = snapshot.nextCursor
    if (cursor === null) {
      break
    }
  }
  return pages
}

const goldenFile = argument("golden")
if (goldenFile !== undefined) {
  const golden: Record<string, unknown> = {}
  for (const reader of readers) {
    for (const [name, query] of decks) {
      golden[`${reader.id} / ${name} / session`] = await readPages(
        reader.id,
        query,
        `golden-${reader.id}-${name}`,
        4,
      )
      golden[`${reader.id} / ${name} / no session`] = await readPages(
        reader.id,
        query,
        undefined,
        2,
      )
    }
    const [front] = await readPages(reader.id, deck({}), undefined, 1)
    golden[`${reader.id} / shared edition`] = await as(
      reader.id,
      getPaperFeedSnapshot({
        query: deck({}),
        cursor: null,
        edition: front?.items.slice(0, 6).map((item) => item.paper.id) ?? [],
      }),
    )
    golden[`${reader.id} / saved`] = await as(reader.id, getSavedPapers)
    golden[`${reader.id} / saved audience`] = await as(
      reader.id,
      getSavedAudience,
    )
  }
  const text = JSON.stringify(golden, null, 1)
  await writeFile(goldenFile, text)
  console.log(JSON.stringify({
    golden: goldenFile,
    bytes: text.length,
    pages: Object.values(golden).flat().length,
    sha256: createHash("sha256").update(text).digest("hex"),
  }))
} else {
  const iterations = Number(argument("iterations") ?? 30)
  const onlyReader = argument("reader")
  const onlyDeck = argument("deck")
  const concurrency = Number(argument("concurrency") ?? 1)
  // V8's sampling profiler counts what a page allocates, collected or not.
  // Bun has no such counter, so the column reads zero there.
  const profiler = process.versions.bun === undefined
    ? new Session()
    : undefined
  profiler?.connect()

  const results: Array<Record<string, string | number>> = []
  for (const reader of readers) {
    for (const [name, query] of decks.slice(0, 3)) {
      if (
        (onlyReader !== undefined && reader.id !== onlyReader)
        || (onlyDeck !== undefined && name !== onlyDeck)
      ) {
        continue
      }
      const times: Array<number> = []
      const databaseMs: Array<number> = []
      let queries = 0
      let pagesRead = 0
      let elapsedMs = 0
      // Warm the statement caches and the JIT before measuring.
      for (let index = -5; index < iterations; index++) {
        if (index === 0) {
          await profiler?.post("HeapProfiler.startSampling", {
            samplingInterval: 4_096,
            includeObjectsCollectedByMajorGC: true,
            includeObjectsCollectedByMinorGC: true,
          })
        }
        database.queries = 0
        database.ms = 0
        const started = performance.now()
        // One landing page and the continuation the client prefetches, read
        // by as many sessions at once as the run asks for.
        const lanes = await Promise.all(
          EffectArray.makeBy(concurrency, async (lane) => {
            const laneStarted = performance.now()
            const pages = await readPages(
              reader.id,
              query,
              `bench-${name}-${index}-${lane}`,
              2,
            )
            return {
              pages: pages.length,
              msPerPage: (performance.now() - laneStarted) / pages.length,
            }
          }),
        )
        if (index >= 0) {
          const pages = lanes.reduce((sum, lane) => sum + lane.pages, 0)
          times.push(...lanes.map((lane) => lane.msPerPage))
          databaseMs.push(database.ms / pages)
          queries = database.queries / pages
          pagesRead += pages
          elapsedMs += performance.now() - started
        }
      }
      const sampled = await profiler?.post("HeapProfiler.stopSampling")
      results.push({
        reader: reader.id,
        deck: name,
        "median ms/page": round(percentile(times, 0.5)),
        "p95 ms/page": round(percentile(times, 0.95)),
        "db ms/page": round(percentile(databaseMs, 0.5)),
        "queries/page": queries,
        "pages/s": Math.round(pagesRead / elapsedMs * 1_000),
        "allocated MB/page": sampled === undefined ? 0 : round(
          allocatedBy(sampled.profile.head) / pagesRead / 1_048_576,
        ),
      })
    }
  }
  globalThis.gc?.()
  console.table(results)
  console.log(JSON.stringify({
    runtime: process.versions.bun === undefined
      ? `node ${process.version}`
      : `bun ${process.versions.bun}`,
    seedMs: Math.round(seedMs),
    heapAfterGcMb: round(process.memoryUsage().heapUsed / 1_048_576),
    rssMb: Math.round(process.memoryUsage().rss / 1_048_576),
    results,
  }))
}

await runtime.dispose()
await rm(dataDir, { recursive: true, force: true })
await rm(`${dataDir}.lock`, { recursive: true, force: true })
