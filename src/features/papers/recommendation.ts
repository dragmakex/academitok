/**
 * The ranker. It follows the stages of X's For You pipeline
 * (xai-org/x-algorithm): the reader's action sequence is hydrated, candidates
 * are scored by the engagement the reader is predicted to give them, the
 * scores are adjusted for author diversity and for papers outside the topics
 * the reader follows, and a page is selected. Sourcing and filtering live in
 * `application.ts`; everything here is pure.
 *
 * X predicts a probability per action with a transformer and sums them with
 * fixed weights. There is no trained model here, so the prediction is a
 * similarity-weighted average of what this reader actually did with similar
 * papers, shrunk toward a prior set by the paper's standing. As in X, the
 * weights price a predicted propensity, never a raw count: a topic shown fifty
 * times and liked twice predicts less than one shown twice and liked twice.
 */

import {
  type FeedCursor,
  type FeedItem,
  type FeedQuery,
  type FeedSort,
  type Institution,
  type Paper,
  type ReaderState,
  type Topic,
  unknownAuthors,
  unknownVenue,
} from "@/api/paper-schema"
import {
  dwellSignal,
  engagementWeights,
  maxDwellSignal,
  readThroughSignal,
} from "@/features/papers/engagement"

/** Share of the ranked repeats eligible to refill an exhausted page. */
const repeatShare = 0.03

/**
 * Papers the reader was merely shown that the value model reads, newest
 * first: X's `recent_views_sequence_length`.
 */
const viewsLength = 256

/**
 * Papers the reader acted on that the value model reads, newest first. They
 * are kept apart from the views, as X keeps its engagement sequence: at a few
 * deliberate acts per hundred slides, one shared sequence would let an
 * afternoon of scrolling push every like and save out of the model. The
 * length is a choice made here, not a figure X publishes; at that rate it
 * spans weeks of heavy reading.
 */
const engagedLength = 256

/** What the prior is worth, counted in fully similar past impressions. */
const priorStrength = 2

/** Engagement value expected of a paper of average standing. */
const priorValue = 1

/**
 * How two papers are judged alike. The shares are those the topic, content
 * and author terms carried in the ranker this model replaced.
 */
const kernelShares = { topics: 0.4, content: 0.4, byline: 0.2 } as const

/** Terms kept per abstract vector; the rest carry little of the cosine. */
const vectorTerms = 24

/**
 * Papers outside the topics a reader follows keep this share of their score,
 * as X discounts posts from accounts the viewer does not follow.
 */
const outOfNetworkFactor = 0.75

/**
 * X's author-diversity scorer: the k-th paper by an author already ranked
 * above keeps `(1 - floor) * decay^k + floor` of its score. X ships the
 * parameters in configuration it has not published; these are the values its
 * own tests use.
 */
const authorDiversity = { decay: 0.5, floor: 0.25 } as const

/** Predictions below zero are squeezed under this, as X's score offset does. */
const negativeScoreCeiling = 0.001

/** An impression worth at least this means the reader engaged with the paper. */
const engagedValue = engagementWeights.openSite

/** Topics a reader is treated as following when the feed sources candidates. */
const followedTopicCount = 3

/** Paper ids a cursor carries when no session holds them. */
const cursorIdLimit = 100

/**
 * Years a paper keeps an edge for being recent: one published this year earns
 * the whole boost, one this old earns none.
 */
const recencyYears = 5

/**
 * Scores publication recency by a paper's age, so the boost means the same in
 * whatever year the feed is read. A paper dated ahead of the clock is new.
 * @param year - Publication year.
 * @param thisYear - Year of the request.
 * @returns Recency score, from zero to `recencyYears` times 0.7.
 */
function recencyBoost(year: number, thisYear: number): number {
  return Math.max(0, recencyYears - Math.max(0, thisYear - year)) * 0.7
}

/**
 * Dampens citation counts.
 * @param citations - Citation count.
 * @returns Citation score.
 */
function citationBoost(citations: number): number {
  return Math.log10(citations + 1) * 2.4
}

/**
 * Rates a paper's standing before anything is known about the reader:
 * recency, citations and whether the reader can open it. It scales the prior,
 * so standing orders a cold feed and yields to the reader's record.
 * @param paper - Candidate paper.
 * @param accessible - Whether the reader can open the source.
 * @param thisYear - Year of the request, which a paper's age is counted from.
 * @returns Multiplier on the prior value, about 1 for an average paper.
 */
function standing(
  paper: Paper,
  accessible: boolean,
  thisYear: number,
): number {
  const access = paper.access === "open" ? 0.8 : accessible ? 0.3 : -0.6
  return Math.max(
    0.2,
    0.4
      + (recencyBoost(paper.year, thisYear)
          + citationBoost(paper.citations)
          + access)
        / 8,
  )
}

/**
 * Tokenizes text into normalized terms.
 * @param text - An abstract or a title.
 * @returns Lowercase word tokens.
 */
