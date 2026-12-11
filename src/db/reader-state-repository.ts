import {
  defaultReaderState,
  type OnboardProfileInput,
  type Paper,
  type PaperReaction,
  type ReactionKind,
  type ReactToPaperInput,
  ReaderState,
  type SaveProfileInput,
  type Topic,
  type TrackPaperViewInput,
} from "@/api/paper-schema"
import {
  type CatalogStream,
  makePaperPool,
  type PoolRelated,
  type PoolWindow,
} from "@/db/paper-pool"
import {
  feedSessionsTable,
  guestViewsTable,
  impressionsTable,
  reactionsTable,
  readerProfilesTable,
  readerStateTable,
} from "@/db/schema"
import {
  type HeatWindow,
  makeTrendingHeat,
  type PaperHeat,
} from "@/db/trending-heat"
import { minAbstractWords } from "@/lib/openalex"
import { ReaderId } from "@/lib/reader-id"
import { PGlite } from "@electric-sql/pglite"
import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  ne,
  not,
  type SQL,
  sql,
} from "drizzle-orm"
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core"
import { drizzle as drizzlePglite } from "drizzle-orm/pglite"
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js"
import * as Config from "effect/Config"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import { Buffer } from "node:buffer"
import { randomUUID } from "node:crypto"
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import postgres from "postgres"
import {
  type AccountsRepository,
  makeAccountsRepository,
} from "./account-repository"
import {
  type MigrationExecutor,
  pgliteMigrationExecutor,
  postgresMigrationExecutor,
  runMigrations,
} from "./migrations"

type RepositoryDatabaseConfig =
  | {
    readonly kind: "pglite"
    readonly dataDir: string | undefined
  }
  | {
    readonly kind: "postgres"
    readonly databaseUrl: string
  }

/** The rows one reader's state is rebuilt from: a bounded slice of their record. */
type StoredState = {
  readonly profile: typeof readerProfilesTable.$inferSelect | undefined
  /** The newest row of every like, save, hide and onboarding pick. */
  readonly toggles: ReadonlyArray<StoredReaction>
  /** The newest opens and reads at the source. */
  readonly events: ReadonlyArray<StoredReaction>
  /** The newest showings. */
  readonly impressions: ReadonlyArray<
    Pick<
      typeof impressionsTable.$inferSelect,
      "paperId" | "shownAt" | "dwellMs"
    >
  >
}

/** One stored reaction, as the state rebuild reads it. */
type StoredReaction = Pick<
  typeof reactionsTable.$inferSelect,
  "paperId" | "kind" | "active" | "createdAt" | "dwellMs"
>

/** Storage calls made for the request's reader, whose id leads the arguments. */
type ReaderOperations = {
  readonly saveProfile: (
    readerId: string,
    profile: SaveProfileInput,
  ) => Promise<void>
  readonly onboard: (
    readerId: string,
    input: OnboardProfileInput,
  ) => Promise<void>
  readonly react: (
    readerId: string,
    input: ReactToPaperInput,
  ) => Promise<boolean>
  /** Records one flush of a reader's showings, in the order they happened. */
  readonly track: (
    readerId: string,
    inputs: ReadonlyArray<TrackPaperViewInput>,
  ) => Promise<void>
  readonly loadFeedSession: (
    readerId: string,
    sessionId: string,
  ) => Promise<ReadonlyArray<string>>
  readonly saveFeedSession: (
    readerId: string,
    sessionId: string,
    seenPaperIds: ReadonlyArray<string>,
    cursor: string | null,
  ) => Promise<void>
}

/** Storage calls that span every reader: the pool, the catalog, the readouts. */
type SharedOperations = {
  readonly savePapers: (papers: ReadonlyArray<Paper>) => Promise<void>
  readonly papersByIds: (
    ids: ReadonlyArray<string>,
  ) => Promise<ReadonlyArray<Paper>>
  /** The papers one reader can still be offered: the best of each topic. */
  readonly candidatePapers: (
    window: PoolWindow,
  ) => Promise<ReadonlyArray<Paper>>
  readonly relatedPapers: (
    request: PoolRelated,
  ) => Promise<ReadonlyArray<Paper>>
  readonly topicTags: (
    topics: ReadonlyArray<Topic>,
    limit?: number,
  ) => Promise<ReadonlyArray<string>>
  /** Counts pooled papers carrying the given tag (case-insensitive). */
  readonly countTaggedPapers: (tag: string) => Promise<number>
  /** Distinct paper ids scrolled by any of the given guest subjects within the retention window. */
  readonly guestViewedPaperIds: (
    subjects: ReadonlyArray<string>,
  ) => Promise<ReadonlyArray<string>>
  /** Records distinct papers scrolled by an anonymous reader under their cookie and IP subjects. */
  readonly recordGuestViews: (
    subjects: ReadonlyArray<string>,
    paperIds: ReadonlyArray<string>,
  ) => Promise<void>
  readonly saveCatalogStream: (stream: CatalogStream) => Promise<void>
  readonly savedByReaders: (paperId: string) => Promise<number>
  readonly openedByReaders: (paperId: string) => Promise<number>
  readonly likedByReaders: (paperId: string) => Promise<number>
  readonly hiddenByReaders: (paperId: string) => Promise<number>
  readonly filedByOthers: (
    paperIds: ReadonlyArray<string>,
    readerId: string,
  ) => Promise<Record<string, number>>
  readonly likedByOthers: (
    paperIds: ReadonlyArray<string>,
    readerId: string,
  ) => Promise<Record<string, number>>
  /** Weighted recent interest, bounded per topic before papers are hydrated. */
  readonly trendingHeat: (
    window: HeatWindow,
  ) => Promise<ReadonlyArray<PaperHeat>>
}

