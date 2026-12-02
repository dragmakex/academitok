import {
  type FeedSort,
  type Paper,
  type PaperSite,
  type Topic,
  type TopicFilter,
  unknownAuthors,
} from "@/api/paper-schema"
import { conceptTopics, matchedTopics } from "@/lib/research-topics"
import { createSourceGuard } from "@/lib/source-guard"

const baseUrl = "https://api.openalex.org/works"
const cacheTtlMs = 24 * 60 * 60 * 1_000
const catalogCache = new Map<
  string,
  {
    readonly expiresAt: number
    readonly promise: Promise<ReadonlyArray<Paper>>
  }
>()
let openAlexRequestQueue: Promise<void> = Promise.resolve()

const catalogGuard = createSourceGuard((milliseconds) =>
  new Promise((resolve) => {
    setTimeout(resolve, milliseconds)
  })
)

const topicSearchTerms: Record<TopicFilter, string> = {
  All: "research discovery scholarly paper",
  AI: "artificial intelligence machine learning",
  Biology: "biology genomics protein",
  Climate: "climate sustainability carbon",
  Education: "education learning pedagogy",
  Economics: "economics markets policy",
  Health: "health medicine clinical",
  Physics: "physics quantum materials",
  Psychology: "psychology cognition behavior",
  Robotics: "robotics autonomous systems",
  Anthropology: "anthropology",
  Archaeology: "archaeology",
  Astronomy: "astronomy",
  Chemistry: "chemistry",
  "Computer Science": "computer science",
  Ecology: "ecology",
  Engineering: "engineering",
  Geology: "geology",
  History: "historical research",
  Linguistics: "linguistics",
  Mathematics: "mathematics",
  Neuroscience: "neuroscience",
  Philosophy: "philosophy",
  "Political Science": "political science",
  Sociology: "sociology",
}

type OpenAlexLabel = {
  readonly display_name?: string | null
}

type OpenAlexAuthor = {
  readonly author?: OpenAlexLabel
}

type OpenAlexLocation = {
  readonly landing_page_url?: string | null
  readonly source?:
    | OpenAlexLabel & {
      /** `journal`, `repository`, `conference`, … */
      readonly type?: string | null
      /** Listed in the CWTS core set of international peer-reviewed sources. */
      readonly is_core?: boolean | null
    }
    | null
}

type OpenAlexWork = {
  readonly id?: string
  readonly doi?: string | null
  readonly title?: string
  readonly authorships?: ReadonlyArray<OpenAlexAuthor>
  readonly concepts?: ReadonlyArray<OpenAlexLabel>
  readonly keywords?: ReadonlyArray<OpenAlexLabel>
  readonly abstract_inverted_index?: Record<string, ReadonlyArray<number>>
  readonly publication_year?: number
  readonly primary_location?: OpenAlexLocation | null
  readonly best_oa_location?: OpenAlexLocation | null
  readonly open_access?: {
    readonly is_oa?: boolean
  }
  readonly cited_by_count?: number
}

type OpenAlexResponse = {
  readonly results?: ReadonlyArray<OpenAlexWork>
}

/**
 * Reconstructs an OpenAlex abstract.
 * @param index - Inverted word index.
 * @returns Ordered abstract text.
 */
export function indexToText(
  index: Record<string, ReadonlyArray<number>> | undefined,
): string {
  if (index === undefined) {
    return ""
  }

  return Object
    .entries(index)
    .flatMap(([word, positions]) =>
      positions.map((position) => ({ position, word }))
    )
    .sort((left, right) => left.position - right.position)
    .map((item) => item.word)
    .join(" ")
}

/**
 * Maps text onto research topics, falling back to the source concepts and then to
 * Education (SPEC §17.2).
 * @param title - Paper title.
 * @param abstract - Paper abstract.
 * @param concepts - Concept display names from the source.
 * @returns Matching topics, or the Education fallback.
 */
export function detectTopics(
  title: string,
  abstract: string,
  concepts: ReadonlyArray<string> = [],
): ReadonlyArray<Topic> {
  const matches = matchedTopics(title, abstract)
  if (matches.length > 0) {
    return matches
  }

  const conceptMatches = conceptTopics(concepts)
  return conceptMatches.length > 0 ? conceptMatches : ["Education"]
}

/**
 * Estimates reading time from the served text at 200 words per minute.
 * @param text - Abstract text.
 * @returns Whole minutes, 1 to 10.
 */
export function estimateReadMinutes(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length
  return Math.min(10, Math.max(1, Math.ceil(words / 200)))
}

