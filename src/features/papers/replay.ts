import type {
  Paper,
  PaperReaction,
  ReaderProfile,
  ReaderState,
} from "@/api/paper-schema"
import { readThroughSignal } from "@/features/papers/engagement"
import {
  buildFeedItems,
  buildFeedPage,
  everyPaper,
} from "@/features/papers/recommendation"

/** Profile edits must be timestamped too: a final profile is not a training prefix. */
export type ReplayEvent =
  | { readonly type: "reaction"; readonly reaction: PaperReaction }
  | {
    readonly type: "profile"
    readonly timestamp: number
    readonly profile: ReaderProfile | null
  }

export type ReplayMetrics = {
  readonly hitRateAt10: number
  readonly mrrAt10: number
  readonly ndcgAt10: number
}

export type ReplaySample = {
  readonly paperId: string
  readonly timestamp: number
  /** Null means the held-out paper was not in the first ten. */
  readonly rank: number | null
  readonly baselineRank: number | null
}

export type ReplayResult = {
  readonly counts: {
    readonly events: number
    /** Distinct positive paper/timestamp pairs after resolving simultaneous toggles. */
    readonly positiveTargets: number
    readonly eligible: number
    readonly evaluated: number
    readonly skipped: number
    readonly repeatedPositive: number
    readonly unknownTarget: number
    readonly unavailableTarget: number
    readonly samplingLimit: number
  }
  readonly ranker: ReplayMetrics
  readonly citationPopularity: ReplayMetrics
  readonly samples: ReadonlyArray<ReplaySample>
  readonly limitations: ReadonlyArray<string>
}

const timestampOf = (event: ReplayEvent): number =>
  event.type === "reaction" ? event.reaction.timestamp : event.timestamp

const isToggle = (reaction: PaperReaction): boolean =>
  reaction.kind === "like"
  || reaction.kind === "bookmark"
  || reaction.kind === "hide"
  || reaction.kind === "onboard-keep"
  || reaction.kind === "onboard-reject"

// Explicit inactive toggles win ambiguous ties; input order must not create labels.
const reactionOrder = (left: PaperReaction, right: PaperReaction): number =>
  left.timestamp - right.timestamp
  || left.paperId.localeCompare(right.paperId)
  || left.kind.localeCompare(right.kind)
  || Number(right.active) - Number(left.active)
  || (left.dwellMs ?? 0) - (right.dwellMs ?? 0)

const rankOf = (ids: ReadonlyArray<string>, paperId: string): number | null => {
  const index = ids.indexOf(paperId)
  return index < 0 ? null : index + 1
}

const metricsOf = (
  samples: ReadonlyArray<ReplaySample>,
  baseline: boolean,
): ReplayMetrics => {
  let hits = 0
  let reciprocal = 0
  let discounted = 0
  for (const sample of samples) {
    const rank = baseline ? sample.baselineRank : sample.rank
    if (rank !== null) {
      hits++
      reciprocal += 1 / rank
      discounted += 1 / Math.log2(rank + 1)
    }
  }
  const count = samples.length
  return {
    hitRateAt10: count === 0 ? 0 : hits / count,
    mrrAt10: count === 0 ? 0 : reciprocal / count,
    ndcgAt10: count === 0 ? 0 : discounted / count,
  }
}

/**
 * Predicts each paper's first logged positive engagement from strictly earlier events.
 * Simultaneous events are evaluated together before any of them enter the prefix.
 * Earlier views/opens of the target are legitimate prefix evidence, not held-out labels.
 * Paper metadata is a fixed known corpus, not a historical catalog reconstruction.
 *
 * @param papers - Known candidate content, with unique paper IDs.
 * @param events - One reader's timestamped events, in any order; at most one profile per timestamp.
 * @param maxEvaluations - Evaluate the first N eligible targets (0 to 1000), default 100.
 * @returns Paired single-relevant-item metrics and auditable counts; empty metrics are zero.
 */