type StateStorage = ReaderOperations & SharedOperations & {
  readonly stored: (readerId: string) => Promise<StoredState>
  /** The legacy JSON row, present only until its one migration has run. */
  readonly legacyStateJson: () => Promise<string | undefined>
  readonly migrate: (
    state: typeof ReaderState.Type,
    readerId: string,
  ) => Promise<void>
  /** How far the catalog has read every stream it has fetched from. */
  readonly catalogStreams: () => Promise<ReadonlyArray<CatalogStream>>
  readonly ping: () => Promise<void>
  readonly accounts: AccountsRepository
}

// The service is the storage lifted into Effect, so the operation lists above
// are the only place a method's signature is written.
type ReaderStateRepositoryShape =
  & {
    readonly [Name in keyof ReaderOperations]: ReaderOperations[Name] extends (
      readerId: string,
      ...args: infer Args
    ) => Promise<infer A> ? (...args: Args) => Effect.Effect<A, never, ReaderId>
      : never
  }
  & {
    readonly [Name in keyof SharedOperations]: SharedOperations[Name] extends (
      ...args: infer Args
    ) => Promise<infer A> ? (...args: Args) => Effect.Effect<A>
      : never
  }
  & {
    readonly load: Effect.Effect<typeof ReaderState.Type, never, ReaderId>
    readonly catalogStreams: Effect.Effect<ReadonlyArray<CatalogStream>>
    readonly ping: Effect.Effect<void>
    readonly accounts: AccountsRepository
  }

const decodeReaderState = Schema.decodeUnknownSync(ReaderState)
const defaultReaderId = "singleton"
/** Sessions idle for longer than this are no longer read, and are swept. */
const feedSessionTtlMs = 24 * 60 * 60 * 1000
/**
 * Impressions are retained this long (SPEC §6), and so is a read at the
 * source, which carries time spent. Every other reaction is kept.
 */
const impressionTtlMs = 90 * 24 * 60 * 60 * 1000
/**
 * How often one server process sweeps what has outlived its keep. The limits
 * are a day and 90 days, so an hour is prompt; between sweeps a page does not
 * wait on three deletes that find nothing.
 */
const sweepEveryMs = 60 * 60 * 1000
/**
 * Retention boundary for impressions.
 * @param now - Current time.
 * @returns Earliest instant an impression is still worth keeping.
 */
export const impressionCutoff = (now: Date): Date =>
  new Date(now.getTime() - impressionTtlMs)

/**
 * Reactions that stand or are taken back: a like, a save, a hide, an
 * onboarding pick. Only the newest row of each says anything, so one row per
 * paper and kind is read back, however often it was toggled. Every other kind
 * of reaction is an event and is read by recency.
 */
const toggleKinds = [
  "like",
  "bookmark",
  "hide",
  "onboard-keep",
  "onboard-reject",
] as const satisfies ReadonlyArray<ReactionKind>

/**
 * Newest impressions, and newest events, a reader's state is built from. The
 * ranker reads the newest 256 papers of each sequence; a paper can be shown
 * or opened more than once, so twice as many rows are fetched. A page's load
 * therefore costs the same however long the reader's history is.
 */
const loadedRows = 512

/**
 * Boot's teaser sweep (SPEC §7), run on every start and so not a migration.
 * Some journals give the source a one-sentence editor's teaser where the
 * abstract belongs, and the slide printed it as an all but empty clipping. The
 * catalog no longer admits an abstract under `minAbstractWords` words
 * (openalex.ts); this drops the ones already pooled, unless a reader has filed
 * the paper. A teaser runs well under 400 characters, so the cheap length test
 * spares nearly every row the word count.
 */
const sweepTeasersSql = `
  DELETE FROM papers
  WHERE source = 'openalex'
    AND length(abstract) < 400
    AND coalesce(
      array_length(regexp_split_to_array(btrim(abstract), '\\s+'), 1),
      0
    ) < ${minAbstractWords}
    AND id NOT IN (
      SELECT paper_id FROM reactions WHERE kind = 'bookmark'
    )
`

/**
 * Boot's schema work, the same on both storages: the migrations this database
 * has not recorded, then the teaser sweep.
 * @param executor - Database being booted.
 * @returns Completion; a migration that fails rejects, which fails the boot.
 */
const prepareSchema = async (executor: MigrationExecutor): Promise<void> => {
  await runMigrations(executor)
  await executor.exec(sweepTeasersSql)
}