/**
 * Identifies a metadata source.
 * @param url - Landing URL.
 * @returns Known source label.
 */
function inferSite(url: string | undefined): PaperSite {
  if (url === undefined) {
    return "OpenAlex"
  }

  if (url.includes("arxiv.org")) {
    return "arXiv"
  }
  if (url.includes("biorxiv.org")) {
    return "bioRxiv"
  }
  if (url.includes("pmc.ncbi.nlm.nih.gov")) {
    return "PubMed Central"
  }
  if (url.includes("openreview.net")) {
    return "OpenReview"
  }
  if (url.includes("hal.science")) {
    return "HAL"
  }

  return "OpenAlex"
}

/** Source keywords kept per paper; the slide prints one line of them. */
const maxSourceTags = 5

/**
 * Reads the usable display names of source entities.
 * @param labels - Authors, concepts or keywords as the source lists them.
 * @returns Trimmed, non-empty names in source order.
 */
function displayNames(
  labels: ReadonlyArray<OpenAlexLabel | undefined> | undefined,
): ReadonlyArray<string> {
  return (labels ?? []).flatMap((label) => {
    const name = label?.display_name?.trim() ?? ""
    return name.length > 0 ? [name] : []
  })
}

/**
 * Accepts a link only when it addresses one work. A host's front page
 * (`https://arxiv.org/`) is not a source for any paper.
 * @param url - Candidate link from the source record.
 * @returns The link, or nothing when it is absent, malformed or a bare host.
 */
function workUrl(url: string | null | undefined): string | undefined {
  if (typeof url !== "string" || !URL.canParse(url)) {
    return undefined
  }

  const { pathname, protocol, search } = new URL(url)
  const web = protocol === "https:" || protocol === "http:"
  return web && (pathname.length > 1 || search.length > 1) ? url : undefined
}

/**
 * Picks where "Read the paper" leads: the open copy first, then the DOI, the
 * publisher's landing page and finally the OpenAlex record itself.
 * @param work - Source work.
 * @returns The first link that addresses this work.
 */
function resolveSourceUrl(work: OpenAlexWork): string | undefined {
  return workUrl(work.best_oa_location?.landing_page_url)
    ?? workUrl(work.doi)
    ?? workUrl(work.primary_location?.landing_page_url)
    ?? workUrl(work.id)
}
/**
 * Converts an OpenAlex work.
 * @param work - Source work.
 * @returns Paper metadata or null when incomplete.
 */
function mapWorkToPaper(work: OpenAlexWork): Paper | null {
  const title = work.title?.trim() ?? ""
  const abstract = indexToText(work.abstract_inverted_index).trim()
  if (
    title.length === 0 || abstract.length === 0 || work
        .publication_year === undefined
  ) {
    return null
  }

  const authors = displayNames(
    work.authorships?.map((authorship) => authorship.author),
  )
    .slice(0, 6)
  const venue = work.primary_location?.source
  const externalUrl = resolveSourceUrl(work)

  return {
    id: work.id
      ?? `openalex-${title.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}`,
    title,
    authors: authors.length > 0 ? authors : [unknownAuthors],
    abstract,
    summary: abstract.length > 220 ? `${abstract.slice(0, 217)}...` : abstract,
    year: work.publication_year,
    venue: venue?.display_name?.trim() || "OpenAlex",
    establishedJournal: venue?.type === "journal" && venue.is_core === true,
    topics: [
      ...detectTopics(title, abstract, displayNames(work.concepts)),
    ],
    tags: [...new Set(displayNames(work.keywords))].slice(0, maxSourceTags),
    access: work.open_access?.is_oa === true ? "open" : "institution",
    citations: work.cited_by_count ?? 0,
    readMinutes: estimateReadMinutes(abstract),
    site: inferSite(externalUrl),
    source: "openalex",
    externalUrl,
  }
}

/** Jaccard similarity above which two titles are the same work. */
const titleCollapseThreshold = 0.9

/**
 * Normalises a title into lowercase alphanumeric tokens.
 * @param title - Paper title.
 * @returns The title's token set.
 */
