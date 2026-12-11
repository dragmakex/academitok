import * as Schema from "effect/Schema"

export const Topic = Schema.Literals([
  "Anthropology",
  "Archaeology",
  "Astronomy",
  "Biology",
  "Business",
  "Chemistry",
  "Climate",
  "Computer Science",
  "Ecology",
  "Economics",
  "Education",
  "Energy",
  "Engineering",
  "Environment",
  "Geology",
  "Health",
  "History",
  "Law",
  "Linguistics",
  "Mathematics",
  "Neuroscience",
  "Philosophy",
  "Physics",
  "Political Science",
  "Psychology",
  "Religion",
  "Sociology",
])
export type Topic = typeof Topic.Type

export const TopicFilter = Schema.Union([Topic, Schema.Literal("All")])
export type TopicFilter = typeof TopicFilter.Type

/**
 * Lowercased names of the broad navigation topics (plus OpenAlex's spelling
 * variant of Archaeology). Tags are strictly specific filters and may never
 * overlap any name in this list.
 */
export const topicNameKeys: ReadonlyArray<string> = [
  ...Topic.literals.map((topic) => topic.toLowerCase()),
  "archeology",
]

const topicNameSet: ReadonlySet<string> = new Set(topicNameKeys)

/**
 * Whether a label names one of the broad navigation topics.
 * @param label - Candidate tag label.
 * @returns True when the trimmed label matches a broad topic without case.
 */
export function isTopicName(label: string): boolean {
  return topicNameSet.has(label.trim().toLowerCase())
}

/**
 * `trending` is the reader's recommended feed led by the papers being picked
 * up fastest; the other orders rank the same pool by one key.
 */
export const FeedSort = Schema.Literals([
  "recommended",
  "latest",
  "citations",
  "trending",
])
export type FeedSort = typeof FeedSort.Type

export const Institution = Schema.Literals([
  "Guest",
  "MIT",
  "Oxford",
  "Stanford",
  "Max Planck",
])
export type Institution = typeof Institution.Type

export const PaperSite = Schema.Literals([
  "arXiv",
  "bioRxiv",
  "PubMed Central",
  "DOAJ",
  "OpenAlex",
  "OpenReview",
  "HAL",
])
export type PaperSite = typeof PaperSite.Type

export const PaperAccess = Schema.Literals(["open", "institution"])
export type PaperAccess = typeof PaperAccess.Type

export const PaperSource = Schema.Literals(["curated", "openalex"])
export type PaperSource = typeof PaperSource.Type

export const ReactionKind = Schema.Literals([
  "view",
  "dwell",
  "like",
  "bookmark",
  "hide",
  "open-site",
  "read-through",
  "onboard-keep",
  "onboard-reject",
])
export type ReactionKind = typeof ReactionKind.Type

/** Byline the catalog writes when a source lists no authors. */
export const unknownAuthors = "Unknown authors"

/**
 * Venue the catalog writes when a source names none. Like `unknownAuthors` it
 * is a label to print, never an identity: two papers carrying it share nothing.
 */
export const unknownVenue = "OpenAlex"

export const Paper = Schema.Struct({
  id: Schema.String,
  title: Schema.NonEmptyString,
  authors: Schema.Array(Schema.NonEmptyString),
  abstract: Schema.NonEmptyString,
  summary: Schema.NonEmptyString,
  year: Schema.Number,
  /** Day the work was published, `YYYY-MM-DD`, when the source dates it. */
  publishedOn: Schema.optional(Schema.String),
  venue: Schema.NonEmptyString,
  /**
   * The venue is a journal in the CWTS core set (OpenAlex `source.is_core`):
   * international, peer-reviewed and cited by other core journals.
   */
  establishedJournal: Schema.Boolean,
  topics: Schema.Array(Topic),
  /** Keywords the source assigned to the work, most relevant first. */
  tags: Schema.Array(Schema.NonEmptyString),
  access: PaperAccess,
  allowedInstitutions: Schema.optional(Schema.Array(Institution)),
  citations: Schema.Number,
  readMinutes: Schema.Number,
  site: PaperSite,
  source: PaperSource,
  externalUrl: Schema.optional(Schema.String),
})
export type Paper = typeof Paper.Type

export const ReaderProfile = Schema.Struct({
  name: Schema.NonEmptyString,
  institution: Institution,
  interests: Schema.Array(Topic),
})
export type ReaderProfile = typeof ReaderProfile.Type

