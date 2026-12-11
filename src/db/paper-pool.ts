/**
 * The paper pool: every paper the catalog has fetched, kept so a feed page is
 * a query rather than an upstream request. Nothing here expires. A reader who
 * has seen the top of a topic is served what lies below it, and the catalog
 * fetches deeper only when what lies below runs thin.
 */

import {
  type Paper,
  type Topic,
  type TopicFilter,
  topicNameKeys,
} from "@/api/paper-schema"
import { catalogStreamsTable, papersTable } from "@/db/schema"
import type { DeckFilter, ReaderTaste } from "@/features/papers/recommendation"
import type { CatalogOrder } from "@/lib/openalex"
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gte,
  inArray,
  lte,
  not,
  or,
  sql,
} from "drizzle-orm"
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core"

// Search vectors belong to the index, never the hydrated paper payload.
const { searchVector: _searchVector, ...paperColumns } = getTableColumns(
  papersTable,
)

/** Which end of a topic a window starts from: most cited, or newest. */
export type PoolRanking = "citations" | "latest"

export type PoolWindow = {
  /**
   * Primary topics to read, each ranked on its own; the empty string reads
   * the works no topic claims.
   */
  readonly topics: ReadonlyArray<Topic | "">
  /**
   * Source keywords, compared without case; a paper must carry one of them.
   * None reads every paper. Filtered in the query, so a window of `perTopic`
   * is that many tagged papers.
   */
  readonly tags: ReadonlyArray<string>
  /** Papers taken from each topic. */
  readonly perTopic: number
  readonly ranking: PoolRanking
  /**
   * Paper ids left out by name: what this session has already served and what
   * the reader has marked.
   */
  readonly excluded: ReadonlyArray<string>
  /**
   * The reader the window is for. Papers they were shown are left out, for as
   * long as that showing is on record. Absent, the pool is read as it stands.
   */
  readonly reader?: string | undefined
  /** Earliest publication day, for windows that only want recent work. */
  readonly since?: string | undefined
  /**
   * Latest publication day. A window only ever holds dated papers, so nothing
   * the source dates ahead of today, or does not date at all, is offered.
   */
  readonly until: string
}

/** Extra personalised candidates, read independently of popularity windows. */
export type PoolRelated = {
  readonly taste: ReaderTaste
  readonly filter: DeckFilter
  readonly excluded: ReadonlyArray<string>
  readonly reader?: string | undefined
  readonly until: string
  /** Total candidates, capped at 200. */
  readonly limit: number
}

/** How far the catalog has read one stream of a topic. */
export type CatalogStream = {
  /** The topic the stream belongs to, or `All` for every field. */
  readonly topic: TopicFilter
  /** The order the stream walks the topic's works in. */
  readonly order: CatalogOrder
  /** Upstream pages stored so far; the next page to fetch is `pages + 1`. */
  readonly pages: number
  /** True once the source returned its last page. */
  readonly exhausted: boolean
  /** When the first page was last fetched, for the daily head refresh. */
  readonly headFetchedAt: Date
}

/**
 * Papers the pool keeps in memory. A feed page ranks several hundred papers
 * to print ten, and the next page ranks nearly the same ones, so they are read
 * from the database once and not once per page.
 */
const remembered = 4_096

/** Which stored version of a paper a query saw. */
type Stamp = { readonly id: string; readonly fetchedAt: Date }

/**
 * Matches papers by id. The ids travel as one JSON parameter: a list spelled
 * out per id costs a parameter each, and a long one repeated per topic runs
 * into Postgres's 65,535-parameter limit.
 * @param ids - Paper ids.
 * @returns A condition on `papers.id`.
 */
const among = (ids: ReadonlyArray<string>) =>
  sql`${papersTable.id} IN (
    SELECT jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)
  )`

/**
 * Leaves out the papers one reader has been shown: those with an impression
 * of theirs on record. It is one index probe per paper read, so a showing
 * never travels to the application and back. What the reader has marked is
 * not looked up here: the caller holds that list and names it in `excluded`.
 * A second probe, through the reader's reactions, was measured: it multiplied
 * the time to plan every read by five.
 * @param readerId - The reader.
 * @returns A condition on `papers.id`.
 */