function terms(text: string): ReadonlyArray<string> {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

/**
 * Every word the ranker has read, numbered by first appearance. With words as
 * numbers an abstract is two short arrays and a corpus statistic is one array
 * indexed by word, so scoring a page hashes no strings.
 */
const vocabulary = new Map<string, number>()

/** Words numbered before the vocabulary starts over, which bounds its memory. */
const vocabularyLimit = 262_144

/** An abstract as the ranker reads it. */
type Document = {
  /** Its distinct words, by number, in the order of their spelling. */
  readonly words: Int32Array
  /** Each word's share of the abstract: its occurrences over the length. */
  readonly shares: Float64Array
  /** Spellings aligned with word ids, reused when retrieving by content. */
  readonly terms: ReadonlyArray<string>
}

// An abstract is read once per paper, however many rankings score it: the
// pool hands every request the same `Paper` object (paper-pool.ts).
let documents = new WeakMap<Paper, Document>()

/**
 * Reads a paper's abstract into numbered words.
 * @param paper - Paper metadata.
 * @returns The abstract's distinct words and the share each holds.
 */
function documentOf(paper: Paper): Document {
  const known = documents.get(paper)
  if (known !== undefined) {
    return known
  }
  const tokens = terms(paper.abstract)
  const counts = new Map<string, number>()
  for (const token of tokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1)
  }
  const spelled = [...counts.keys()].sort()
  const document = {
    terms: spelled,
    words: Int32Array.from(spelled, (token) => {
      const word = vocabulary.get(token) ?? vocabulary.size
      vocabulary.set(token, word)
      return word
    }),
    shares: Float64Array.from(
      spelled,
      (token) => (counts.get(token) ?? 0) / tokens.length,
    ),
  }
  documents.set(paper, document)
  return document
}

/** A word's inverse document frequency in one corpus; zero when absent. */
type Rarity = (word: number) => number

/**
 * Computes smoothed inverse document frequencies for a paper corpus.
 * @param papers - Corpus papers.
 * @returns IDF by word.
 */
function inverseDocumentFrequencies(papers: ReadonlyArray<Paper>): Rarity {
  // Between rankings nothing but `documents` holds a word number.
  if (vocabulary.size > vocabularyLimit) {
    vocabulary.clear()
    documents = new WeakMap()
  }
  const corpus = papers.map(documentOf)
  const frequency = new Int32Array(vocabulary.size)
  for (const { words } of corpus) {
    for (let index = 0; index < words.length; index += 1) {
      frequency[words[index]] += 1
    }
  }
  // One logarithm per frequency a word can have, not one per word.
  const smoothed = Float64Array.from(
    { length: papers.length + 1 },
    (_, count) =>
      count === 0 ? 0 : Math.log((papers.length + 1) / (count + 1)) + 1,
  )
  return (word) => smoothed[frequency[word] ?? 0]
}

/** A unit-length TF-IDF vector: an abstract's heaviest words, heaviest first. */
type Vector = {
  readonly words: Int32Array
  readonly weights: Float64Array
}

/**
 * Builds a unit-length TF-IDF vector from an abstract's heaviest terms.
 * @param paper - Paper metadata.
 * @param idf - Corpus inverse document frequencies.
 * @returns Sparse normalized vector.
 */
function abstractVector(paper: Paper, idf: Rarity): Vector {
  const document = documentOf(paper)
  const kept = Math.min(vectorTerms, document.words.length)
  const words = new Int32Array(kept)
  const weights = new Float64Array(kept)

  // The heaviest words are kept in order as they are met, so nothing is
  // sorted: a word is placed above every lighter one and the lightest falls
  // off the end. Words arrive in the order of their spelling, so of two
  // equally heavy words the one spelled first stays first.
  let size = 0
  for (let index = 0; index < document.words.length; index += 1) {
    const word = document.words[index]
    const weight = document.shares[index] * idf(word)
    let slot = size
    while (slot > 0 && weight > weights[slot - 1]) {
      slot -= 1
    }
    if (slot < kept) {
      for (let moved = Math.min(size, kept - 1); moved > slot; moved -= 1) {
        words[moved] = words[moved - 1]
        weights[moved] = weights[moved - 1]
      }
      words[slot] = word
      weights[slot] = weight
      size = Math.min(size + 1, kept)
    }
  }

  let squaredSum = 0
  for (let index = 0; index < kept; index += 1) {
    squaredSum += weights[index] * weights[index]
  }
  const magnitude = Math.sqrt(squaredSum)
  if (magnitude !== 0) {
    for (let index = 0; index < kept; index += 1) {
      weights[index] /= magnitude
    }
  }
  return { words, weights }
}

/**
 * Computes cosine similarity between unit-length sparse vectors.
 * @param left - First vector.
 * @param right - Second vector.
 * @returns Similarity from zero to one.
 */
function cosineSimilarity(left: Vector, right: Vector): number {
  let dotProduct = 0
  for (let index = 0; index < left.words.length; index += 1) {
    const shared = right.words.indexOf(left.words[index])
    if (shared !== -1) {
      dotProduct += left.weights[index] * right.weights[shared]
    }
  }
  return Math.min(1, dotProduct)
}

/**
 * Computes Jaccard similarity between two sets.
 * @param left - First set.
 * @param right - Second set.
 * @returns Similarity from zero to one; two empty sets are identical.
 */
function jaccard<A>(left: ReadonlySet<A>, right: ReadonlySet<A>): number {
  if (left.size === 0 && right.size === 0) {
    return 1
  }
  let shared = 0
  for (const member of left) {
    if (right.has(member)) {
      shared++
    }
  }
  return shared / (left.size + right.size - shared)
}

/** The papers a reader's latest toggle of each kind still holds. */
type ActiveState = {
  readonly bookmarked: ReadonlySet<string>
  /** Papers the reader hid themselves: the only ones priced as a dismissal. */
  readonly dismissed: ReadonlySet<string>
  /**
   * Papers that never return: the dismissed ones and the onboarding cards
   * left unkept.
   */
  readonly hidden: ReadonlySet<string>
  readonly liked: ReadonlySet<string>
  readonly onboardingKept: ReadonlySet<string>
}

// A request asks for the same reader's toggles several times over.
const activeStates = new WeakMap<ReaderState, ActiveState>()