export const PaperReaction = Schema.Struct({
  paperId: Schema.String,
  kind: ReactionKind,
  active: Schema.Boolean,
  timestamp: Schema.Number,
  dwellMs: Schema.optional(Schema.Number),
})
export type PaperReaction = typeof PaperReaction.Type

export const ReaderState = Schema.Struct({
  profile: Schema.NullOr(ReaderProfile),
  reactions: Schema.Array(PaperReaction),
})
export type ReaderState = typeof ReaderState.Type

export const FeedItem = Schema.Struct({
  paper: Paper,
  score: Schema.Number,
  accessible: Schema.Boolean,
  liked: Schema.Boolean,
  bookmarked: Schema.Boolean,
  hidden: Schema.Boolean,
  exploration: Schema.Boolean,
  /** True when the reader was shown the paper before and the deck ran dry. */
  again: Schema.Boolean,
})
export type FeedItem = typeof FeedItem.Type

export const FeedCursor = Schema.String.check(Schema.isMaxLength(16_384))
export type FeedCursor = typeof FeedCursor.Type

export const FeedPage = Schema.Struct({
  items: Schema.Array(FeedItem),
  nextCursor: Schema.NullOr(FeedCursor),
  exploration: Schema.Number,
})
export type FeedPage = typeof FeedPage.Type

/** Where a served edition came from: the stored pool, a fresh fetch or the seed file. */
export const FeedOrigin = Schema.Literals(["pool", "live", "seed"])
export type FeedOrigin = typeof FeedOrigin.Type

/** Maximum distinct papers an anonymous reader can scroll without an account. */
export const anonymousPaperLimit = 5

/** Most tags one deck query can carry at once. */
export const maxFeedTags = 10

/** A specific tag a reader narrows the deck to, compared without case. */
export const FeedTag = Schema.NonEmptyString.check(
  Schema.isMaxLength(120),
  Schema.makeFilter<string>(
    (tag) => tag.trim().length > 0 && !isTopicName(tag),
    { expected: "a specific tag that does not name a broad topic" },
  ),
)
export type FeedTag = typeof FeedTag.Type

/** A publication year a deck can start or end at. */
export const FeedYear = Schema.Number.check(
  Schema.isInt(),
  Schema.isBetween({ minimum: 1000, maximum: 9999 }),
)
export type FeedYear = typeof FeedYear.Type

export const FeedTopics = Schema.Array(Topic).check(
  Schema.isMaxLength(Topic.literals.length),
  Schema.isUnique(),
)
export type FeedTopics = typeof FeedTopics.Type

/**
 * One deck: which papers it holds and in what order. A paper is in the deck
 * when its primary topic is one of `topics` (none chosen: any topic) and none
 * of `excludedTopics`, it carries one of `tags` (none chosen: any keyword),
 * and it was published from `fromYear` through `toYear` (null: unbounded).
 */
export const FeedQuery = Schema
  .Struct({
    topics: FeedTopics,
    excludedTopics: FeedTopics,
    tags: Schema.Array(FeedTag).check(
      Schema.isMaxLength(maxFeedTags),
      Schema.isUnique(),
    ),
    fromYear: Schema.NullOr(FeedYear),
    toYear: Schema.NullOr(FeedYear),
    sort: FeedSort,
  })
  .check(
    Schema.makeFilter<{
      readonly fromYear: number | null
      readonly toYear: number | null
    }>(
      ({ fromYear, toYear }) =>
        fromYear === null || toYear === null || fromYear <= toYear,
      { expected: "a year range that does not end before it starts" },
    ),
  )
export type FeedQuery = typeof FeedQuery.Type

/** The front page's deck: every topic, every keyword, ranked for the reader. */
export const frontPageQuery: FeedQuery = {
  topics: [],
  excludedTopics: [],
  tags: [],
  fromYear: null,
  toYear: null,
  sort: "recommended",
}

export const FeedSnapshot = Schema.Struct({
  origin: FeedOrigin,
  /** True when the page was served from a shared `edition`, not ranked. */
  pinned: Schema.Boolean,
  /** True when an anonymous reader has reached the free paper limit and must sign in. */
  accountRequired: Schema.Boolean,
  /**
   * Papers remaining in the anonymous allowance before this snapshot (null for
   * signed-in readers). When `items.length >= guestRemaining`, scrolling past
   * the last item opens the sign-in sheet.
   */
  guestRemaining: Schema.NullOr(Schema.Number),
  /** Other readers who filed each clipping on the page, by paper id. */
  alsoKeptBy: Schema.Record(Schema.String, Schema.Number),
  /** Other readers who liked each clipping on the page, by paper id. */
  alsoLikedBy: Schema.Record(Schema.String, Schema.Number),
  profile: Schema.NullOr(ReaderProfile),
  /** The deck the page belongs to, as it was asked for. */
  query: FeedQuery,
  items: Schema.Array(FeedItem),
  nextCursor: Schema.NullOr(FeedCursor),
  exploration: Schema.Number,
})
export type FeedSnapshot = typeof FeedSnapshot.Type