const liveDatabaseConfig = Effect.gen(function*() {
  const nodeEnv = yield* Config.String("NODE_ENV").pipe(
    Config.orElse(() => Config.succeed("development")),
  )
  const rawDatabaseUrl = yield* Config.option(Config.String("DATABASE_URL"))
  const databaseUrl = Option.filter(
    Option.map(rawDatabaseUrl, (url) => url.trim()),
    (url) => url !== "",
  )
  const pgliteDataDir = yield* Config.String("PGLITE_READER_STATE_DIR").pipe(
    Config.orElse(() => Config.succeed("./data/pglite-reader-state")),
  )

  if (Option.isNone(databaseUrl) && nodeEnv === "production") {
    return yield* Effect.die(
      new Error(
        "DATABASE_URL is required when NODE_ENV=production; PGlite fallback is disabled in production.",
      ),
    )
  }

  return Option.match(databaseUrl, {
    onNone: () =>
      ({
        kind: "pglite",
        dataDir: pgliteDataDir,
      }) satisfies RepositoryDatabaseConfig,
    onSome: (url) =>
      ({
        kind: "postgres",
        databaseUrl: url,
      }) satisfies RepositoryDatabaseConfig,
  })
})

/**
 * Decodes the legacy JSON migration source.
 * @param stateJson - Stored JSON, when the migration source exists.
 * @returns Valid reader state or the default for invalid legacy data.
 */
function parseSourceState(stateJson: string | undefined) {
  if (stateJson === undefined) {
    return defaultReaderState
  }

  try {
    return decodeReaderState(JSON.parse(stateJson))
  } catch {
    return defaultReaderState
  }
}

/**
 * Converts legacy state events into normalized inserts.
 * @param state - Decoded legacy reader state.
 * @param readerId - Reader that owns the migrated rows.
 * @returns Reaction and impression rows for migration.
 */
function stateRows(
  state: typeof ReaderState.Type,
  readerId: string,
) {
  const reactions: Array<typeof reactionsTable.$inferInsert> = []
  const impressions: Array<typeof impressionsTable.$inferInsert> = []

  for (const reaction of [...state.reactions].reverse()) {
    if (reaction.kind === "view") {
      impressions.push({
        id: randomUUID(),
        readerId,
        paperId: reaction.paperId,
        shownAt: new Date(reaction.timestamp),
        dwellMs: null,
        position: 0,
        exploration: false,
      })
      continue
    }

    if (reaction.kind === "dwell") {
      let impression: typeof impressions[number] | undefined
      for (let index = impressions.length - 1; index >= 0; index -= 1) {
        const candidate = impressions[index]
        if (
          candidate?.paperId === reaction.paperId
          && candidate.dwellMs === null
        ) {
          impression = candidate
          break
        }
      }
      if (impression !== undefined) {
        impression.dwellMs = reaction.dwellMs ?? 0
      } else {
        impressions.push({
          id: randomUUID(),
          readerId,
          paperId: reaction.paperId,
          shownAt: new Date(reaction.timestamp),
          dwellMs: reaction.dwellMs ?? 0,
          position: 0,
          exploration: false,
        })
      }
      continue
    }

    reactions.push({
      id: randomUUID(),
      readerId,
      paperId: reaction.paperId,
      kind: reaction.kind,
      active: reaction.active,
      dwellMs: reaction.dwellMs ?? null,
      createdAt: new Date(reaction.timestamp),
    })
  }

  return { impressions, reactions }
}

/**
 * Reconstructs the ranker's reader state from normalized rows.
 * @param stored - Profile, the newest state of each mark, and the newest
 * events and impressions.
 * @returns Reader state for ranking, events newest first.
 */
function storedStateToReaderState(stored: StoredState): ReaderState {
  const reactions: Array<PaperReaction> = []
  for (const rows of [stored.toggles, stored.events]) {
    for (const reaction of rows) {
      reactions.push({
        paperId: reaction.paperId,
        kind: reaction.kind,
        active: reaction.active,
        timestamp: reaction.createdAt.getTime(),
        ...(reaction.dwellMs === null ? {} : { dwellMs: reaction.dwellMs }),
      })
    }
  }
  for (const impression of stored.impressions) {
    const seen = {
      paperId: impression.paperId,
      active: true,
      timestamp: impression.shownAt.getTime(),
    }
    if (impression.dwellMs !== null) {
      reactions.push({ ...seen, kind: "dwell", dwellMs: impression.dwellMs })
    }
    reactions.push({ ...seen, kind: "view" })
  }

  return {
    profile: stored.profile === undefined
      ? null
      : {
        name: stored.profile.name,
        institution: stored.profile.institution,
        interests: stored.profile.beats,
      },
    reactions: reactions.sort((left, right) =>
      right.timestamp - left.timestamp
    ),
  }
}

/**
 * Converts onboarding picks into persisted affinity signals.
 * @param input - Validated onboarding decision.
 * @param createdAt - Shared signal timestamp.
 * @param readerId - Reader that owns the signals.
 * @returns Reaction rows for kept and rejected papers.
 */
function onboardingRows(
  input: OnboardProfileInput,
  createdAt: Date,
  readerId: string,
) {
  if (input.skipped) {
    return []
  }
  return [
    ...input.keptPaperIds.map((paperId) => ({
      id: randomUUID(),
      readerId,
      paperId,
      kind: "onboard-keep" as const,
      active: true,
      createdAt,
    })),
    ...input.rejectedPaperIds.map((paperId) => ({
      id: randomUUID(),
      readerId,
      paperId,
      kind: "onboard-reject" as const,
      active: true,
      createdAt,
    })),
  ]
}

/**
 * Builds the storage both adapters share; everything in it is plain Drizzle
 * over the Postgres dialect, so only the connection differs between them.
 * @param db - Adapter's Drizzle database.
 * @param adapter - The two members that need the raw client.
 * @returns Storage operations.
 */