/**
 * Reduces toggle events, once per reader state.
 * @param state - Reader state.
 * @returns Current reaction sets.
 */
function activeState(state: ReaderState): ActiveState {
  const known = activeStates.get(state)
  if (known !== undefined) {
    return known
  }
  const liked = new Set<string>()
  const bookmarked = new Set<string>()
  const hidden = new Set<string>()
  const dismissed = new Set<string>()
  const onboardingKept = new Set<string>()
  const resolved = new Set<string>()

  for (const reaction of state.reactions) {
    const target = reaction.kind === "like"
      ? liked
      : reaction.kind === "bookmark"
      ? bookmarked
      : reaction.kind === "hide" || reaction.kind === "onboard-reject"
      ? hidden
      : reaction.kind === "onboard-keep"
      ? onboardingKept
      : undefined
    const key = `${reaction.kind}:${reaction.paperId}`

    if (target !== undefined && !resolved.has(key)) {
      resolved.add(key)
      if (reaction.active) {
        target.add(reaction.paperId)
        if (reaction.kind === "hide") {
          dismissed.add(reaction.paperId)
        }
      }
    }
  }

  const active = { bookmarked, dismissed, hidden, liked, onboardingKept }
  activeStates.set(state, active)
  return active
}

/**
 * Checks whether a like or a save currently stands, after every toggle.
 * @param state - Reader state, events newest first.
 * @param kind - The reaction asked about.
 * @param paperId - The paper it is for.
 * @returns Whether the reader's latest such reaction to the paper is active.
 */
export function holdsReaction(
  state: ReaderState,
  kind: "like" | "bookmark",
  paperId: string,
): boolean {
  const active = activeState(state)
  return (kind === "like" ? active.liked : active.bookmarked).has(paperId)
}

/** What one deck holds: everything a `FeedQuery` asks for but its order. */
export type DeckFilter = Omit<FeedQuery, "sort">

/** A deck of every paper, as a shared edition or the saved shelf is ranked. */
export const everyPaper: DeckFilter = {
  topics: [],
  excludedTopics: [],
  tags: [],
  fromYear: null,
  toYear: null,
}

/**
 * Builds a deck's membership test once, so the keywords are folded to lower
 * case once rather than per paper.
 * @param filter - The deck's topics, keywords and years.
 * @returns Whether a paper belongs: its primary topic is one of the topics
 * (none: any) and not an excluded one, one of its keywords matches one of the
 * tags without case (none: any), and its year lies in the deck's years.
 */
export function deckMembership(
  filter: DeckFilter,
): (paper: Paper) => boolean {
  const topics: ReadonlySet<string> = new Set(filter.topics)
  const excluded: ReadonlySet<string> = new Set(filter.excludedTopics)
  const tags = new Set(filter.tags.map((tag) => tag.toLowerCase()))
  const from = filter.fromYear ?? -Infinity
  const to = filter.toYear ?? Infinity
  return (paper) =>
    (topics.size === 0 || topics.has(paper.topics[0] ?? ""))
    && !excluded.has(paper.topics[0] ?? "")
    && (tags.size === 0
      || paper.tags.some((tag) => tags.has(tag.toLowerCase())))
    && paper.year >= from
    && paper.year <= to
}

/**
 * Lists the papers a reader has dismissed.
 * @param state - Reader state.
 * @returns Paper IDs with an active hide or an onboarding rejection.
 */
export function hiddenPaperIds(state: ReaderState): ReadonlySet<string> {
  return activeState(state).hidden
}

/**
 * Lists the papers a reader has marked, which are not offered again: liked,
 * saved, hidden, or left unkept at onboarding.
 * @param state - Reader state.
 * @returns Paper IDs whose latest such reaction stands.
 */
export function markedPaperIds(state: ReaderState): ReadonlySet<string> {
  const { bookmarked, hidden, liked } = activeState(state)
  return new Set([...liked, ...bookmarked, ...hidden])
}

/**
 * Lists saved papers, most recently saved first.
 * @param state - Reader state.
 * @returns Paper IDs with an active bookmark reaction.
 */
export function savedPaperIds(state: ReaderState): ReadonlyArray<string> {
  const bookmarked = activeState(state).bookmarked
  const savedAt = new Map<string, number>()

  for (const reaction of state.reactions) {
    if (reaction.kind !== "bookmark" || !bookmarked.has(reaction.paperId)) {
      continue
    }
    savedAt.set(
      reaction.paperId,
      Math.max(savedAt.get(reaction.paperId) ?? 0, reaction.timestamp),
    )
  }

  return [...bookmarked].sort((left, right) =>
    (savedAt.get(right) ?? 0) - (savedAt.get(left) ?? 0)
  )
}

// A request asks for the same reader's sequence several times over.
const sequences = new WeakMap<ReaderState, ReadonlyMap<string, number>>()

/**
 * Names the papers the value model reads: the newest ones the reader acted
 * on and the newest ones they were shown, each sequence bounded on its own.
 * @param state - Reader state, events newest first.
 * @returns Each paper's newest event time, newest paper first.
 */
function sequenceMembers(state: ReaderState): ReadonlyMap<string, number> {
  const known = sequences.get(state)
  if (known !== undefined) {
    return known
  }
  const newest = new Map<string, number>()
  const engaged = new Set<string>()
  const viewed = new Set<string>()

  for (const { kind, paperId, timestamp } of state.reactions) {
    if (!newest.has(paperId)) {
      newest.set(paperId, timestamp)
    }
    // A showing and the time spent on it are views; anything else is
    // something the reader did.
    const acted = kind !== "view" && kind !== "dwell"
    const sequence = acted ? engaged : viewed
    if (sequence.size < (acted ? engagedLength : viewsLength)) {
      sequence.add(paperId)
    }
  }

  const members = new Map<string, number>()
  for (const [paperId, timestamp] of newest) {
    if (engaged.has(paperId) || viewed.has(paperId)) {
      members.set(paperId, timestamp)
    }
  }
  sequences.set(state, members)
  return members
}

