/**
 * Topic audit: how the 24 topics sit on what the feed actually fetches.
 *
 * For every topic it reads the first page of that topic's own stream, and one
 * page of the unfiltered stream, from OpenAlex, with OpenAlex's classification
 * of each work and its scores. The pool cannot answer this: it keeps only our
 * topics, not the subfields and scores they were derived from. It prints:
 *
 * - which subfields each topic's page came from;
 * - how sure OpenAlex is of each work's primary classification;
 * - how many works another topic contests: one of the work's classifications
 *   belongs to a different topic and scores at least `--contest` times the
 *   primary classification's score;
 * - how many works of the unfiltered stream no topic claims.
 *
 * Usage: `bun run scripts/audit-topics.ts [--order acclaimed] [--contest 0.5]
 * [--examples 3]`. Set `OPENALEX_API_KEY` or `OPENALEX_MAILTO` as the feed does.
 */

import { Topic, type TopicFilter } from "@/api/paper-schema"
import { type CatalogOrder, printableWorks, streamDays } from "@/lib/openalex"
import { topicFilter, topicsOf } from "@/lib/openalex-taxonomy"
import * as Schema from "effect/Schema"
import { parseArgs } from "node:util"

const sorts: Readonly<Record<CatalogOrder, string>> = {
  acclaimed: "cited_by_count:desc",
  rising: "cited_by_count:desc",
  newest: "publication_date:desc",
  "most-cited": "cited_by_count:desc",
}

const Place = Schema.NullOr(
  Schema.Struct({ id: Schema.String, display_name: Schema.String }),
)
const Classification = Schema.Struct({
  score: Schema.Number,
  subfield: Place,
  field: Place,
})
type Classification = typeof Classification.Type
const Work = Schema.Struct({
  display_name: Schema.NullOr(Schema.String),
  primary_topic: Schema.NullOr(Classification),
  topics: Schema.Array(Classification),
})
type Work = typeof Work.Type
const decodePage = Schema.decodeUnknownSync(
  Schema.Struct({ results: Schema.Array(Work) }),
)

const { values } = parseArgs({
  options: {
    order: { type: "string", default: "acclaimed" },
    contest: { type: "string", default: "0.5" },
    examples: { type: "string", default: "3" },
  },
})
const order = Object.keys(sorts).find((key): key is CatalogOrder =>
  key === values.order
)
if (order === undefined) {
  throw new Error(`--order must be one of ${Object.keys(sorts).join(", ")}`)
}
const contestShare = Number(values.contest)
const exampleCount = Number(values.examples)
const now = Date.now()

/**
 * Reads the first page of one stream, as the feed would ask for it.
 * @param topic - The topic, or "All" for the unfiltered stream.
 * @returns The page's works with their classifications.
 */
const firstPage = async (
  topic: TopicFilter,
): Promise<ReadonlyArray<Work>> => {
  const { since, until } = streamDays(order, now)
  const params = new URLSearchParams({
    sort: sorts[order],
    filter: [
      printableWorks,
      `to_publication_date:${until}`,
      ...(since === undefined ? [] : [`from_publication_date:${since}`]),
      ...(topic === "All" ? [] : [topicFilter(topic)]),
    ]
      .join(","),
    per_page: "100",
    select: "display_name,primary_topic,topics",
  })
  for (
    const [name, value] of [
      ["mailto", process.env.OPENALEX_MAILTO],
      ["api_key", process.env.OPENALEX_API_KEY],
    ] as const
  ) {
    if (value !== undefined && value.length > 0) {
      params.set(name, value)
    }
  }
  const response = await fetch(`https://api.openalex.org/works?${params}`)
  if (!response.ok) {
    throw new Error(`OpenAlex ${response.status} for ${topic}`)
  }
  return decodePage(await response.json()).results
}

const homeOf = (classification: Classification): Topic | undefined =>
  topicsOf(classification, [])[0]