function makeStorage<
  Result extends PgQueryResultHKT,
  Tables extends Record<string, unknown>,
>(
  db: PgDatabase<Result, Tables>,
  adapter: Pick<StateStorage, "accounts" | "ping">,
): StateStorage {
  const pool = makePaperPool(db)
  /** Guests share one reader id, so their reactions say nothing of an audience. */
  const identified = ne(reactionsTable.readerId, defaultReaderId)

  /**
   * Counts the readers whose newest reaction of one kind to a paper is active.
   * The database keeps each reader's newest row and counts them; no reaction
   * row is read into the application.
   * @param kind - Reaction kind.
   * @param paperId - Paper being read out.
   * @param scope - Further reader filters.
   * @returns Number of readers.
   */
  // shortcut: newest wins by createdAt; a same-millisecond undo is ambiguous
  // until a sequence column exists.
  const readersOf = async (
    kind: ReactionKind,
    paperId: string,
    ...scope: ReadonlyArray<SQL>
  ) => {
    const latest = db
      .selectDistinctOn([reactionsTable.readerId], {
        active: reactionsTable.active,
      })
      .from(reactionsTable)
      .where(and(
        eq(reactionsTable.paperId, paperId),
        eq(reactionsTable.kind, kind),
        ...scope,
      ))
      .orderBy(reactionsTable.readerId, desc(reactionsTable.createdAt))
      .as("latest")
    const [row] = await db
      .select({ readers: count() })
      .from(latest)
      .where(eq(latest.active, true))
    return row?.readers ?? 0
  }

  /**
   * Counts, per paper, the other identified readers whose newest reaction of
   * one kind is active, in the database as `readersOf` does.
   * @param kind - Reaction kind.
   * @param paperIds - Papers being read out.
   * @param readerId - Reader left out of the count.
   * @returns Paper id to reader count, omitting papers with none.
   */
  const othersOf = async (
    kind: ReactionKind,
    paperIds: ReadonlyArray<string>,
    readerId: string,
  ): Promise<Record<string, number>> => {
    if (paperIds.length === 0) {
      return {}
    }
    const latest = db
      .selectDistinctOn([reactionsTable.paperId, reactionsTable.readerId], {
        paperId: reactionsTable.paperId,
        active: reactionsTable.active,
      })
      .from(reactionsTable)
      .where(and(
        inArray(reactionsTable.paperId, paperIds),
        eq(reactionsTable.kind, kind),
        ne(reactionsTable.readerId, readerId),
        identified,
      ))
      .orderBy(
        reactionsTable.paperId,
        reactionsTable.readerId,
        desc(reactionsTable.createdAt),
      )
      .as("latest")
    const rows = await db
      .select({ paperId: latest.paperId, readers: count() })
      .from(latest)
      .where(eq(latest.active, true))
      .groupBy(latest.paperId)
    return Object.fromEntries(rows.map((row) => [row.paperId, row.readers]))
  }

  /** When this process last swept, in epoch milliseconds; zero before it has. */
  let sweptAt = 0

  return {
    ...adapter,
    loadFeedSession: async (readerId, sessionId) => {
      const now = new Date()
      const liveSince = new Date(now.getTime() - feedSessionTtlMs)
      // What has outlived its keep is deleted here, at most once an hour per
      // process: expired sessions, and what the privacy notice says is deleted
      // after 90 days, which is impressions and reads at the source (they
      // carry time spent). No other reaction is swept. A sweep that fails is
      // tried again by the next request.
      if (now.getTime() - sweptAt >= sweepEveryMs) {
        const previous = sweptAt
        sweptAt = now.getTime()
        try {
          await Promise.all([
            db
              .delete(feedSessionsTable)
              .where(lt(feedSessionsTable.updatedAt, liveSince)),
            db
              .delete(impressionsTable)
              .where(lt(impressionsTable.shownAt, impressionCutoff(now))),
            db
              .delete(reactionsTable)
              .where(and(
                // Spelled out, not bound, so the planner sees the predicate
                // of the index that holds read-throughs by age.
                sql`${reactionsTable.kind} = 'read-through'`,
                lt(reactionsTable.createdAt, impressionCutoff(now)),
              )),
            db
              .delete(guestViewsTable)
              .where(lt(guestViewsTable.seenAt, impressionCutoff(now))),
          ])
        } catch (error) {
          sweptAt = previous
          throw error
        }
      }
      const row = await db
        .select()
        .from(feedSessionsTable)
        .where(and(
          eq(feedSessionsTable.id, sessionId),
          eq(feedSessionsTable.readerId, readerId),
          // An expired session is not read, whether or not it is swept yet.
          gte(feedSessionsTable.updatedAt, liveSince),
        ))
        .limit(1)
        .then(([found]) => found)
      return row?.seenPaperIds ?? []
    },
    saveFeedSession: async (readerId, sessionId, seenPaperIds, cursor) => {
      const updatedAt = new Date()
      const session = {
        readerId,
        seenPaperIds,
        cursor,
        updatedAt,
      }
      await db
        .insert(feedSessionsTable)
        .values({ id: sessionId, ...session })
        .onConflictDoUpdate({
          target: feedSessionsTable.id,
          set: session,
          setWhere: eq(feedSessionsTable.readerId, readerId),
        })
    },
    savePapers: pool.save,
    papersByIds: pool.byIds,
    candidatePapers: pool.candidates,
    relatedPapers: pool.related,
    topicTags: pool.topicTags,
    countTaggedPapers: pool.countTagged,
    guestViewedPaperIds: async (subjects) => {
      if (subjects.length === 0) {
        return []
      }
      const rows = await db
        .selectDistinct({ paperId: guestViewsTable.paperId })
        .from(guestViewsTable)
        .where(and(
          inArray(guestViewsTable.subject, subjects),
          gte(guestViewsTable.seenAt, impressionCutoff(new Date())),
        ))
      return rows.map((row) => row.paperId)
    },
    recordGuestViews: async (subjects, paperIds) => {
      if (subjects.length === 0 || paperIds.length === 0) {
        return
      }
      const seenAt = new Date()
      const distinctPapers = [...new Set(paperIds)]
      const rows = subjects.flatMap((subject) =>
        distinctPapers.map((paperId) => ({ subject, paperId, seenAt }))
      )
      await db
        .insert(guestViewsTable)
        .values(rows)
        .onConflictDoNothing()
    },
    catalogStreams: pool.streams,
    saveCatalogStream: pool.saveStream,
    onboard: async (readerId, input) => {
      const createdAt = new Date()
      await db.transaction(async (tx) => {
        await tx
          .insert(readerProfilesTable)
          .values({
            id: readerId,
            name: "Guest Reader",
            institution: "Guest",
            beats: [],
            onboardedAt: createdAt,
          })
          .onConflictDoUpdate({
            target: readerProfilesTable.id,
            set: { onboardedAt: createdAt },
          })
        await tx.delete(reactionsTable).where(and(
          eq(reactionsTable.readerId, readerId),
          inArray(reactionsTable.kind, [
            "onboard-keep",
            "onboard-reject",
          ]),
        ))
        const rows = onboardingRows(input, createdAt, readerId)
        if (rows.length > 0) {
          await tx.insert(reactionsTable).values(rows)
        }
      })
    },
    stored: async (readerId) => {
      const reaction = {
        paperId: reactionsTable.paperId,
        kind: reactionsTable.kind,
        active: reactionsTable.active,
        createdAt: reactionsTable.createdAt,
        dwellMs: reactionsTable.dwellMs,
      }
      const mine = eq(reactionsTable.readerId, readerId)
      const isToggle = inArray(reactionsTable.kind, toggleKinds)
      const [profile, toggles, events, impressions] = await Promise.all([
        db
          .select()
          .from(readerProfilesTable)
          .where(eq(readerProfilesTable.id, readerId))
          .limit(1)
          .then(([row]) => row),
        db
          .selectDistinctOn(
            [reactionsTable.paperId, reactionsTable.kind],
            reaction,
          )
          .from(reactionsTable)
          .where(and(mine, isToggle))
          .orderBy(
            reactionsTable.paperId,
            reactionsTable.kind,
            desc(reactionsTable.createdAt),
          ),
        // Whatever is not a toggle is an event: a kind added later is read
        // here by default, never silently left out.
        db
          .select(reaction)
          .from(reactionsTable)
          .where(and(mine, not(isToggle)))
          .orderBy(desc(reactionsTable.createdAt))
          .limit(loadedRows),
        db
          .select({
            paperId: impressionsTable.paperId,
            shownAt: impressionsTable.shownAt,
            dwellMs: impressionsTable.dwellMs,
          })
          .from(impressionsTable)
          .where(eq(impressionsTable.readerId, readerId))
          .orderBy(desc(impressionsTable.shownAt))
          .limit(loadedRows),
      ])
      return { profile, toggles, events, impressions }
    },
    legacyStateJson: () =>
      db
        .select({ stateJson: readerStateTable.stateJson })
        .from(readerStateTable)
        .where(eq(readerStateTable.id, defaultReaderId))
        .limit(1)
        .then(([row]) => row?.stateJson),
    migrate: async (state, readerId) => {
      const rows = stateRows(state, readerId)
      await db.transaction(async (tx) => {
        await tx.delete(reactionsTable).where(
          eq(reactionsTable.readerId, readerId),
        )
        await tx.delete(impressionsTable).where(
          eq(impressionsTable.readerId, readerId),
        )
        await tx.delete(readerProfilesTable).where(
          eq(readerProfilesTable.id, readerId),
        )
        if (state.profile !== null) {
          await tx.insert(readerProfilesTable).values({
            id: readerId,
            name: state.profile.name,
            institution: state.profile.institution,
            beats: state.profile.interests,
            onboardedAt: new Date(),
          })
        }
        if (rows.reactions.length > 0) {
          await tx.insert(reactionsTable).values(rows.reactions)
        }
        if (rows.impressions.length > 0) {
          await tx.insert(impressionsTable).values(rows.impressions)
        }
        await tx.delete(readerStateTable).where(
          eq(readerStateTable.id, defaultReaderId),
        )
      })
    },
    saveProfile: async (readerId, input) => {
      const profile = {
        name: input.name.trim(),
        institution: input.institution,
        beats: [...new Set(input.interests)],
      }
      await db
        .insert(readerProfilesTable)
        .values({ id: readerId, ...profile, onboardedAt: new Date() })
        .onConflictDoUpdate({ target: readerProfilesTable.id, set: profile })
    },
    react: async (readerId, input) => {
      const createdAt = new Date()
      const current = input.kind === "open-site"
        ? undefined
        : await db
          .select()
          .from(reactionsTable)
          .where(and(
            eq(reactionsTable.readerId, readerId),
            eq(reactionsTable.paperId, input.paperId),
            eq(reactionsTable.kind, input.kind),
          ))
          .orderBy(desc(reactionsTable.createdAt))
          .limit(1)
          .then(([row]) => row)
      const active = input.kind === "open-site" || current?.active !== true
      await db.insert(reactionsTable).values({
        id: randomUUID(),
        readerId,
        paperId: input.paperId,
        kind: input.kind,
        active,
        createdAt,
      })
      return active
    },
    track: async (readerId, inputs) => {
      // One flush is written in at most three statements, whatever its size:
      // a showing and the dwell that followed it in the same flush are one
      // row from the start.
      type Showing = typeof impressionsTable.$inferInsert
      const now = Date.now()
      const shown: Array<Showing> = []
      const undwelled = new Map<string, Showing>()
      const late: Array<
        { readonly input: TrackPaperViewInput; readonly at: Date }
      > = []
      const reads: Array<typeof reactionsTable.$inferInsert> = []

      for (const [index, input] of inputs.entries()) {
        // Events keep their order: a millisecond apart, the last one now.
        const at = new Date(now - (inputs.length - 1 - index))
        if (input.kind === "read-through") {
          // A read at the source is the reader's own act, not a showing, so
          // it is stored with their reactions. It carries time spent, so the
          // sweep deletes it with the impressions.
          reads.push({
            id: randomUUID(),
            readerId,
            paperId: input.paperId,
            kind: input.kind,
            active: true,
            dwellMs: input.dwellMs,
            createdAt: at,
          })
          continue
        }
        if (input.kind === "dwell") {
          const pending = undwelled.get(input.paperId)
          if (pending === undefined) {
            late.push({ input, at })
          } else {
            pending.dwellMs = input.dwellMs
            undwelled.delete(input.paperId)
          }
          continue
        }
        const showing: Showing = {
          id: randomUUID(),
          readerId,
          paperId: input.paperId,
          shownAt: at,
          dwellMs: null,
          position: input.position,
          exploration: input.exploration,
        }
        shown.push(showing)
        undwelled.set(input.paperId, showing)
      }

      // A dwell whose showing arrived in an earlier flush completes that
      // stored showing: the newest one of the paper still without a dwell.
      const waiting = late.length === 0 ? [] : await db
        .selectDistinctOn([impressionsTable.paperId], {
          id: impressionsTable.id,
          paperId: impressionsTable.paperId,
        })
        .from(impressionsTable)
        .where(and(
          eq(impressionsTable.readerId, readerId),
          inArray(
            impressionsTable.paperId,
            late.map(({ input }) => input.paperId),
          ),
          isNull(impressionsTable.dwellMs),
        ))
        .orderBy(impressionsTable.paperId, desc(impressionsTable.shownAt))
      const stored = new Map(
        waiting.map((row) => [row.paperId, row.id] as const),
      )
      for (const { at, input } of late) {
        // A stored showing takes one dwell; a second is a showing of its own.
        const id = stored.get(input.paperId) ?? randomUUID()
        stored.delete(input.paperId)
        shown.push({
          id,
          readerId,
          paperId: input.paperId,
          shownAt: at,
          dwellMs: input.dwellMs,
          position: input.position,
          exploration: input.exploration,
        })
      }

      if (shown.length > 0) {
        // On a stored showing only the dwell is written; the rest of the row
        // stands as it was shown.
        await db
          .insert(impressionsTable)
          .values(shown)
          .onConflictDoUpdate({
            target: impressionsTable.id,
            set: { dwellMs: sql`excluded.dwell_ms` },
          })
      }
      if (reads.length > 0) {
        await db.insert(reactionsTable).values(reads)
      }
    },
    savedByReaders: (paperId) => readersOf("bookmark", paperId, identified),
    openedByReaders: (paperId) => readersOf("open-site", paperId, identified),
    // Likes alone count the shared guest reader as one more reader.
    likedByReaders: (paperId) => readersOf("like", paperId),
    hiddenByReaders: (paperId) => readersOf("hide", paperId, identified),
    filedByOthers: (paperIds, readerId) =>
      othersOf("bookmark", paperIds, readerId),
    likedByOthers: (paperIds, readerId) => othersOf("like", paperIds, readerId),
    trendingHeat: makeTrendingHeat(db),
  }
}