/**
 * Lists the papers of the reader's action sequence, newest first: the ones
 * whose metadata the ranker needs to learn from what the reader did.
 * @param state - Reader state, events newest first.
 * @returns The distinct papers of the engaged and the viewed sequence.
 */
export function sequencePaperIds(state: ReaderState): ReadonlyArray<string> {
  return [...sequenceMembers(state).keys()]
}

/** One paper the reader was shown, and what they did with it. */
type Impression = {
  readonly paper: Paper
  /** Realized engagement, priced on the engagement ladder. */
  readonly value: number
  /** How much the impression still counts: recent ones count in full. */
  readonly weight: number
}

/**
 * Folds the reader's events into one impression per paper. A like, a save, an
 * opened source and time spent each add their ladder price; a dismissal
 * replaces them all with its own. An onboarding card left unkept is priced as
 * a slide passed over: one card out of fifteen says little about its topic.
 * @param state - Reader state, events newest first.
 * @param history - Metadata of the papers the reader acted on.
 * @param now - Current time.
 * @returns Impressions, newest first.
 */
function actionSequence(
  state: ReaderState,
  history: ReadonlyArray<Paper>,
  now: number,
): ReadonlyArray<Impression> {
  const papers = new Map(history.map((paper) => [paper.id, paper] as const))
  const active = activeState(state)
  const members = sequenceMembers(state)
  const dwell = new Map<string, number>()
  const readThrough = new Map<string, number>()
  const opened = new Set<string>()

  for (const reaction of state.reactions) {
    if (!members.has(reaction.paperId)) {
      continue
    }
    if (reaction.kind === "dwell") {
      dwell.set(
        reaction.paperId,
        (dwell.get(reaction.paperId) ?? 0) + dwellSignal(reaction.dwellMs ?? 0),
      )
    }
    if (reaction.kind === "read-through") {
      readThrough.set(
        reaction.paperId,
        (readThrough.get(reaction.paperId) ?? 0)
          + readThroughSignal(reaction.dwellMs ?? 0),
      )
    }
    if (reaction.kind === "open-site") {
      opened.add(reaction.paperId)
    }
  }

  return [...members].flatMap(([paperId, timestamp]) => {
    const paper = papers.get(paperId)
    if (paper === undefined) {
      return []
    }
    const value = active.dismissed.has(paperId)
      ? engagementWeights.hide
      : active.hidden.has(paperId)
      ? engagementWeights.view + engagementWeights.skip
      : engagementWeights.view
        + (active.liked.has(paperId) ? engagementWeights.like : 0)
        + (active.bookmarked.has(paperId) ? engagementWeights.bookmark : 0)
        + (active.onboardingKept.has(paperId)
          ? engagementWeights.onboardKeep
          : 0)
        + (opened.has(paperId) ? engagementWeights.openSite : 0)
        + Math.min(dwell.get(paperId) ?? 0, maxDwellSignal)
        + Math.min(
          readThrough.get(paperId) ?? 0,
          engagementWeights.readThrough * 2,
        )
    const ageDays = Math.max(1, (now - timestamp) / 86_400_000)

    return [{
      paper,
      value: Math.max(engagementWeights.hide, value),
      weight: 1 / Math.min(12, ageDays),
    }]
  })
}

/**
 * A reader's history folded through the similarity kernel, so that scoring a
 * candidate costs the same however long the history is.
 *
 * The kernel judges two papers alike by the topics they share (Jaccard), by
 * the wording of their abstracts (cosine), and by their byline: a shared
 * author, or failing that the same venue, at half. Each part is a sum over
 * impressions, so the sums are taken once, here, and not once per candidate.
 */
type FoldedHistory = {
  /** Impressions grouped by topic set, with their summed weight and value. */
  readonly topicGroups: ReadonlyArray<{
    readonly topics: ReadonlySet<Topic>
    mass: number
    value: number
  }>
  /** Sum of every impression's abstract vector, by weight. */
  readonly massVector: ReadonlyMap<number, number>
  /** The same sum, by weight times value. */
  readonly valueVector: ReadonlyMap<number, number>
  readonly byAuthor: ReadonlyMap<string, ReadonlyArray<Impression>>
  readonly byVenue: ReadonlyMap<string, ReadonlyArray<Impression>>
}

/**
 * Folds a reader's impressions through the similarity kernel.
 * @param sequence - The reader's impressions.
 * @param idf - Inverse document frequencies of the corpus being ranked.
 * @returns The sums a candidate is scored against.
 */
