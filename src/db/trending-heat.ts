import type { FeedQuery } from "@/api/paper-schema"
import { unseenBy } from "@/db/paper-pool"
import { papersTable, reactionsTable } from "@/db/schema"
import { defaultReaderId } from "@/lib/reader-id"
import { and, desc, eq, gte, inArray, lte, ne, not, or, sql } from "drizzle-orm"
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core"

/** One deck's reader interest, with a bounded supply of extra candidates. */
export type HeatWindow = {
  readonly since: Date
  readonly until: string
  readonly year: number
  readonly reader: string
  readonly filter: Omit<FeedQuery, "sort">
  readonly excluded: ReadonlyArray<string>
  readonly sourced: ReadonlyArray<string>
  readonly perTopic: number
  readonly weights: {
    readonly like: number
    readonly bookmark: number
    readonly openSite: number
  }
}

/** Summed standing reactions, without shipping reader identities. */
export type PaperHeat = {
  readonly paperId: string
  readonly heat: number
}

/**
 * Builds a bounded trending read over either database adapter.
 * @param db - The repository's database.
 * @returns A weighted per-paper aggregate and extra lead candidates.
 */
export function makeTrendingHeat<
  Result extends PgQueryResultHKT,
  Tables extends Record<string, unknown>,
>(db: PgDatabase<Result, Tables>) {
  return async (window: HeatWindow): Promise<ReadonlyArray<PaperHeat>> => {
    const latest = db
      .selectDistinctOn(
        [reactionsTable.paperId, reactionsTable.readerId, reactionsTable.kind],
        {
          paperId: reactionsTable.paperId,
          kind: reactionsTable.kind,
          active: reactionsTable.active,
        },
      )
      .from(reactionsTable)
      .where(and(
        gte(reactionsTable.createdAt, window.since),
        ne(reactionsTable.readerId, defaultReaderId),
        inArray(reactionsTable.kind, ["like", "bookmark", "open-site"]),
      ))
      .orderBy(
        reactionsTable.paperId,
        reactionsTable.readerId,
        reactionsTable.kind,
        desc(reactionsTable.createdAt),
        desc(reactionsTable.id),
      )
      .as("latest_heat")
    const summed = db
      .select({
        paperId: latest.paperId,
        heat: sql<number>`sum(case ${latest.kind}
          when 'like' then ${window.weights.like}::numeric
          when 'bookmark' then ${window.weights.bookmark}::numeric
          else ${window.weights.openSite}::numeric end)`
          .mapWith(Number)
          .as("heat"),
      })
      .from(latest)
      .where(eq(latest.active, true))
      .groupBy(latest.paperId)
      .as("summed_heat")
    // Match the lead's floating-point arithmetic. Integer division truncates,
    // while numeric logarithms spend most of the query on unused precision.
    const score = sql`log(1 + ${papersTable.citations}::double precision /
      greatest(1, ${window.year} - ${papersTable.year} + 1))
      + log(1 + ${summed.heat}::double precision)`
    const filter = window.filter
    const ranked = db
      .select({
        paperId: summed.paperId,
        heat: summed.heat,
        position: sql<number>`row_number() over (
          partition by ${papersTable.primaryTopic}
          order by ${score} desc, ${papersTable.id} asc
        )`
          .as("heat_position"),
      })
      .from(summed)
      .innerJoin(papersTable, eq(papersTable.id, summed.paperId))
      .where(and(
        lte(papersTable.publishedOn, window.until),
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
        filter.tags.length === 0 ? undefined : sql`exists (
          select 1 from jsonb_array_elements_text(${papersTable.tags}) tag
          where lower(tag) in (select jsonb_array_elements_text(${
          JSON.stringify(filter.tags.map((tag) => tag.toLowerCase()))
        }::jsonb))
        )`,
        window.excluded.length === 0
          ? undefined
          : sql`${papersTable.id} not in (
          select jsonb_array_elements_text(${
            JSON.stringify(window.excluded)
          }::jsonb)
        )`,
        unseenBy(window.reader),
      ))
      .as("ranked_heat")
    return db
      .select({ paperId: ranked.paperId, heat: ranked.heat })
      .from(ranked)
      .where(or(
        lte(ranked.position, window.perTopic),
        window.sourced.length === 0 ? undefined : sql`${ranked.paperId} in (
          select jsonb_array_elements_text(${
          JSON.stringify(window.sourced)
        }::jsonb)
        )`,
      ))
      .orderBy(ranked.paperId)
  }
}
