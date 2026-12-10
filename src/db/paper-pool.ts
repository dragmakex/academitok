/**
 * The paper pool: every paper the catalog has fetched, kept so a feed page is
 * a query rather than an upstream request. Nothing here expires. A reader who
 * has seen the top of a topic is served what lies below it, and the catalog
 * fetches deeper only when what lies below runs thin.
 */

import type { Paper, Topic, TopicFilter } from "@/api/paper-schema"
import { catalogStreamsTable, papersTable } from "@/db/schema"
import type { CatalogOrder } from "@/lib/openalex"
import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm"
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core"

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
  /** Paper ids the reader must not be offered: hidden, seen, already served. */
  readonly excluded: ReadonlyArray<string>
  /** Earliest publication day, for windows that only want recent work. */
  readonly since?: string | undefined
  /**
   * Latest publication day. A window only ever holds dated papers, so nothing
   * the source dates ahead of today, or does not date at all, is offered.
   */
  readonly until: string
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
 * Converts papers from the catalog into pool rows.
 * @param papers - Fetched papers.
 * @param fetchedAt - Shared fetch timestamp.
 * @returns Rows for the pool.
 */
export function paperRows(papers: ReadonlyArray<Paper>, fetchedAt: Date) {
  return papers.map((paper) => ({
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
  }))
}

/**
 * Rebuilds a paper from its pool row.
 * @param row - Stored pool row.
 * @returns Paper metadata.
 */
export function storedPaper(
  row: Omit<typeof papersTable.$inferSelect, "primaryTopic">,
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
 * Reads the papers one reader can still be offered: the best of each wanted
 * topic, ranked inside the topic. One lateral subquery per topic walks that
 * topic's index and stops at `perTopic`, so the cost follows the window and
 * not the size of the pool. The excluded ids and the keywords each travel as
 * one JSON parameter.
 * @param db - Either database adapter.
 * @param window - Topics, keywords, size per topic, ranking, exclusions and
 * day range.
 * @returns At most `perTopic` papers for each topic, in topic order.
 */
export async function candidatePapers<
  Result extends PgQueryResultHKT,
  Tables extends Record<string, unknown>,
>(
  db: PgDatabase<Result, Tables>,
  window: PoolWindow,
): Promise<ReadonlyArray<Paper>> {
  if (window.topics.length === 0) {
    return []
  }
  const best = db
    .select()
    .from(papersTable)
    .where(and(
      eq(papersTable.primaryTopic, sql`wanted.topic`),
      lte(papersTable.publishedOn, window.until),
      window.since === undefined
        ? undefined
        : gte(papersTable.publishedOn, window.since),
      window.excluded.length === 0
        ? undefined
        : sql`${papersTable.id} NOT IN (
          SELECT jsonb_array_elements_text(${
          JSON.stringify(window.excluded)
        }::jsonb)
        )`,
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
      ...(window.ranking === "latest" ? [desc(papersTable.publishedOn)] : []),
      desc(papersTable.citations),
      asc(papersTable.id),
    )
    .limit(window.perTopic)
    .as("best")
  const rows = await db
    .select({ best: best._.selectedFields })
    .from(
      sql`jsonb_array_elements_text(${
        JSON.stringify(window.topics)
      }::jsonb) AS wanted(topic)`,
    )
    .crossJoinLateral(best)
  return rows.map((row) => storedPaper(row.best))
}

/**
 * Reads how far the catalog has read every stream: at most one row per topic
 * and order, so a hundred rows at the outside.
 * @param db - Either database adapter.
 * @returns Every stream the catalog has fetched from.
 */
export async function loadCatalogStreams<
  Result extends PgQueryResultHKT,
  Tables extends Record<string, unknown>,
>(
  db: PgDatabase<Result, Tables>,
): Promise<ReadonlyArray<CatalogStream>> {
  const rows = await db.select().from(catalogStreamsTable)
  return rows.map(({ ordering, ...stream }) => ({ ...stream, order: ordering }))
}

/**
 * Records how far the catalog has read one stream.
 * @param db - Either database adapter.
 * @param stream - The stream and its new progress.
 * @returns Write completion.
 */
export async function saveCatalogStream<
  Result extends PgQueryResultHKT,
  Tables extends Record<string, unknown>,
>(
  db: PgDatabase<Result, Tables>,
  stream: CatalogStream,
): Promise<void> {
  const { order, ...progress } = stream
  await db
    .insert(catalogStreamsTable)
    .values({ ...progress, ordering: order })
    .onConflictDoUpdate({
      target: [catalogStreamsTable.topic, catalogStreamsTable.ordering],
      set: progress,
    })
}