function foldHistory(
  sequence: ReadonlyArray<Impression>,
  idf: Rarity,
): FoldedHistory {
  const topicGroups = new Map<
    string,
    FoldedHistory["topicGroups"][number]
  >()
  const massVector = new Map<number, number>()
  const valueVector = new Map<number, number>()
  const byAuthor = new Map<string, Array<Impression>>()
  const byVenue = new Map<string, Array<Impression>>()

  for (const impression of sequence) {
    const { paper, value, weight } = impression
    const signature = [...paper.topics].sort().join("\n")
    const group = topicGroups.get(signature)
    if (group === undefined) {
      topicGroups.set(signature, {
        topics: new Set(paper.topics),
        mass: weight,
        value: weight * value,
      })
    } else {
      group.mass += weight
      group.value += weight * value
    }
    const vector = abstractVector(paper, idf)
    for (let index = 0; index < vector.words.length; index += 1) {
      const word = vector.words[index]
      const share = vector.weights[index]
      massVector.set(word, (massVector.get(word) ?? 0) + weight * share)
      valueVector.set(
        word,
        (valueVector.get(word) ?? 0) + weight * value * share,
      )
    }
    for (const key of new Set(paper.authors)) {
      // A placeholder byline is nobody: papers without listed authors do not
      // share one, and neither do papers without a venue.
      if (key === unknownAuthors) {
        continue
      }
      const sharing = byAuthor.get(key)
      if (sharing === undefined) {
        byAuthor.set(key, [impression])
      } else {
        sharing.push(impression)
      }
    }
    if (paper.venue !== unknownVenue) {
      const sharing = byVenue.get(paper.venue)
      if (sharing === undefined) {
        byVenue.set(paper.venue, [impression])
      } else {
        sharing.push(impression)
      }
    }
  }

  return {
    topicGroups: [...topicGroups.values()],
    massVector,
    valueVector,
    byAuthor,
    byVenue,
  }
}

/**
 * Sums what a reader's history says about one candidate.
 * @param paper - Candidate paper.
 * @param vector - The candidate's abstract vector.
 * @param history - The reader's folded history.
 * @returns `mass`, how much of the history resembles the candidate, and
 * `evidence`, the same sum with each impression counted at its value.
 */
function evidenceFor(
  paper: Paper,
  vector: Vector,
  history: FoldedHistory,
): { readonly mass: number; readonly evidence: number } {
  let mass = 0
  let evidence = 0

  const topics = new Set(paper.topics)
  for (const group of history.topicGroups) {
    const alike = kernelShares.topics * jaccard(topics, group.topics)
    mass += alike * group.mass
    evidence += alike * group.value
  }

  for (let index = 0; index < vector.words.length; index += 1) {
    const word = vector.words[index]
    const alike = kernelShares.content * vector.weights[index]
    mass += alike * (history.massVector.get(word) ?? 0)
    evidence += alike * (history.valueVector.get(word) ?? 0)
  }

  const sameAuthor = new Set<Impression>()
  for (const author of paper.authors) {
    for (const impression of history.byAuthor.get(author) ?? []) {
      sameAuthor.add(impression)
    }
  }
  for (const impression of sameAuthor) {
    mass += kernelShares.byline * impression.weight
    evidence += kernelShares.byline * impression.weight * impression.value
  }
  for (const impression of history.byVenue.get(paper.venue) ?? []) {
    if (!sameAuthor.has(impression)) {
      const alike = kernelShares.byline / 2 * impression.weight
      mass += alike
      evidence += alike * impression.value
    }
  }

  return { mass, evidence }
}

/**
 * Names the topics a reader follows, given their impressions: the ones they
 * chose, then the ones their engagement points to.
 * @param state - Reader state.
 * @param sequence - The reader's impressions.
 * @returns At most three topics, strongest first.
 */
function followedFrom(
  state: ReaderState,
  sequence: ReadonlyArray<Impression>,
): ReadonlyArray<Topic> {
  const strength = new Map<Topic, number>()
  for (const impression of sequence) {
    const [topic] = impression.paper.topics
    if (impression.value >= engagedValue && topic !== undefined) {
      strength.set(
        topic,
        (strength.get(topic) ?? 0) + impression.weight * impression.value,
      )
    }
  }
  const learned = [...strength]
    .sort((left, right) => right[1] - left[1] || (left[0] < right[0] ? -1 : 1))
    .map(([topic]) => topic)

  return [...new Set([...(state.profile?.interests ?? []), ...learned])]
    .slice(0, followedTopicCount)
}

/**
 * Names the topics a reader follows: the ones they chose, then the ones their
 * engagement points to. The feed sources extra candidates from these, as X
 * sources in-network posts from the accounts a viewer follows, and the ranker
 * discounts what lies outside them.
 * @param state - Reader state, events newest first.
 * @param history - Metadata of the papers the reader acted on.
 * @param now - Current time.
 * @returns At most three topics, strongest first.
 */
export function followedTopics(
  state: ReaderState,
  history: ReadonlyArray<Paper>,
  now: number,
): ReadonlyArray<Topic> {
  return followedFrom(state, actionSequence(state, history, now))
}

/** Bounded positive retrieval hints, never a replacement for ranking. */
export type ReaderTaste = {
  readonly terms: ReadonlyArray<string>
  readonly authors: ReadonlyArray<string>
}

/**
 * Keeps the strongest positive retrieval hints with deterministic ties.
 * @param values - Centred evidence per hint.
 * @returns At most eight positive hints.
 */
function strongestTasteSignals(
  values: ReadonlyMap<string, number>,
): ReadonlyArray<string> {
  return [...values]
    .filter(([, value]) => value > 0)
    .sort(([left, a], [right, b]) => b - a || left.localeCompare(right))
    .slice(0, 8)
    .map(([name]) => name)
}

/**
 * Derives a Rocchio-style taste from the ranker's bounded action sequence.
 * Values are centred on the neutral prior, so skips cannot invent taste.
 * @param state - Reader events, newest first.
 * @param history - Metadata for the action sequence, not the entire pool.
 * @param now - Current time in milliseconds.
 * @returns At most eight positive content terms and eight engaged authors.
 */