function titleTokens(title: string): Set<string> {
  return new Set(title.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
}

/**
 * Jaccard similarity of two token sets.
 * @param left - First token set.
 * @param right - Second token set.
 * @returns Similarity, or 0 when either set is empty.
 */
function jaccard(left: Set<string>, right: Set<string>): number {
  if (left.size === 0 || right.size === 0) {
    return 0
  }
  let shared = 0
  for (const token of left) {
    if (right.has(token)) {
      shared += 1
    }
  }
  return shared / (left.size + right.size - shared)
}

/**
 * Collapses near-duplicate titles, keeping input order and the first of each group.
 * @param papers - Candidate papers.
 * @returns Deduplicated papers.
 */
export function collapseTitleDuplicates(
  papers: ReadonlyArray<Paper>,
): ReadonlyArray<Paper> {
  const kept: Array<Set<string>> = []
  return papers.filter((paper) => {
    const tokens = titleTokens(paper.title)
    if (
      kept.some((existing) =>
        jaccard(existing, tokens) > titleCollapseThreshold
      )
    ) {
      return false
    }
    kept.push(tokens)
    return true
  })
}

/** Works the feed can print: English research papers that carry an abstract. */
const printableWorks =
  "is_paratext:false,language:en,has_abstract:true,type:article|preprint"

/** Trending only considers works published inside this window. */
const trendingWindowMs = 365 * 24 * 60 * 60 * 1_000

type CatalogFetch = {
  readonly papers: ReadonlyArray<Paper>
  /** True when this call issued the upstream request instead of reusing one. */
  readonly fresh: boolean
}

/**
 * Fetches one bounded OpenAlex page while serializing requests to the host and
 * holding the retry schedule and circuit breaker from `sourceGuard`.
 * @param query - OpenAlex `search`, `sort` and `filter` parameters.
 * @param now - Boundary-supplied current time.
 * @returns Paper metadata.
 */
async function requestOpenAlexPapers(
  query: Readonly<Record<string, string>>,
  now: number,
): Promise<ReadonlyArray<Paper>> {
  const params = new URLSearchParams({ ...query, per_page: "50", page: "1" })
  const mailto = process.env.OPENALEX_MAILTO
  if (mailto !== undefined && mailto.length > 0) {
    params.set("mailto", mailto)
  }

  const request = openAlexRequestQueue.then(() =>
    catalogGuard.run(
      () =>
        fetch(`${baseUrl}?${params.toString()}`, {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(10_000),
        }),
      now,
    )
  )
  openAlexRequestQueue = request.then(
    () => undefined,
    () => undefined,
  )
  const response = await request
  const json = await response.json() as OpenAlexResponse

  return collapseTitleDuplicates(
    (json.results ?? [])
      .map(mapWorkToPaper)
      .filter((paper): paper is Paper => paper !== null),
  )
}

/**
 * Serves one catalog query from the 24-hour cache, fetching it when absent.
 * A failed request is forgotten so the next call retries.
 * @param key - Cache key for the query.
 * @param query - OpenAlex parameters.
 * @param now - Boundary-supplied current time.
 * @returns Papers, and whether this call fetched them.
 */
function fetchCatalog(
  key: string,
  query: Readonly<Record<string, string>>,
  now: number,
): Promise<CatalogFetch> {
  const cached = catalogCache.get(key)
  if (cached !== undefined && cached.expiresAt > now) {
    return cached.promise.then((papers) => ({ papers, fresh: false }))
  }

  const promise = requestOpenAlexPapers(query, now).catch(
    (error: unknown) => {
      catalogCache.delete(key)
      throw error
    },
  )
  catalogCache.set(key, { expiresAt: now + cacheTtlMs, promise })
  return promise.then((papers) => ({ papers, fresh: true }))
}

/**
 * Fetches cached OpenAlex metadata without concurrent requests to the host.
 * @param topic - Requested topic.
 * @param sort - Requested ordering.
 * @param now - Boundary-supplied current time.
 * @returns Paper metadata.
 */
export function fetchOpenAlexPapers(
  topic: TopicFilter,
  sort: FeedSort,
  now: number,
): Promise<ReadonlyArray<Paper>> {
  return fetchCatalog(
    `${topic}:${sort}`,
    {
      search: topicSearchTerms[topic],
      sort: sort === "citations"
        ? "cited_by_count:desc"
        : "publication_date:desc",
      filter: printableWorks,
    },
    now,
  )
    .then(({ papers }) => papers)
}

/**
 * Fetches the most-cited works published in the last twelve months, across
 * every field: what the literature itself is picking up right now.
 * @param now - Boundary-supplied current time.
 * @returns Papers by citation count, and whether this call fetched them.
 */
export function fetchTrendingPapers(now: number): Promise<CatalogFetch> {
  const since = new Date(now - trendingWindowMs).toISOString().slice(0, 10)
  return fetchCatalog(
    "trending",
    {
      sort: "cited_by_count:desc",
      filter: `${printableWorks},from_publication_date:${since}`,
    },
    now,
  )
}
