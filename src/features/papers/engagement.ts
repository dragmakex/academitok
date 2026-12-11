/**
 * Engagement ladder: what each thing a reader does with a paper is worth.
 *
 * The prices are the weights of X's open-sourced For You ranker
 * (`xai-org/x-algorithm`, `home-mixer/params/param.rs`) rescaled so a like is
 * 10: favorite 0.708 → `like` 10, open-link 0.2 → `openSite` 2.8, dwell 0.05 →
 * `dwell` 0.7, continuous dwell 0.0075 per second → `dwellSecond` 0.1,
 * not-dwelled −0.02 → `skip` −0.3. Saving has no X weight and sits just under
 * a like. Leaving for the source and staying there is X's click-dwell, the
 * strongest positive signal on either ladder.
 *
 * One price is deliberately not X's. X weighs "not interested" at −55.72, 79
 * likes, against a probability its model keeps near zero for almost every
 * post. The ranker here estimates from a handful of the reader's own
 * impressions and has no such base rate, so that ratio would let one hidden
 * paper bury its whole topic. `hide` is instead the strongest negative that
 * still takes two or three dismissals to sink a topic.
 */
export const engagementWeights = {
  skip: -0.3,
  /** An impression is not engagement; alone it sits below an average paper. */
  view: 0.3,
  dwell: 0.7,
  dwellSecond: 0.1,
  openSite: 2.8,
  bookmark: 7,
  like: 10,
  /** First minute away at the source. */
  readThrough: 14,
  /** Each extra minute away, up to four, is worth this much more. */
  readThroughMinute: 3.5,
  hide: -2,
  onboardKeep: 10,
} as const

/** Visible time below this is a skip, not attention. */
const skipThresholdMs = 1_500

/** Passive dwell stops accruing credit here. */
const dwellCapMs = 30_000

/** Time away at the source only counts as a read from this point. */
const readThroughThresholdMs = 60_000

/**
 * Scores time spent on a slide. Credit stops at the cap, so a slide left open
 * is worth what half a minute of attention is and never more: time on the
 * slide cannot be told from a reader who walked away.
 * @param dwellMs - Measured visible time.
 * @returns A skip below the threshold, otherwise the bounded dwell weight.
 */
export function dwellSignal(dwellMs: number): number {
  if (dwellMs < skipThresholdMs) {
    return engagementWeights.skip
  }
  return engagementWeights.dwell
    + engagementWeights.dwellSecond * Math.min(dwellCapMs, dwellMs) / 1_000
}

/** The most that time on one slide is worth, however often it was shown. */
export const maxDwellSignal = dwellSignal(dwellCapMs)

/**
 * Scores a read at the source: the reader opened the paper, left for it and
 * came back. A return inside a minute is a bounce and scores nothing.
 * @param awayMs - Time between opening the source and returning.
 * @returns The read-through weight, growing for four further minutes.
 */
export function readThroughSignal(awayMs: number): number {
  if (awayMs < readThroughThresholdMs) {
    return 0
  }
  const extraMinutes = Math.min(
    4,
    (awayMs - readThroughThresholdMs) / 60_000,
  )
  return engagementWeights.readThrough
    + extraMinutes * engagementWeights.readThroughMinute
}