export function deriveReaderTaste(
  state: ReaderState,
  history: ReadonlyArray<Paper>,
  now: number,
): ReaderTaste {
  const sequence = actionSequence(state, history, now)
  if (!sequence.some(({ value }) => value > priorValue)) {
    return { terms: [], authors: [] }
  }
  const idf = inverseDocumentFrequencies(sequence.map(({ paper }) => paper))
  const content = new Map<number, number>()
  const spellings = new Map<number, string>()
  const authors = new Map<string, number>()
  for (const { paper, value, weight } of sequence) {
    const centred = weight * (value - priorValue)
    const document = documentOf(paper)
    for (let index = 0; index < document.words.length; index += 1) {
      spellings.set(document.words[index], document.terms[index])
    }
    const vector = abstractVector(paper, idf)
    for (let index = 0; index < vector.words.length; index += 1) {
      const word = vector.words[index]
      content.set(
        word,
        (content.get(word) ?? 0) + centred * vector.weights[index],
      )
    }
    for (const author of new Set(paper.authors)) {
      if (
        author !== unknownAuthors
        && author.trim() !== ""
        && (value >= engagedValue || centred < 0)
      ) {
        authors.set(author, (authors.get(author) ?? 0) + centred)
      }
    }
  }
  const namedContent = new Map<string, number>()
  for (const [word, value] of content) {
    const spelling = spellings.get(word)
    if (spelling !== undefined) {
      namedContent.set(spelling, value)
    }
  }
  return {
    terms: strongestTasteSignals(namedContent),
    authors: strongestTasteSignals(authors),
  }
}

/**
 * Orders items by score, breaking ties by paper id so equal scores rank
 * identically on every request instead of falling back to scan order.
 * @param left - First item.
 * @param right - Second item.
 * @returns Comparator result.
 */
function byScore(left: FeedItem, right: FeedItem): number {
  return right.score - left.score
    || (left.paper.id === right.paper.id
      ? 0
      : left.paper.id < right.paper.id
      ? -1
      : 1)
}

/**
 * Attenuates repeated authors down a ranking, as X's author-diversity scorer
 * does, so one prolific group cannot hold the top of the feed.
 * @param ranked - Items, best first.
 * @returns The items re-ranked after attenuation.
 */
function diversifyAuthors(
  ranked: ReadonlyArray<FeedItem>,
): Array<FeedItem> {
  const appearances = new Map<string, number>()
  return ranked
    .map((item) => {
      let earlier = 0
      for (const author of item.paper.authors) {
        if (author === unknownAuthors) {
          continue
        }
        earlier = Math.max(earlier, appearances.get(author) ?? 0)
        appearances.set(author, (appearances.get(author) ?? 0) + 1)
      }
      return earlier === 0 ? item : {
        ...item,
        score: item.score
          * ((1 - authorDiversity.floor) * authorDiversity.decay ** earlier
            + authorDiversity.floor),
      }
    })
    .sort(byScore)
}

/**
 * Scores candidates for one reader.
 *
 * Each score is the engagement the reader is predicted to give the paper: the
 * average of what they did with the papers of their history, weighted by how
 * alike each one is to the candidate and how recent it was, and shrunk toward
 * a prior set by the candidate's standing. With no history every paper scores
 * its standing. A prediction below zero is squeezed into
 * `(0, negativeScoreCeiling)` in order, so every score is positive and a
 * multiplier can only lower it (X's `offset_score`). Papers outside the topics
 * the reader follows are then discounted, and repeated authors attenuated. A
 * reader who follows nothing yet is discounted nowhere.
 * @param state - Reader state, events newest first.
 * @param papers - Candidate papers.
 * @param filter - The deck's topics and keywords; papers outside it are dropped.
 * @param sort - Requested ordering.
 * @param history - Metadata of the papers the reader acted on. Defaults to the
 * candidates, for callers that rank a list holding its own history.
 * @param now - Current time.
 * @returns Items in the requested order, without dismissed papers or papers
 * outside the deck.
 */
export function buildFeedItems(
  state: ReaderState,
  papers: ReadonlyArray<Paper>,
  filter: DeckFilter,
  sort: FeedSort,
  history: ReadonlyArray<Paper> = papers,
  now: number = Date.now(),
): ReadonlyArray<FeedItem> {
  const institution: Institution = state.profile?.institution ?? "Guest"
  const thisYear = new Date(now).getUTCFullYear()
  const active = activeState(state)
  const sequence = actionSequence(state, history, now)
  // The same topics the feed sources deeper: one definition of in-network.
  const followed: ReadonlySet<Topic> = new Set(followedFrom(state, sequence))
  const idf = inverseDocumentFrequencies([
    ...papers,
    ...sequence.map((impression) => impression.paper),
  ])
  const folded = foldHistory(sequence, idf)

  const inDeck = deckMembership(filter)

  const items = papers
    .filter((paper) => !active.hidden.has(paper.id) && inDeck(paper))
    .map((paper) => {
      const accessible = paper.access === "open"
        || paper.allowedInstitutions?.includes(institution) === true
      const { evidence, mass } = evidenceFor(
        paper,
        abstractVector(paper, idf),
        folded,
      )
      const predicted = (
        priorStrength * priorValue * standing(paper, accessible, thisYear)
        + evidence
      ) / (priorStrength + mass)
      const offset = predicted < 0
        ? (predicted - engagementWeights.hide)
          / -engagementWeights.hide
          * negativeScoreCeiling
        : predicted + negativeScoreCeiling
      const inNetwork = followed.size === 0
        || paper.topics.some((topic) => followed.has(topic))

      return {
        paper,
        score: offset * (inNetwork ? 1 : outOfNetworkFactor),
        accessible,
        liked: active.liked.has(paper.id),
        bookmarked: active.bookmarked.has(paper.id),
        hidden: false,
        exploration: false,
        again: false,
      } satisfies FeedItem
    })

  if (sort === "latest") {
    // A paper the source did not date sorts as the first day of its year.
    return items.sort(
      (left, right) =>
        (right.paper.publishedOn ?? String(right.paper.year)).localeCompare(
          left.paper.publishedOn ?? String(left.paper.year),
        )
        || right.paper.citations - left.paper.citations
        || byScore(left, right),
    )
  }

  if (sort === "citations") {
    return items.sort(
      (left, right) =>
        right.paper.citations - left.paper.citations
        || right.paper.year - left.paper.year
        || byScore(left, right),
    )
  }

  return diversifyAuthors(items.sort(byScore))
}

