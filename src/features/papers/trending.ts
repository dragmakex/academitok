import type { FeedItem } from "@/api/paper-schema"
import { engagementWeights } from "@/features/papers/engagement"

/** Reactions that mean a reader picked a paper up, priced on the engagement ladder. */
const heatWeights: Readonly<Partial<Record<string, number>>> = {
  like: engagementWeights.like,
  bookmark: engagementWeights.bookmark,
  "open-site": engagementWeights.openSite,
}

type ReaderReaction = {
  readonly paperId: string
  readonly readerId: string
  readonly kind: string
  readonly active: boolean
}

/**
 * Sums what readers did with each paper. A reader counts once per kind, and
 * only their newest reaction of that kind speaks: an undone like is silent.
 * @param reactions - Reactions inside the trending window, newest first.
 * @returns Ladder-weighted reader interest by paper id; absent means none.
 */
function readerHeat(
  reactions: ReadonlyArray<ReaderReaction>,
): ReadonlyMap<string, number> {
  const heat = new Map<string, number>()
  const resolved = new Set<string>()

  for (const reaction of reactions) {
    const weight = heatWeights[reaction.kind]
    const key = `${reaction.paperId}\n${reaction.readerId}\n${reaction.kind}`
    if (weight === undefined || resolved.has(key)) {
      continue
    }
    resolved.add(key)
    if (reaction.active) {
      heat.set(reaction.paperId, (heat.get(reaction.paperId) ?? 0) + weight)
    }
  }

  return heat
}

/** The trending edition's two parts. */
export type TrendingEdition = {
  /** Papers being picked up, fastest first, scored by how fast. */
  readonly lead: ReadonlyArray<FeedItem>
  /** Everything else, in the reader's own order and with their own scores. */
  readonly rest: ReadonlyArray<FeedItem>
}

/**
 * Splits a ranked feed into the trending edition. Papers being picked up lead
 * it, fastest first: citations per year in print plus what readers liked,
 * saved and opened inside the window, both log-damped so one runaway count
 * cannot own the edition. Everything else keeps the feed's own order, so a
 * reader who swipes past the lead simply arrives in their regular feed.
 *
 * The two parts are scored on different scales and are never ranked against
 * each other: a page is filled from the lead first.
 * @param items - The reader's ranked feed.
 * @param rising - Ids of the most-cited recent works, which always lead.
 * @param reactions - Every reader's recent reactions, newest first.
 * @param currentYear - Year the edition is printed in.
 * @returns The lead and the rest.
 */
export function splitTrending(
  items: ReadonlyArray<FeedItem>,
  rising: ReadonlySet<string>,
  reactions: ReadonlyArray<ReaderReaction>,
  currentYear: number,
): TrendingEdition {
  const heat = readerHeat(reactions)
  const lead: Array<FeedItem> = []
  const rest: Array<FeedItem> = []
  for (const item of items) {
    if (!rising.has(item.paper.id) && !heat.has(item.paper.id)) {
      rest.push(item)
      continue
    }
    const yearsInPrint = Math.max(1, currentYear - item.paper.year + 1)
    lead.push({
      ...item,
      score: Math.log10(1 + item.paper.citations / yearsInPrint)
        + Math.log10(1 + (heat.get(item.paper.id) ?? 0)),
    })
  }
  lead.sort((left, right) =>
    right.score - left.score || (left.paper.id < right.paper.id ? -1 : 1)
  )

  return { lead, rest }
}
