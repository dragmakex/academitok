import type { Paper } from "@/api/paper-schema"
import { engagementWeights } from "@/features/papers/engagement"

/** Clippings printed on the trending page. */
const trendingLimit = 20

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
 * @returns Ladder-weighted reader interest by paper id.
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
 * Ranks papers by how fast they are being picked up: citations per year since
 * publication, plus what readers liked, saved and opened inside the window.
 * Both terms are log-damped so one runaway count cannot own the page, and ties
 * break by paper id so the page is identical across requests.
 * @param papers - Candidate papers; a repeated id keeps its first occurrence.
 * @param reactions - Every reader's recent reactions, newest first.
 * @param hidden - Papers the requesting reader dismissed.
 * @param currentYear - Year the page is printed in.
 * @returns The trending page, fastest first.
 */
export function rankTrending(
  papers: ReadonlyArray<Paper>,
  reactions: ReadonlyArray<ReaderReaction>,
  hidden: ReadonlySet<string>,
  currentYear: number,
): ReadonlyArray<Paper> {
  const heat = readerHeat(reactions)
  const scored = new Map<string, { paper: Paper; score: number }>()

  for (const paper of papers) {
    if (hidden.has(paper.id) || scored.has(paper.id)) {
      continue
    }
    const yearsInPrint = Math.max(1, currentYear - paper.year + 1)
    scored.set(paper.id, {
      paper,
      score: Math.log10(1 + paper.citations / yearsInPrint)
        + Math.log10(1 + (heat.get(paper.id) ?? 0)),
    })
  }

  return [...scored.values()]
    .sort((left, right) =>
      right.score - left.score || (left.paper.id < right.paper.id ? -1 : 1)
    )
    .slice(0, trendingLimit)
    .map(({ paper }) => paper)
}