/**
 * Deals ranked items out one topic at a time, best of each first, so a short
 * list shows the breadth of the pool rather than its most cited field.
 * @param items - Ranked items.
 * @param limit - Items wanted.
 * @returns At most `limit` items, alternating primary topics.
 */
export function spreadAcrossTopics(
  items: ReadonlyArray<FeedItem>,
  limit: number,
): ReadonlyArray<FeedItem> {
  const byTopic = new Map<Topic | undefined, Array<FeedItem>>()
  for (const item of items) {
    const [topic] = item.paper.topics
    const queue = byTopic.get(topic)
    if (queue === undefined) {
      byTopic.set(topic, [item])
    } else {
      queue.push(item)
    }
  }

  const wanted = Math.min(limit, items.length)
  const dealt: Array<FeedItem> = []
  for (let round = 0; dealt.length < wanted; round++) {
    for (const queue of byTopic.values()) {
      const item = queue[round]
      if (item !== undefined && dealt.length < wanted) {
        dealt.push(item)
      }
    }
  }
  return dealt
}

/**
 * Lists the papers a reader's record shows them having viewed. The pool
 * leaves these out by itself; this serves the paths that do not read the
 * pool, and names what a reader who has run a deck dry may be shown again.
 * @param state - Reader state.
 * @returns Paper IDs with a view on record.
 */
export function viewedPaperIds(state: ReaderState): ReadonlySet<string> {
  const viewed = new Set<string>()
  for (const reaction of state.reactions) {
    if (reaction.kind === "view") {
      viewed.add(reaction.paperId)
    }
  }
  return viewed
}

/**
 * Encodes the page cursor: the papers the next request must not be served
 * again. A request without a session (the first server-rendered page) passes
 * everything served so far, bounded; a session, which remembers that on the
 * server, passes the page just served, which is enough to tell one cursor
 * from the next.
 * @param served - Papers the cursor carries, oldest first.
 * @returns Opaque cursor.
 */
export function encodeFeedCursor(served: ReadonlyArray<string>): FeedCursor {
  return encodeURIComponent(JSON.stringify(served.slice(-cursorIdLimit)))
}

/**
 * Decodes the page cursor. A cursor is client-held, so anything malformed is
 * read as empty: a bad cursor must never fail a page.
 * @param cursor - Encoded cursor.
 * @returns Paper IDs the cursor carries.
 */
export function decodeFeedCursor(
  cursor: FeedCursor | null,
): ReadonlyArray<string> {
  if (cursor === null) {
    return []
  }
  try {
    const value: unknown = JSON.parse(decodeURIComponent(cursor))
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === "string")
      : []
  } catch {
    return []
  }
}

type PageOptions = {
  /** Maximum page size; 10 by default. */
  readonly limit?: number | undefined
  /**
   * Items already on the page. They stay first and count toward its limit and
   * its diversity rules, so a page can be filled from one ranking and then
   * another without the two being scored against each other.
   */
  readonly placed?: ReadonlyArray<FeedItem> | undefined
  /** Recently read items that may refill a page the candidates cannot fill. */
  readonly repeats?: ReadonlyArray<FeedItem> | undefined
  /** Topics the reader narrowed the deck to; their papers bypass the topic cap. */
  readonly requestedTopics?: ReadonlyArray<Topic> | undefined
  /**
   * Keep the items' own order (an explicit edition order such as "latest")
   * instead of selecting by score with a diversity rerank.
   */
  readonly ordered?: boolean | undefined
}

/** A candidate as the rerank compares it. */
type Profile = {
  readonly topics: ReadonlySet<Topic>
  readonly vector: Vector
  /** How many of the page's items it has been compared with. */
  compared: number
  /** Its likeness to the most alike of those. */
  nearest: number
}

/**
 * Selects one diverse page.
 *
 * By default it picks by score with a maximal-marginal-relevance rerank,
 * giving up a little score for less similarity between neighbours, and
 * reserves one slot for exploration. Every page holds at most two papers per
 * primary topic and one per author, and no near-duplicate titles.
 * @param candidates - Ranked papers the reader may be shown.
 * @param options - Page size, placed items, repeats, topic filter, ordering.
 * @returns The page's items, placed ones first.
 */