/**
 * Builds the repository service over storage.
 * @param storage - Database operations.
 * @returns Reader-state repository service.
 */
function makeRepositoryService(storage: StateStorage) {
  let ready: Promise<void> | undefined

  // The legacy JSON row goes to the first reader a process serves, once.
  const ensureMigrated = (readerId: string = defaultReaderId) => {
    ready ??= (async () => {
      const sourceJson = await storage.legacyStateJson()
      if (sourceJson !== undefined) {
        await storage.migrate(parseSourceState(sourceJson), readerId)
      }
    })()
    // A transient failure must not poison the memo: clear it so the next
    // request retries the migration instead of dying forever.
    ready.catch(() => {
      ready = undefined
    })
    return ready
  }

  /**
   * Lifts a storage call that runs for the request's reader.
   * @param run - Storage call taking the reader id first.
   * @returns The call as an effect that resolves the request's identity.
   */
  const forReader = <Args extends ReadonlyArray<unknown>, A>(
    run: (readerId: string, ...args: Args) => Promise<A>,
  ) =>
  (...args: Args): Effect.Effect<A, never, ReaderId> =>
    Effect.gen(function*() {
      const readerId = yield* ReaderId
      yield* Effect.promise(() => ensureMigrated(readerId))
      return yield* Effect.promise(() => run(readerId, ...args))
    })

  /**
   * Lifts a storage call that spans every reader.
   * @param run - Storage call.
   * @returns The call as an effect.
   */
  const forAll = <Args extends ReadonlyArray<unknown>, A>(
    run: (...args: Args) => Promise<A>,
  ) =>
  (...args: Args): Effect.Effect<A> =>
    Effect.promise(async () => {
      await ensureMigrated()
      return run(...args)
    })

  return ReaderStateRepository.of(
    {
      accounts: storage.accounts,
      ping: Effect.promise(storage.ping),
      load: forReader(async (readerId) =>
        storedStateToReaderState(await storage.stored(readerId))
      )(),
      saveProfile: forReader(storage.saveProfile),
      onboard: forReader(storage.onboard),
      react: forReader(storage.react),
      track: forReader(storage.track),
      loadFeedSession: forReader(storage.loadFeedSession),
      saveFeedSession: forReader(storage.saveFeedSession),
      savePapers: forAll(storage.savePapers),
      papersByIds: forAll(storage.papersByIds),
      candidatePapers: forAll(storage.candidatePapers),
      relatedPapers: forAll(storage.relatedPapers),
      topicTags: forAll(storage.topicTags),
      countTaggedPapers: forAll(storage.countTaggedPapers),
      guestViewedPaperIds: forAll(storage.guestViewedPaperIds),
      recordGuestViews: forAll(storage.recordGuestViews),
      catalogStreams: forAll(storage.catalogStreams)(),
      saveCatalogStream: forAll(storage.saveCatalogStream),
      savedByReaders: forAll(storage.savedByReaders),
      openedByReaders: forAll(storage.openedByReaders),
      likedByReaders: forAll(storage.likedByReaders),
      hiddenByReaders: forAll(storage.hiddenByReaders),
      filedByOthers: forAll(storage.filedByOthers),
      likedByOthers: forAll(storage.likedByOthers),
      trendingHeat: forAll(storage.trendingHeat),
    } satisfies ReaderStateRepositoryShape,
  )
}

