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

/**
 * Reorders a ranked feed into the trending edition. Papers being picked up
 * lead it, fastest first: citations per year in print plus what readers liked,
 * saved and opened inside the window, both log-damped so one runaway count
 * cannot own the edition. Everything else follows in the feed's own order, so
 * a reader who swipes past the lead simply arrives in their regular feed.
 *
 * The page builder ranks by `score`, so each lead item's score is lifted above
 * the highest score in the rest of the feed.
 * @param items - The reader's ranked feed.
 * @param cited - Ids of the most-cited recent works, which always lead.
 * @param reactions - Every reader's recent reactions, newest first.
 * @param currentYear - Year the edition is printed in.
 * @returns The same items, trending lead first.
 */
export function leadWithTrending(
  items: ReadonlyArray<FeedItem>,
  cited: ReadonlySet<string>,
  reactions: ReadonlyArray<ReaderReaction>,
  currentYear: number,
): ReadonlyArray<FeedItem> {
  const heat = readerHeat(reactions)
  const lead: Array<FeedItem> = []
  const rest: Array<FeedItem> = []
  for (const item of items) {
    const trending = cited.has(item.paper.id) || heat.has(item.paper.id)
    ;(trending ? lead : rest).push(item)
  }

  const ceiling = rest.reduce((top, item) => Math.max(top, item.score), 0) + 1
  const ranked = lead.map((item) => {
    const yearsInPrint = Math.max(1, currentYear - item.paper.year + 1)
    return {
      ...item,
      score: ceiling
        + Math.log10(1 + item.paper.citations / yearsInPrint)
        + Math.log10(1 + (heat.get(item.paper.id) ?? 0)),
    }
  })
  ranked.sort((left, right) =>
    right.score - left.score || (left.paper.id < right.paper.id ? -1 : 1)
  )

  return [...ranked, ...rest]
}