export function buildFeedPage(
  candidates: ReadonlyArray<FeedItem>,
  options: PageOptions = {},
): ReadonlyArray<FeedItem> {
  const {
    limit = 10,
    ordered = false,
    placed = [],
    repeats = [],
    requestedTopics = [],
  } = options
  const selected: Array<FeedItem> = []
  const chosen = new Set<FeedItem>()
  const authors = new Set<string>()
  const titles: Array<ReadonlySet<string>> = []
  const topicCounts = new Map<Topic | undefined, number>()
  const titleWords = new Map<FeedItem, ReadonlySet<string>>()

  /**
   * Reads a candidate's title as a word set, once.
   * @param item - Candidate item.
   * @returns Unique normalized title words.
   */
  const wordsOf = (item: FeedItem): ReadonlySet<string> => {
    const known = titleWords.get(item)
    if (known !== undefined) {
      return known
    }
    const words = new Set(terms(item.paper.title))
    titleWords.set(item, words)
    return words
  }

  /**
   * Checks the page's diversity rules.
   * @param item - Candidate item.
   * @returns Whether the page can still hold it.
   */
  const fits = (item: FeedItem): boolean => {
    const [topic] = item.paper.topics
    if (
      (topic === undefined || !requestedTopics.includes(topic))
      && (topicCounts.get(topic) ?? 0) >= 2
    ) {
      return false
    }
    if (item.paper.authors.some((author) => authors.has(author))) {
      return false
    }
    const words = wordsOf(item)
    return !titles.some((title) => jaccard(title, words) > 0.9)
  }

  /**
   * Puts an item on the page.
   * @param item - Item as it is served.
   * @param source - The candidate it was made from.
   */
  const add = (item: FeedItem, source: FeedItem = item) => {
    selected.push(item)
    chosen.add(source)
    titles.push(wordsOf(source))
    for (const author of item.paper.authors) {
      if (author !== unknownAuthors) {
        authors.add(author)
      }
    }
    const [topic] = item.paper.topics
    topicCounts.set(topic, (topicCounts.get(topic) ?? 0) + 1)
  }

  for (const item of placed) {
    add(item)
  }

  if (ordered) {
    for (const candidate of candidates) {
      if (selected.length >= limit) {
        break
      }
      if (fits(candidate)) {
        add(candidate)
      }
    }
  } else {
    const idf = inverseDocumentFrequencies(
      [...placed, ...candidates].map((candidate) => candidate.paper),
    )
    const profiles = new Map<FeedItem, Profile>()

    /**
     * Reads an item as the rerank compares it, once.
     * @param item - A candidate or an item already on the page.
     * @returns Its topics, its abstract vector and its likeness to the page.
     */
    const profileOf = (item: FeedItem): Profile => {
      const known = profiles.get(item)
      if (known !== undefined) {
        return known
      }
      const profile = {
        topics: new Set(item.paper.topics),
        vector: abstractVector(item.paper, idf),
        compared: 0,
        nearest: 0,
      }
      profiles.set(item, profile)
      return profile
    }

    // The best score from each candidate on. Likeness to the page only ever
    // lowers a candidate, so a pick stops reading where this falls to the
    // best it has found; with candidates in score order that is near the top.
    const ceiling = Float64Array.from(
      candidates,
      (candidate) => candidate.score,
    )
    for (let index = ceiling.length - 2; index >= 0; index -= 1) {
      ceiling[index] = Math.max(ceiling[index], ceiling[index + 1])
    }
    // Relevance is the score as a share of the best score on offer, so the
    // rerank trades the same fraction of it whatever scale scores are on.
    const topScore = Math.max(0, ceiling[0] ?? 0) || 1

    /**
     * Picks the highest-MMR candidate the page can still hold.
     * @returns The best remaining candidate, or undefined when none fits.
     */
    const pickMmrBest = (): FeedItem | undefined => {
      let best: FeedItem | undefined
      let bestMmr = Number.NEGATIVE_INFINITY

      for (let index = 0; index < candidates.length; index += 1) {
        const candidate = candidates[index]
        if (0.7 * ceiling[index] / topScore <= bestMmr) {
          break
        }
        if (chosen.has(candidate) || !fits(candidate)) {
          continue
        }
        // Compare against what joined the page since this candidate was last
        // read; its likeness to the rest is already known.
        const profile = profileOf(candidate)
        let position = 0
        for (const picked of chosen) {
          if (position >= profile.compared) {
            const other = profileOf(picked)
            profile.nearest = Math.max(
              profile.nearest,
              0.5 * cosineSimilarity(profile.vector, other.vector)
                + 0.5 * jaccard(profile.topics, other.topics),
            )
          }
          position += 1
        }
        profile.compared = chosen.size
        const mmr = 0.7 * candidate.score / topScore - 0.3 * profile.nearest
        if (mmr > bestMmr) {
          best = candidate
          bestMmr = mmr
        }
      }
      return best
    }

    // One exploration slot a page, whichever ranking it came from.
    const explorationCandidate = placed.some((item) => item.exploration)
      ? undefined
      : candidates.slice(Math.ceil(candidates.length * 0.4)).find(fits)
    const exploitationLimit = limit
      - (explorationCandidate === undefined ? 0 : 1)

    while (selected.length < exploitationLimit) {
      const best = pickMmrBest()
      if (best === undefined) {
        break
      }
      add(best)
    }

    if (
      explorationCandidate !== undefined
      && selected.length < limit
      && !chosen.has(explorationCandidate)
      && fits(explorationCandidate)
    ) {
      add({ ...explorationCandidate, exploration: true }, explorationCandidate)
    }

    // A capped-out exploration slot must not ship a short page while
    // unreserved candidates remain: backfill one more exploitation pick.
    if (selected.length < limit) {
      const best = pickMmrBest()
      if (best !== undefined) {
        add(best)
      }
    }
  }

  for (
    const repeat of repeats.slice(0, Math.ceil(repeats.length * repeatShare))
  ) {
    if (selected.length >= limit) {
      break
    }
    if (fits(repeat)) {
      add({ ...repeat, again: true }, repeat)
    }
  }

  return selected
}