/**
 * Selects the configured database adapter.
 * @param config - Resolved database configuration.
 * @returns Repository construction effect.
 */
function makeRepository(config: RepositoryDatabaseConfig) {
  return config.kind === "postgres"
    ? makePostgresRepository(config.databaseUrl)
    : makePgliteRepository(config.dataDir)
}

const delay = async (ms: number): Promise<void> => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

/**
 * Retries boot's schema work so a brief database restart or failover, or a
 * second server creating the migration ledger in the same instant, does not
 * brick the process; waits ≈23s in total before giving up. A retry resumes
 * after the last migration the ledger recorded.
 * @param run - Schema work to run.
 * @returns Schema work completion.
 */
const migrateWithRetry = async (run: () => Promise<unknown>): Promise<void> => {
  const delays = [1_000, 2_000, 4_000, 8_000, 8_000]
  for (let attempt = 0;; attempt++) {
    try {
      await run()
      return
    } catch (error) {
      if (attempt >= delays.length) {
        throw error
      }
      await delay(delays[attempt])
    }
  }
}

/**
 * Builds the Postgres-backed reader-state repository.
 * @param databaseUrl - PostgreSQL connection URL.
 * @returns Scoped repository construction effect.
 */
function makePostgresRepository(databaseUrl: string) {
  return Effect
    .gen(function*() {
      const client = postgres(databaseUrl, {
        prepare: false,
        max: 20,
        idle_timeout: 30,
        connect_timeout: 10,
      })
      yield* Effect.addFinalizer(() => Effect.promise(() => client.end()))
      yield* Effect.promise(() =>
        migrateWithRetry(() => prepareSchema(postgresMigrationExecutor(client)))
      )
      return makeRepositoryService(makeStorage(drizzlePostgres(client), {
        accounts: makeAccountsRepository({
          query: <Row extends Record<string, unknown>>(
            sql: string,
            params: ReadonlyArray<string | number | boolean | Date | null>,
          ) =>
            client.unsafe<Row[]>(
              sql,
              // postgres.js infers column types for `unsafe` queries and its
              // timestamptz serializer chokes on Date inputs; ISO strings bind
              // cleanly to every timestamptz/text column here.
              params.map((param) =>
                param instanceof Date ? param.toISOString() : param
              ),
            ),
        }),
        ping: async () => {
          await client`SELECT 1`
        },
      }))
    })
    .pipe(Effect.orDie)
}