/**
 * Finds the strongest classification of a work that another topic owns.
 * @param work - The work.
 * @param home - The topic its primary classification belongs to.
 * @returns That topic and its share of the primary score, or nothing.
 */
const rivalOf = (work: Work, home: Topic) => {
  const primary = work.primary_topic?.score ?? 0
  let best: { readonly topic: Topic; readonly share: number } | undefined
  for (const classification of work.topics) {
    const topic = homeOf(classification)
    const share = primary === 0 ? 0 : classification.score / primary
    if (
      topic !== undefined
      && topic !== home
      && (best === undefined || share > best.share)
    ) {
      best = { topic, share }
    }
  }
  return best
}

const percent = (part: number, whole: number) =>
  whole === 0 ? "–" : `${Math.round((part / whole) * 100)}%`

const median = (numbers: ReadonlyArray<number>) => {
  const sorted = [...numbers].sort((left, right) => left - right)
  return sorted.length === 0
    ? Number.NaN
    : sorted[Math.floor(sorted.length / 2)] ?? Number.NaN
}

const rows: Array<string> = []
const examples: Array<string> = []
for (const topic of Topic.literals) {
  const works = await firstPage(topic)
  const subfields = new Map<string, number>()
  const scores: Array<number> = []
  const rivals = new Map<Topic, number>()
  let contested = 0
  let strays = 0
  for (const work of works) {
    const primary = work.primary_topic
    if (primary === null) {
      continue
    }
    const name = primary.subfield?.display_name ?? "none"
    subfields.set(name, (subfields.get(name) ?? 0) + 1)
    scores.push(primary.score)
    if (homeOf(primary) !== topic) {
      strays += 1
    }
    const rival = rivalOf(work, topic)
    if (rival !== undefined && rival.share >= contestShare) {
      contested += 1
      rivals.set(rival.topic, (rivals.get(rival.topic) ?? 0) + 1)
      if (contested <= exampleCount) {
        examples.push(
          `| ${topic} | ${rival.topic} (${rival.share.toFixed(2)}) | ${
            (work.display_name ?? "untitled").slice(0, 90)
          } |`,
        )
      }
    }
  }
  const top = [...subfields]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 3)
    .map(([name, count]) => `${name} ${count}`)
    .join("; ")
  const mainRivals = [...rivals]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 2)
    .map(([rival, count]) => `${rival} ${count}`)
    .join("; ")
  rows.push(
    `| ${topic} | ${works.length} | ${top} | ${median(scores).toFixed(2)} | ${
      percent(scores.filter((score) => score < 0.9).length, scores.length)
    } | ${percent(contested, works.length)} | ${
      mainRivals || "–"
    } | ${strays} |`,
  )
}

const unfiltered = await firstPage("All")
const byTopic = new Map<string, number>()
for (const work of unfiltered) {
  const home = work.primary_topic === null
    ? undefined
    : homeOf(work.primary_topic)
  const key = home ?? "(no topic)"
  byTopic.set(key, (byTopic.get(key) ?? 0) + 1)
}

console.log(
  `# Topic audit: \`${order}\` stream, ${
    new Date(now)
      .toISOString()
      .slice(0, 10)
  }\n`,
)
console.log(
  `Contested: another topic's classification scores at least ${contestShare}× the primary's.\n`,
)
console.log(
  "| Topic | Works | Main subfields | Median primary score | Primary < 0.9 | Contested | By | Filed elsewhere |",
)
console.log("| --- | --- | --- | --- | --- | --- | --- | --- |")
for (const row of rows) {
  console.log(row)
}
console.log("\n## Contested examples\n")
console.log("| Filed under | Rival (score share) | Title |")
console.log("| --- | --- | --- |")
for (const line of examples) {
  console.log(line)
}
console.log(`\n## Unfiltered stream: ${unfiltered.length} works\n`)
console.log("| Topic | Works |")
console.log("| --- | --- |")
for (
  const [topic, count] of [...byTopic].sort((left, right) => right[1] - left[1])
) {
  console.log(`| ${topic} | ${count} |`)
}
