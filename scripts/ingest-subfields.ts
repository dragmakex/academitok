/**
 * Ingests representative major sub-fields across AcademiTok's 27 broad topics
 * from OpenAlex into the paper pool (PGlite locally or PostgreSQL when
 * `DATABASE_URL` is set).
 *
 * Usage:
 *   bun run ingest:catalog
 *   bun run ingest:catalog --topic "Computer Science" --topic Physics
 *   bun run ingest:catalog --subfield cybersecurity
 *   bun run ingest:catalog --per-subfield 50 [--force]
 *   bun run ingest:catalog --list
 */

import { type Paper, Topic } from "@/api/paper-schema"
import { ReaderStateRepository } from "@/db/reader-state-repository"
import {
  type CatalogOrder,
  collapseTitleDuplicates,
  fetchTopicSubfieldPage,
} from "@/lib/openalex"
import {
  findTopicSubfield,
  subfieldsForTopic,
  type TopicSubfield,
  topicSubfields,
} from "@/lib/topic-subfields"
import * as Effect from "effect/Effect"
import { argv } from "node:process"

type StreamSlice = {
  readonly order: CatalogOrder
  readonly startPage: number
  readonly endPage: number
}

/**
 * Picks a stream schedule proportional to the paper count wanted for one
 * sub-field. Standard targets (<= 100) read page 1 of `acclaimed` and spill
 * into `rising`, `newest`, and `most-cited` if needed; larger overrides spread
 * across all four orders.
 * @param target - Number of papers wanted for this sub-field.
 * @returns Ordered OpenAlex stream slices to walk.
 */
function streamPlanFor(target: number): ReadonlyArray<StreamSlice> {
  if (target <= 100) {
    return [
      { order: "acclaimed", startPage: 1, endPage: 1 },
      { order: "rising", startPage: 1, endPage: 1 },
      { order: "newest", startPage: 1, endPage: 1 },
      { order: "most-cited", startPage: 1, endPage: 1 },
    ]
  }
  const pagesNeeded = Math.ceil(target / 100)
  const acclaimedPages = Math.max(2, Math.ceil(pagesNeeded * 0.5))
  const risingPages = Math.max(1, Math.ceil(pagesNeeded * 0.25))
  const newestPages = Math.max(1, Math.ceil(pagesNeeded * 0.15))
  const classicPages = Math.max(1, Math.ceil(pagesNeeded * 0.15))
  return [
    { order: "acclaimed", startPage: 1, endPage: acclaimedPages },
    { order: "rising", startPage: 1, endPage: risingPages },
    { order: "newest", startPage: 1, endPage: newestPages },
    { order: "most-cited", startPage: 1, endPage: classicPages },
    {
      order: "acclaimed",
      startPage: acclaimedPages + 1,
      endPage: acclaimedPages + pagesNeeded,
    },
  ]
}

type CliOptions = {
  readonly subfields: ReadonlyArray<TopicSubfield>
  readonly perSubfield: number | undefined
  readonly force: boolean
  readonly list: boolean
}

const topicByLower = new Map<string, Topic>(
  Topic.literals.map((topic) => [topic.toLowerCase(), topic] as const),
)

/**
 * Parses CLI flags selecting topics, sub-fields, targets, force mode or listing.
 * @param args - Process arguments after the script path.
 * @returns Resolved CLI options.
 */
function parseArgs(args: ReadonlyArray<string>): CliOptions {
  const selectedIds = new Set<string>()
  let perSubfield: number | undefined
  let force = false
  let list = false

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (arg === "--force") {
      force = true
    } else if (arg === "--list") {
      list = true
    } else if (arg === "--per-subfield" || arg === "--target") {
      const parsed = Number(args[index + 1])
      if (!Number.isInteger(parsed) || parsed <= 0) {
        throw new Error(`Invalid ${arg} value: ${args[index + 1] ?? ""}`)
      }
      perSubfield = parsed
      index += 1
    } else if (arg === "--topic") {
      const raw = args[index + 1] ?? ""
      const topic = topicByLower.get(raw.trim().toLowerCase())
      if (topic === undefined) {
        throw new Error(`Unknown topic: ${raw}`)
      }
      for (const entry of subfieldsForTopic(topic)) {
        selectedIds.add(entry.id)
      }
      index += 1
    } else if (arg === "--subfield") {
      const raw = args[index + 1] ?? ""
      const found = findTopicSubfield(raw)
      if (found === undefined) {
        throw new Error(`Unknown subfield: ${raw}`)
      }
      selectedIds.add(found.id)
      index += 1
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }

  const subfields = selectedIds.size === 0
    ? topicSubfields
    : topicSubfields.filter((entry) => selectedIds.has(entry.id))
  return { subfields, perSubfield, force, list }
}