/** Paper ids pinned for a shared edition; one page at most. */
export const EditionIds = Schema.Array(Schema.String).check(
  Schema.isMaxLength(10),
)
export type EditionIds = typeof EditionIds.Type

export const FeedRequest = Schema.Struct({
  query: FeedQuery,
  cursor: Schema.NullOr(FeedCursor),
  sessionId: Schema.optional(
    Schema.NonEmptyString.check(Schema.isMaxLength(64)),
  ),
  edition: Schema.optional(EditionIds),
})
export type FeedRequest = typeof FeedRequest.Type

export const SaveProfileInput = Schema.Struct({
  name: Schema.NonEmptyString.check(Schema.isMaxLength(80)),
  institution: Institution,
  interests: Schema.Array(Topic).check(
    Schema.isMaxLength(Topic.literals.length),
  ),
})
export type SaveProfileInput = typeof SaveProfileInput.Type

/** Client-supplied paper id; bounded so crafted payloads cannot bloat storage. */
const PaperId = Schema.String.check(Schema.isMaxLength(255))

export const ReactToPaperInput = Schema.Struct({
  paperId: PaperId,
  kind: Schema.Literals(["like", "bookmark", "hide", "open-site"]),
})
export type ReactToPaperInput = typeof ReactToPaperInput.Type

export const ReactionResult = Schema.Struct({
  paperId: PaperId,
  kind: Schema.Literals(["like", "bookmark", "hide", "open-site"]),
  active: Schema.Boolean,
})
export type ReactionResult = typeof ReactionResult.Type

export const TrackPaperViewInput = Schema.Struct({
  paperId: PaperId,
  kind: Schema.Literals(["view", "dwell", "read-through"]),
  dwellMs: Schema.Number.check(
    Schema.isInt(),
    Schema.isBetween({ minimum: 0, maximum: 3_600_000 }),
  ),
  position: Schema.Number.check(
    Schema.isInt(),
    Schema.isBetween({ minimum: 0, maximum: 1_000 }),
  ),
  exploration: Schema.Boolean,
})
export type TrackPaperViewInput = typeof TrackPaperViewInput.Type

export const TrackPaperViewsInput = Schema.Array(TrackPaperViewInput).check(
  Schema.isMaxLength(50),
)
export type TrackPaperViewsInput = typeof TrackPaperViewsInput.Type

/** Input recording one paper scrolled by a guest reader. */
export const RecordGuestViewInput = Schema.Struct({
  paperId: PaperId,
})
export type RecordGuestViewInput = typeof RecordGuestViewInput.Type

/** Guest allowance state after recording a viewed paper. */
export const GuestViewStatus = Schema.Struct({
  count: Schema.Number,
  limitReached: Schema.Boolean,
})
export type GuestViewStatus = typeof GuestViewStatus.Type

const OnboardingPaperIds = Schema.Array(Schema.String).check(
  Schema.isMaxLength(15),
  Schema.isUnique(),
)

const OnboardingSelection = Schema
  .Struct({
    keptPaperIds: OnboardingPaperIds.check(Schema.isMinLength(5)),
    rejectedPaperIds: OnboardingPaperIds,
    skipped: Schema.Literal(false),
  })
  .check(
    Schema.makeFilter<{
      readonly keptPaperIds: ReadonlyArray<string>
      readonly rejectedPaperIds: ReadonlyArray<string>
    }>((input) => {
      const selected = [...input.keptPaperIds, ...input.rejectedPaperIds]
      return selected.length === 15 && new Set(selected).size === 15
    }, { expected: "15 distinct onboarding decisions" }),
  )

export const OnboardProfileInput = Schema.Union([
  OnboardingSelection,
  Schema.Struct({
    keptPaperIds: Schema.Tuple([]),
    rejectedPaperIds: Schema.Tuple([]),
    skipped: Schema.Literal(true),
  }),
])
export type OnboardProfileInput = typeof OnboardProfileInput.Type

export const OnboardingResult = Schema.Struct({
  seeded: Schema.Literal(true),
})
export type OnboardingResult = typeof OnboardingResult.Type

export const defaultReaderState: ReaderState = {
  profile: null,
  reactions: [],
}