/**
 * Refusal to open a PGlite data directory another live process already owns.
 */
export class PgliteLockError extends Error {
  readonly dataDir: string
  readonly ownerPid: number

  /**
   * Builds the cross-process refusal.
   * @param dataDir - Directory the other process owns.
   * @param ownerPid - Live process currently using it.
   */
  constructor(dataDir: string, ownerPid: number) {
    super(
      `Another AcademiTok server (pid ${ownerPid}) is already using ${dataDir}. Stop that server, or point PGLITE_READER_STATE_DIR at a different directory.`,
    )
    this.name = "PgliteLockError"
    this.dataDir = dataDir
    this.ownerPid = ownerPid
  }
}

/** Lock paths this process already holds, so re-entry in one process is a no-op. */
const pgliteLocks = new Set<string>()

const processIsAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/**
 * Claims the exclusive lock beside one PGlite data directory. PGlite corrupts
 * a directory that two processes open at once, so a second live server is
 * refused with a clear message instead of being allowed to break the store.
 * @param dataDir - Directory about to be opened.
 * @returns Lock acquisition.
 */
const acquirePgliteLock = async (dataDir: string): Promise<void> => {
  const key = resolve(dataDir)
  const lockPath = `${key}.lock`
  if (pgliteLocks.has(key)) {
    return
  }
  const claim = async (): Promise<void> => {
    await mkdir(lockPath, { recursive: false })
    await writeFile(join(lockPath, "owner"), `${process.pid}\n`, "utf8")
    pgliteLocks.add(key)
  }
  try {
    await claim()
    return
  } catch {
    const owner = Number.parseInt(
      (await readFile(join(lockPath, "owner"), "utf8").catch(() => "")).trim(),
      10,
    )
    if (
      Number.isInteger(owner)
      && owner > 0
      && owner !== process.pid
      && processIsAlive(owner)
    ) {
      throw new PgliteLockError(key, owner)
    }
    await rm(lockPath, { force: true, recursive: true })
    await claim()
  }
}