export function evaluateReplay(
  papers: ReadonlyArray<Paper>,
  events: ReadonlyArray<ReplayEvent>,
  maxEvaluations = 100,
): ReplayResult {
  if (
    !Number.isInteger(maxEvaluations)
    || maxEvaluations < 0
    || maxEvaluations > 1_000
  ) {
    throw new RangeError(
      "Replay maxEvaluations must be an integer from 0 to 1000",
    )
  }
  if (events.some((event) => !Number.isFinite(timestampOf(event)))) {
    throw new RangeError("Replay timestamps must be finite")
  }
  const known = new Map(papers.map((paper) => [paper.id, paper]))
  if (known.size !== papers.length) {
    throw new RangeError("Replay papers must have unique IDs")
  }
  const ordered = [...events].sort((left, right) =>
    timestampOf(left) - timestampOf(right)
  )
  const popularity = [...papers].sort((left, right) =>
    right.citations - left.citations || left.id.localeCompare(right.id)
  )
  const positivePapers = new Set<string>()
  const toggles = new Map<string, PaperReaction>()
  const hidden = new Set<string>()
  const observations: Array<PaperReaction> = []
  const samples: Array<ReplaySample> = []
  const counts = {
    events: events.length,
    positiveTargets: 0,
    eligible: 0,
    evaluated: 0,
    skipped: 0,
    repeatedPositive: 0,
    unknownTarget: 0,
    unavailableTarget: 0,
    samplingLimit: 0,
  }
  let profile: ReaderProfile | null = null
  for (let start = 0; start < ordered.length;) {
    const first = ordered[start]
    if (first === undefined) {
      break
    }
    const timestamp = timestampOf(first)
    let end = start + 1
    let nextEvent = ordered[end]
    while (nextEvent !== undefined && timestampOf(nextEvent) === timestamp) {
      end++
      nextEvent = ordered[end]
    }
    const reactions: Array<PaperReaction> = []
    let profileEvent: Extract<ReplayEvent, { type: "profile" }> | undefined
    for (let index = start; index < end; index++) {
      const event = ordered[index]
      if (event?.type === "profile") {
        if (profileEvent !== undefined) {
          throw new RangeError(
            "Replay permits at most one profile event per timestamp",
          )
        }
        profileEvent = event
      } else if (event?.type === "reaction") {
        reactions.push(event.reaction)
      }
    }
    reactions.sort(reactionOrder)
    const batchToggles = new Map<string, PaperReaction>()
    for (const reaction of reactions) {
      if (isToggle(reaction)) {
        batchToggles.set(`${reaction.kind}:${reaction.paperId}`, reaction)
      }
    }
    const targets = new Set<string>()
    for (const reaction of reactions) {
      const resolved = isToggle(reaction)
        ? batchToggles.get(`${reaction.kind}:${reaction.paperId}`)
        : reaction
      if (
        resolved?.active
        && (resolved.kind === "like" || resolved
              .kind === "bookmark" || (resolved
                .kind === "read-through"
            && readThroughSignal(resolved.dwellMs ?? 0) > 0))
      ) {
        targets.add(reaction.paperId)
      }
    }
    const eligible: Array<string> = []
    for (const paperId of [...targets].sort()) {
      counts.positiveTargets++
      if (positivePapers.has(paperId)) {
        counts.repeatedPositive++
      } else if (!known.has(paperId)) {
        counts.unknownTarget++
      } else if (hidden.has(paperId)) {
        counts.unavailableTarget++
      } else {
        counts.eligible++
        if (samples.length + eligible.length < maxEvaluations) {
          eligible.push(paperId)
        } else {
          counts.samplingLimit++
        }
      }
    }
    if (eligible.length > 0) {
      // Snapshot only sampled batches; projection updates never replay earlier events.
      const state: ReaderState = {
        profile,
        reactions: [...observations].reverse(),
      }
      const candidates = papers.filter((paper) =>
        !positivePapers.has(paper.id) && !hidden.has(paper.id)
      )
      const ranked = buildFeedPage(
        buildFeedItems(
          state,
          candidates,
          everyPaper,
          "recommended",
          papers,
          timestamp,
        ),
      )
        .map((item) => item.paper.id)
      const baseline: Array<string> = []
      for (const paper of popularity) {
        if (!positivePapers.has(paper.id) && !hidden.has(paper.id)) {
          baseline.push(paper.id)
          if (baseline.length === 10) {
            break
          }
        }
      }
      for (const paperId of eligible) {
        samples.push({
          paperId,
          timestamp,
          rank: rankOf(ranked, paperId),
          baselineRank: rankOf(baseline, paperId),
        })
      }
    }
    for (const paperId of targets) {
      positivePapers.add(paperId)
    }
    // Unknown-paper events cannot train a known-paper ranking.
    for (const reaction of reactions) {
      if (!known.has(reaction.paperId)) {
        continue
      }
      if (isToggle(reaction) || reaction.active) {
        observations.push(reaction)
      }
      if (reaction.kind === "hide" || reaction.kind === "onboard-reject") {
        toggles.set(`${reaction.kind}:${reaction.paperId}`, reaction)
        if (
          toggles.get(`hide:${reaction.paperId}`)?.active
          || toggles.get(`onboard-reject:${reaction.paperId}`)?.active
        ) {
          hidden.add(reaction.paperId)
        } else {
          hidden.delete(reaction.paperId)
        }
      }
    }
    if (profileEvent !== undefined) {
      profile = profileEvent.profile
    }
    start = end
  }
  counts.evaluated = samples.length
  counts.skipped = counts.positiveTargets - counts.evaluated
  return {
    counts,
    ranker: metricsOf(samples, false),
    citationPopularity: metricsOf(samples, true),
    samples,
    limitations: [
      "Logged feedback is exposure/selection biased; these metrics make no counterfactual or causal quality claim.",
      "Fixed known metadata (including citations) is not an as-of historical catalog; earlier target views/opens remain prefix evidence.",
      "First positive per paper only, even after undo; simultaneous targets share one prefix and each has binary relevance.",
      "Chronological first-N sampling bounds ranking work; excluded unknown/hidden targets and sampling counts must accompany metrics.",
      "This evaluates known-corpus next engagement, not production retrieval, session paging, or unseen-paper serving policy.",
    ],
  }
}