/**
 * Ingests one sub-field until the pool holds at least `target` papers carrying
 * its specific tag (or OpenAlex streams exhaust).
 * @param entry - Sub-field definition.
 * @param target - Paper target for this sub-field.
 * @param force - When true, fetches `target` fresh papers regardless of current count.
 * @param now - Epoch timestamp used for OpenAlex date windows.
 * @returns Saved paper count and final pool count for this sub-field.
 */
const ingestSubfield = (
  entry: TopicSubfield,
  target: number,
  force: boolean,
  now: number,
) =>
  Effect.gen(function*() {
    const repository = yield* ReaderStateRepository
    const existing = yield* repository.countTaggedPapers(entry.tag)
    if (!force && existing >= target) {
      return { skipped: true, added: 0, total: existing }
    }

    const seenIds = new Set<string>()
    const collected: Array<Paper> = []
    let savedCount = existing

    for (const { endPage, order, startPage } of streamPlanFor(target)) {
      for (let page = startPage; page <= endPage; page += 1) {
        const needed = force ? target - collected.length : target - savedCount
        if (needed <= 0) {
          break
        }
        const batch = yield* Effect.tryPromise({
          try: () => fetchTopicSubfieldPage(entry, order, page, now),
          catch: (cause) =>
            new Error(
              `OpenAlex fetch failed (${entry.id} ${order} p.${page}): ${
                cause instanceof Error ? cause.message : String(cause)
              }`,
            ),
        })
        const fresh = collapseTitleDuplicates([
          ...collected,
          ...batch.papers.filter((paper) => !seenIds.has(paper.id)),
        ])
          .slice(collected.length)

        const toSave = fresh.slice(0, needed)
        if (toSave.length > 0) {
          for (const paper of toSave) {
            seenIds.add(paper.id)
            collected.push(paper)
          }
          yield* repository.savePapers(toSave)
          savedCount = yield* repository.countTaggedPapers(entry.tag)
        }
        if (batch.exhausted) {
          break
        }
      }
      if ((force ? collected.length : savedCount) >= target) {
        break
      }
    }

    const total = yield* repository.countTaggedPapers(entry.tag)
    return { skipped: false, added: collected.length, total }
  })

const options = parseArgs(argv.slice(2))

if (options.list) {
  for (const topic of Topic.literals) {
    const entries = subfieldsForTopic(topic)
    console.log(
      `${topic}: ${
        entries.map((entry) => `${entry.id} (${entry.target})`).join(", ")
      }`,
    )
  }
} else {
  const now = Date.now()
  await Effect.runPromise(
    Effect
      .gen(function*() {
        let skipped = 0
        let totalAdded = 0
        let failures = 0
        for (const [index, entry] of options.subfields.entries()) {
          const target = options.perSubfield ?? entry.target
          const outcome = yield* ingestSubfield(
            entry,
            target,
            options.force,
            now,
          )
            .pipe(
              Effect.catch((error) =>
                Effect.sync(() => {
                  failures += 1
                  console.warn(`[catalog] ${entry.id}: ${error.message}`)
                  return null
                })
              ),
            )
          if (outcome === null) {
            continue
          }
          if (outcome.skipped) {
            skipped += 1
          } else {
            totalAdded += outcome.added
            console.log(
              `[catalog] (${
                index + 1
              }/${options.subfields.length}) ${entry.topic} / ${entry.tag}: +${outcome.added} (pool: ${outcome.total}/${target})`,
            )
          }
        }
        console.log(
          `[catalog] Done. ${options.subfields.length} sub-fields checked (${skipped} already filled, ${totalAdded} papers saved, ${failures} errors).`,
        )
      })
      .pipe(
        Effect.provide(ReaderStateRepository.layer),
        Effect.scoped,
      ),
  )
}