/**
 * Releases the lock this process holds on one PGlite data directory.
 * @param dataDir - Directory previously claimed.
 * @returns Lock release.
 */
const releasePgliteLock = async (dataDir: string): Promise<void> => {
  const key = resolve(dataDir)
  if (!pgliteLocks.delete(key)) {
    return
  }
  await rm(`${key}.lock`, { force: true, recursive: true })
}

/**
 * Opens PGlite; if the data directory is damaged beyond opening (a concurrent
 * launch once shared it), the directory is moved aside untouched and a fresh
 * store starts in its place. Only starting the database is recovered this
 * way: the schema is migrated by the caller, because a migration that fails
 * on a healthy directory must fail the boot, not set the reader's data aside.
 * @param dataDir - Persistent directory, or undefined for memory storage.
 * @returns Client plus the path the damaged state was moved to, when recovery ran.
 */
const openPgliteState = async (
  dataDir: string | undefined,
): Promise<{
  readonly client: PGlite
  readonly recoveredFrom: string | undefined
}> => {
  const open = async (): Promise<PGlite> => {
    const client = dataDir === undefined
      ? new PGlite()
      : new PGlite(dataDir)
    await client.waitReady
    return client
  }
  if (dataDir === undefined) {
    return { client: await open(), recoveredFrom: undefined }
  }
  try {
    return { client: await open(), recoveredFrom: undefined }
  } catch {
    const recoveredFrom = `${dataDir.replaceAll(/[/\\]+$/g, "")}.corrupt-${
      new Date().toISOString().replaceAll(/[:.]/g, "-")
    }`
    await rename(dataDir, recoveredFrom).catch(() => undefined)
    return { client: await open(), recoveredFrom }
  }
}

/**
 * Builds the local PGlite reader-state repository.
 * @param dataDir - Persistent directory, or undefined for memory storage.
 * @returns Scoped repository construction effect.
 */
function makePgliteRepository(dataDir: string | undefined) {
  return Effect
    .gen(function*() {
      if (dataDir !== undefined) {
        yield* Effect.promise(() => mkdir(dataDir, { recursive: true }))
        yield* Effect.promise(() => acquirePgliteLock(dataDir))
        yield* Effect.addFinalizer(() =>
          Effect.promise(() => releasePgliteLock(dataDir))
        )
      }
      if (globalThis.Buffer === undefined) {
        globalThis.Buffer = Buffer
      }

      const opened = yield* Effect.promise(() => openPgliteState(dataDir))
      const client = opened.client
      if (opened.recoveredFrom !== undefined) {
        yield* Effect.logWarning(
          `PGlite state at ${dataDir} failed to open; moved to ${opened.recoveredFrom} and started a fresh store.`,
        )
      }
      yield* Effect.addFinalizer(() => Effect.promise(() => client.close()))
      yield* Effect.promise(() =>
        prepareSchema(pgliteMigrationExecutor(client))
      )
      return makeRepositoryService(makeStorage(drizzlePglite({ client }), {
        accounts: makeAccountsRepository({
          query: <Row extends Record<string, unknown>>(
            sql: string,
            params: ReadonlyArray<string | number | boolean | Date | null>,
          ) =>
            client.query<Row>(sql, [...params]).then((result) => result.rows),
        }),
        ping: async () => {
          await client.query("SELECT 1")
        },
      }))
    })
    .pipe(Effect.orDie)
}

export class ReaderStateRepository extends Context.Service<
  ReaderStateRepository,
  ReaderStateRepositoryShape
>()("ReaderStateRepository") {
  static readonly layer = Layer.effect(
    this,
    Effect.flatMap(liveDatabaseConfig, makeRepository),
  )
}

/**
 * Verifies live database connectivity for readiness probes.
 * @returns Effect completing once the configured database answers `SELECT 1`.
 */
export const pingReaderStateRepository = Effect.flatMap(
  ReaderStateRepository,
  (repository) => repository.ping,
)