export const unseenBy = (readerId: string) =>
  sql`NOT EXISTS (
    SELECT 1 FROM impressions shown
    WHERE shown.reader_id = ${readerId} AND shown.paper_id = ${papersTable.id}
  )`

/**
 * Rebuilds a paper from its pool row.
 * @param row - Stored pool row.
 * @returns Paper metadata.
 */
function storedPaper(
  row: Omit<typeof papersTable.$inferSelect, "searchVector">,
): Paper {
  return {
    id: row.id,
    title: row.title,
    authors: row.authors,
    abstract: row.abstract,
    summary: row.summary,
    year: row.year,
    publishedOn: row.publishedOn ?? undefined,
    venue: row.venue,
    establishedJournal: row.establishedJournal,
    topics: row.topics,
    tags: row.tags,
    access: row.isOpenAccess ? "open" : "institution",
    allowedInstitutions: row.allowedInstitutions ?? undefined,
    citations: row.citations,
    readMinutes: row.readMinutes,
    site: row.site,
    source: row.source,
    externalUrl: row.externalUrl ?? undefined,
  }
}

/**
 * Opens the pool on one database.
 *
 * Queries answer with ids and the instant each row was stored; the papers
 * themselves come from memory unless that instant has moved, which is the only
 * way a stored paper changes (`save` rewrites the row). A paper is therefore
 * always the stored one, a second server writing to the same database
 * included, and every request is handed the same `Paper` object, which lets
 * the ranker keep what it has read of an abstract (recommendation.ts).
 * @param db - Either database adapter.
 * @returns The pool's reads and writes.
 */
export function makePaperPool<
  Result extends PgQueryResultHKT,
  Tables extends Record<string, unknown>,
>(db: PgDatabase<Result, Tables>) {
  const held = new Map<
    string,
    { readonly fetchedAt: number; readonly paper: Paper }
  >()

  /**
   * Resolves what a query found into papers, reading only the rows memory
   * does not hold as they are stored now.
   * @param stamps - Ids and storage instants, in the order wanted.
   * @returns The papers, in that order.
   */
  const papersOf = async (
    stamps: ReadonlyArray<Stamp>,
  ): Promise<ReadonlyArray<Paper>> => {
    const stale = stamps
      .filter(({ fetchedAt, id }) =>
        held.get(id)?.fetchedAt !== fetchedAt.getTime()
      )
      .map(({ id }) => id)
    const rows = stale.length === 0
      ? []
      : await db
        .select(paperColumns)
        .from(papersTable)
        .where(among(stale))
    for (const row of rows) {
      // A concurrent read of the same row may have landed first; keep its
      // paper, so one stored row is one object.
      const fetchedAt = row.fetchedAt.getTime()
      if (held.get(row.id)?.fetchedAt !== fetchedAt) {
        held.set(row.id, { fetchedAt, paper: storedPaper(row) })
      }
    }

    const papers: Array<Paper> = []
    for (const { id } of stamps) {
      const entry = held.get(id)
      if (entry !== undefined) {
        papers.push(entry.paper)
        // A map lists its keys oldest first: move what was just read to the
        // end, so the papers no page asks for are the ones forgotten.
        held.delete(id)
        held.set(id, entry)
      }
    }
    for (const id of held.keys()) {
      if (held.size <= remembered) {
        break
      }
      held.delete(id)
    }
    return papers
  }

  return {
    /**
     * Stores fetched papers, replacing the rows of papers fetched before.
     * @param papers - Papers from the catalog.
     * @returns Write completion.
     */
    save: async (papers: ReadonlyArray<Paper>): Promise<void> => {
      if (papers.length === 0) {
        return
      }
      const fetchedAt = new Date()
      await db.transaction(async (tx) => {
        await tx
          .delete(papersTable)
          .where(inArray(papersTable.id, papers.map((paper) => paper.id)))
        await tx.insert(papersTable).values(papers.map((paper) => ({
          id: paper.id,
          title: paper.title,
          abstract: paper.abstract,
          summary: paper.summary,
          year: paper.year,
          publishedOn: paper.publishedOn ?? null,
          venue: paper.venue,
          establishedJournal: paper.establishedJournal,
          authors: paper.authors,
          topics: paper.topics,
          tags: paper.tags,
          citations: paper.citations,
          readMinutes: paper.readMinutes,
          site: paper.site,
          source: paper.source,
          externalUrl: paper.externalUrl ?? null,
          isOpenAccess: paper.access === "open",
          allowedInstitutions: paper.allowedInstitutions ?? null,
          fetchedAt,
        })))
      })
      // Two saves inside one millisecond carry the same instant, so this
      // process does not wait for the instant to tell it what it just wrote.
      for (const paper of papers) {
        held.delete(paper.id)
      }
    },

    /**
     * Reads papers by id.
     * @param ids - Paper ids.
     * @returns The papers the pool holds, in no particular order.
     */
    byIds: async (
      ids: ReadonlyArray<string>,
    ): Promise<ReadonlyArray<Paper>> =>
      ids.length === 0 ? [] : papersOf(
        await db
          .select({ id: papersTable.id, fetchedAt: papersTable.fetchedAt })
          .from(papersTable)
          .where(among(ids)),
      ),

    /**
     * Reads the papers one reader can still be offered: the best of each
     * wanted topic, ranked inside the topic. One lateral subquery per topic
     * walks that topic's index and stops at `perTopic`, so the cost follows
     * the window and not the size of the pool.
     * @param window - Topics, keywords, size per topic, ranking, exclusions
     * and day range.
     * @returns At most `perTopic` papers for each topic, in topic order.
     */
    candidates: async (window: PoolWindow): Promise<ReadonlyArray<Paper>> => {
      if (window.topics.length === 0) {
        return []
      }
      const best = db
        .select({ id: papersTable.id, fetchedAt: papersTable.fetchedAt })
        .from(papersTable)
        .where(and(
          eq(papersTable.primaryTopic, sql`wanted.topic`),
          lte(papersTable.publishedOn, window.until),
          window.since === undefined
            ? undefined
            : gte(papersTable.publishedOn, window.since),
          window.excluded.length === 0
            ? undefined
            : not(among(window.excluded)),
          window.reader === undefined
            ? undefined
            : unseenBy(window.reader),
          window.tags.length === 0
            ? undefined
            : sql`EXISTS (
              SELECT 1 FROM jsonb_array_elements_text(${papersTable.tags}) AS kept(tag)
              WHERE lower(kept.tag) IN (
                SELECT jsonb_array_elements_text(${
              JSON.stringify(window.tags.map((tag) => tag.toLowerCase()))
            }::jsonb)
              )
            )`,
        ))
        .orderBy(
          ...(window.ranking === "latest"
            ? [desc(papersTable.publishedOn)]
            : []),
          desc(papersTable.citations),
          asc(papersTable.id),
        )
        .limit(window.perTopic)
        .as("best")
      return papersOf(
        await db
          .select({ id: best.id, fetchedAt: best.fetchedAt })
          .from(
            sql`jsonb_array_elements_text(${
              JSON.stringify(window.topics)
            }::jsonb) AS wanted(topic)`,
          )
          .crossJoinLateral(best),
      )
    },

    /**
     * Retrieves content pairs or engaged authors beyond popularity windows.
     * @param request - Taste, deck membership, exclusions and total bound.
     * @returns Only matching eligible papers; no taste performs no query.
     */
    related: async (request: PoolRelated): Promise<ReadonlyArray<Paper>> => {
      const tokens = [...new Set(request.taste.terms)].slice(0, 8)
      const authors = request.taste.authors.slice(0, 8)
      const pairs = []
      for (let left = 0; left < tokens.length; left += 1) {
        for (let right = left + 1; right < tokens.length; right += 1) {
          // plainto_tsquery treats punctuation as text, never query syntax.
          pairs.push(sql`(${papersTable.searchVector} @@ (
            plainto_tsquery('simple', ${tokens[left]}) &&
            plainto_tsquery('simple', ${tokens[right]})
          ))`)
        }
      }
      const match = or(
        ...pairs,
        authors.length === 0 ? undefined : sql`${papersTable.authors} ?| ARRAY(
          SELECT jsonb_array_elements_text(${JSON.stringify(authors)}::jsonb)
        )`,
      )
      if (match === undefined || request.limit <= 0) {
        return []
      }
      const { filter } = request
      return papersOf(
        await db
          .select({ id: papersTable.id, fetchedAt: papersTable.fetchedAt })
          .from(papersTable)
          .where(and(
            match,
            lte(papersTable.publishedOn, request.until),
            filter.topics.length === 0
              ? undefined
              : inArray(papersTable.primaryTopic, filter.topics),
            filter.excludedTopics.length === 0
              ? undefined
              : not(inArray(papersTable.primaryTopic, filter.excludedTopics)),
            filter.fromYear === null
              ? undefined
              : gte(papersTable.year, filter.fromYear),
            filter.toYear === null
              ? undefined
              : lte(papersTable.year, filter.toYear),
            request.excluded.length === 0
              ? undefined
              : not(among(request.excluded)),
            request.reader === undefined ? undefined : unseenBy(request.reader),
            filter.tags.length === 0 ? undefined : sql`EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(${papersTable.tags}) AS kept(tag)
            WHERE lower(kept.tag) IN (
              SELECT jsonb_array_elements_text(${
              JSON.stringify(filter.tags.map((tag) => tag.toLowerCase()))
            }::jsonb)
            )
          )`,
          ))
          .orderBy(desc(papersTable.citations), asc(papersTable.id))
          .limit(Math.min(200, request.limit)),
      )
    },

    /**
     * Reads the most frequent specific tags carried by pooled papers filed
     * under the requested primary topics. Broad topic names are always excluded
     * so topic and tag filters never overlap.
     * @param topics - Primary topics to divide into specific tags.
     * @param limit - Maximum number of tags to return.
     * @returns Specific tags ordered by frequency, then alphabetically.
     */
    topicTags: async (
      topics: ReadonlyArray<Topic>,
      limit = 16,
    ): Promise<ReadonlyArray<string>> => {
      if (topics.length === 0 || limit <= 0) {
        return []
      }
      const rows = await db
        .select({ tag: sql<string>`min(btrim(kept.tag))` })
        .from(papersTable)
        .innerJoin(
          sql`LATERAL jsonb_array_elements_text(${papersTable.tags}) AS kept(tag)`,
          sql`true`,
        )
        .where(and(
          inArray(papersTable.primaryTopic, topics),
          sql`btrim(kept.tag) <> ''`,
          sql`lower(btrim(kept.tag)) NOT IN (
            SELECT jsonb_array_elements_text(${
            JSON.stringify(topicNameKeys)
          }::jsonb)
          )`,
        ))
        .groupBy(sql`lower(btrim(kept.tag))`)
        .orderBy(desc(sql`count(*)`), asc(sql`lower(btrim(kept.tag))`))
        .limit(limit)
      return rows.map((row) => row.tag)
    },

    /**
     * Counts pooled papers carrying the given tag (case-insensitive).
     * @param tag - Specific tag label to count.
     * @returns Number of matching papers currently stored in the pool.
     */
    countTagged: async (tag: string): Promise<number> => {
      const normalized = tag.trim().toLowerCase()
      if (normalized.length === 0) {
        return 0
      }
      const [row] = await db
        .select({ total: sql<number>`count(*)::int` })
        .from(papersTable)
        .where(
          sql`EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(${papersTable.tags}) AS kept(tag)
            WHERE lower(btrim(kept.tag)) = ${normalized}
          )`,
        )
      return row?.total ?? 0
    },

    /**
     * Reads how far the catalog has read every stream: at most one row per
     * topic and order, so a hundred rows at the outside.
     * @returns Every stream the catalog has fetched from.
     */
    streams: async (): Promise<ReadonlyArray<CatalogStream>> => {
      const rows = await db.select().from(catalogStreamsTable)
      return rows.map(({ ordering, ...stream }) => ({
        ...stream,
        order: ordering,
      }))
    },

    /**
     * Records how far the catalog has read one stream.
     * @param stream - The stream and its new progress.
     * @returns Write completion.
     */
    saveStream: async (stream: CatalogStream): Promise<void> => {
      const { order, ...progress } = stream
      await db
        .insert(catalogStreamsTable)
        .values({ ...progress, ordering: order })
        .onConflictDoUpdate({
          target: [catalogStreamsTable.topic, catalogStreamsTable.ordering],
          set: progress,
        })
    },
  }
}
