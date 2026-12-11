import {
  type Paper,
  type PaperSite,
  type TopicFilter,
  unknownAuthors,
  unknownVenue,
} from "@/api/paper-schema"
import { sanitizeTags } from "@/features/papers/labels"
import { subfieldTag, topicFilter, topicsOf } from "@/lib/openalex-taxonomy"
import { createSourceGuard } from "@/lib/source-guard"
import { type TopicSubfield, topicSubfields } from "@/lib/topic-subfields"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"

const baseUrl = "https://api.openalex.org/works"
const dayMs = 24 * 60 * 60 * 1_000

/**
 * Works per upstream page. A page is one request of roughly a second and a few
 * megabytes; a hundred papers keep a reader swiping for ten pages before the
 * catalog has to go deeper.
 */
const pageSize = 100

/** OpenAlex serves the first 10,000 results of a query to numbered paging. */
const lastPage = 10_000 / pageSize

/** The only fields of a work the catalog reads; everything else stays upstream. */
const workFields = [
  "id",
  "doi",
  "title",
  "authorships",
  "keywords",
  "abstract_inverted_index",
  "publication_year",
  "publication_date",
  "primary_location",
  "best_oa_location",
  "open_access",
  "cited_by_count",
  "primary_topic",
  "topics",
]
  .join(",")

/** Works the feed can print: English research papers that carry an abstract. */
export const printableWorks =
  "is_paratext:false,language:en,has_abstract:true,type:article|preprint"

/**
 * The orders a topic's works can be walked in. Each is a long, stable sequence
 * the catalog pages through, so a topic does not run out:
 * - `acclaimed`: the most-cited works of the last three years.
 * - `rising`: the most-cited works of the last twelve months, which is what
 *   the literature itself is picking up right now.
 * - `newest`: everything published up to today, newest first.
 * - `most-cited`: the most-cited works of all time.
 */
export type CatalogOrder = "acclaimed" | "rising" | "newest" | "most-cited"

const streams: Readonly<
  Record<CatalogOrder, {
    readonly sort: string
    /** Only works published this recently; all of them when absent. */
    readonly windowMs?: number
  }>
> = {
  acclaimed: { sort: "cited_by_count:desc", windowMs: 3 * 365 * dayMs },
  rising: { sort: "cited_by_count:desc", windowMs: 365 * dayMs },
  newest: { sort: "publication_date:desc" },
  "most-cited": { sort: "cited_by_count:desc" },
}

/**
 * Names the publication days a stream covers at a given moment. The pool
 * reads a stream back through the same days it was fetched for.
 * @param order - Stream order.
 * @param now - Current time.
 * @returns First day, when the stream has a window, and last day: today,
 * because the source lists works dated years ahead.
 */
export function streamDays(order: CatalogOrder, now: number): {
  readonly since: string | undefined
  readonly until: string
} {
  const { windowMs } = streams[order]
  return {
    since: windowMs === undefined
      ? undefined
      : new Date(now - windowMs).toISOString().slice(0, 10),
    until: new Date(now).toISOString().slice(0, 10),
  }
}

let openAlexRequestQueue: Promise<void> = Promise.resolve()

/**
 * Message of the warning logged each time the catalog's breaker opens. The
 * alert rule in `docs/guides/observability-setup.md` matches this exact text.
 */
export const catalogBreakerOpened = "catalog.breaker.opened"

/** The `source` annotation on that warning; one value per upstream source. */
export const catalogSource = "openalex"

/**
 * Services of the request the guard is running, loggers and span included.
 * Requests are serialized, so this is always the one whose failure can open
 * the breaker.
 */
let runningRequestContext: Context.Context<never> = Context.empty()

/**
 * The guard is promise code and has no fiber to log from, so the warning is
 * forked with the services of the fiber that asked for the page. That sends
 * it down the server's own loggers (OTLP to Loki, Sentry, the dev console)
 * under the `catalog.refresh` span, instead of a second logging path. Called
 * outside a fiber it falls back to Effect's default logger.
 */
const catalogGuard = createSourceGuard(
  (milliseconds) =>
    new Promise((resolve) => {
      setTimeout(resolve, milliseconds)
    }),
  (streak) => {
    Effect.runForkWith(runningRequestContext)(
      Effect.logWarning(catalogBreakerOpened).pipe(
        Effect.annotateLogs({ source: catalogSource, streak }),
      ),
    )
  },
)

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

/** One node of the work's place in the taxonomy: its subfield and field. */
type OpenAlexClassification = {
  readonly subfield?: {
    readonly id?: string | null
    readonly display_name?: string | null
  } | null
  readonly field?: { readonly id?: string | null } | null
}

type OpenAlexWork = {
  readonly id?: string
  readonly doi?: string | null
  readonly title?: string
  readonly authorships?: ReadonlyArray<OpenAlexAuthor>
  readonly keywords?: ReadonlyArray<OpenAlexLabel>
  readonly abstract_inverted_index?: Record<string, ReadonlyArray<number>>
  readonly publication_year?: number
  readonly publication_date?: string | null
  readonly primary_location?: OpenAlexLocation | null
  readonly best_oa_location?: OpenAlexLocation | null
  readonly open_access?: {
    readonly is_oa?: boolean
  }
  readonly cited_by_count?: number
  readonly primary_topic?: OpenAlexClassification | null
  readonly topics?: ReadonlyArray<OpenAlexClassification> | null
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
const maxSourceTags = 10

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
 * Fewest words an abstract may have. For some Science and Nature works the
 * source's abstract is the editor's one-sentence teaser ("Research is needed
 * to estimate how jobs may be affected." for "GPTs are GPTs"), which prints as
 * an all but empty clipping. A teaser is not an abstract; the shortest real
 * ones, such as a 30-word JAMA summary, clear this bar.
 */
export const minAbstractWords = 25

/**
 * Converts an OpenAlex work, filing it under the topics its own
 * classification names.
 * @param work - Source work.
 * @returns Paper metadata, or null when incomplete or its abstract is a
 * teaser.
 */
function mapWorkToPaper(work: OpenAlexWork): Paper | null {
  const title = work.title?.trim() ?? ""
  const abstract = indexToText(work.abstract_inverted_index).trim()
  if (
    title.length === 0
    || abstract.split(/\s+/).length < minAbstractWords
    || work.publication_year === undefined
  ) {
    return null
  }

  const named = displayNames(
    work.authorships?.map((authorship) => authorship.author),
  )
  // Six names at most. A longer byline keeps its last author, who in most
  // fields leads the group, in place of whoever happens to be listed sixth.
  const authors = named.length > 6
    ? [...named.slice(0, 5), ...named.slice(-1)]
    : named
  const venue = work.primary_location?.source
  const externalUrl = resolveSourceUrl(work)
  const publishedOn = work.publication_date ?? ""
  const keywords = sanitizeTags(displayNames(work.keywords))
  const subfield = subfieldTag(work.primary_topic)
  const hasSubfield = subfield !== undefined
    && keywords.some((tag) => tag.toLowerCase() === subfield.toLowerCase())
  const tags = subfield === undefined || hasSubfield
    ? keywords.slice(0, maxSourceTags)
    : [...keywords.slice(0, maxSourceTags - 1), subfield]

  return {
    id: work.id
      ?? `openalex-${title.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}`,
    title,
    authors: authors.length > 0 ? authors : [unknownAuthors],
    abstract,
    summary: abstract.length > 220 ? `${abstract.slice(0, 217)}...` : abstract,
    year: work.publication_year,
    publishedOn: /^\d{4}-\d{2}-\d{2}$/.test(publishedOn)
      ? publishedOn
      : undefined,
    venue: venue?.display_name?.trim() || unknownVenue,
    establishedJournal: venue?.type === "journal" && venue.is_core === true,
    topics: [...topicsOf(work.primary_topic, work.topics ?? [])],
    tags,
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

export type CatalogPage = {
  readonly papers: ReadonlyArray<Paper>
  /** True when the stream has no page after this one. */
  readonly exhausted: boolean
}

/**
 * Ensures a paper carries a specific required tag without duplicating case
 * variants or exceeding the per-paper tag cap.
 * @param paper - Mapped paper.
 * @param requiredTag - Specific non-topic tag to guarantee.
 * @returns Paper with `requiredTag` included in its tags.
 */
function withRequiredTag(paper: Paper, requiredTag: string): Paper {
  const key = requiredTag.toLowerCase()
  if (paper.tags.some((tag) => tag.toLowerCase() === key)) {
    return paper
  }
  return {
    ...paper,
    tags: [requiredTag, ...paper.tags].slice(0, maxSourceTags),
  }
}

/**
 * Fetches one bounded OpenAlex page for an arbitrary filter clause while
 * serializing requests to the host and holding the retry schedule and circuit
 * breaker from `sourceGuard`.
 * @param extraFilter - Optional OpenAlex taxonomy filter clause.
 * @param order - Which stream order to walk.
 * @param page - One-based page number.
 * @param now - Boundary-supplied current time.
 * @param requiredTag - Optional specific tag guaranteed on every mapped paper.
 * @returns The page's papers and whether the stream ends with it.
 */
async function requestOpenAlexFilterPage(
  extraFilter: string | undefined,
  order: CatalogOrder,
  page: number,
  now: number,
  requiredTag?: string,
): Promise<CatalogPage> {
  const { since, until } = streamDays(order, now)
  const params = new URLSearchParams({
    sort: streams[order].sort,
    filter: [
      printableWorks,
      `to_publication_date:${until}`,
      ...(since === undefined ? [] : [`from_publication_date:${since}`]),
      ...(extraFilter === undefined ? [] : [extraFilter]),
    ]
      .join(","),
    page: String(page),
    per_page: String(pageSize),
    select: workFields,
  })
  // Without a key every request shares one small daily budget with the whole
  // network address; a free key gives the deployment its own.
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

  const context = Fiber.getCurrent()?.context ?? Context.empty()
  const request = openAlexRequestQueue.then(() => {
    runningRequestContext = context
    return catalogGuard.run(
      () =>
        fetch(`${baseUrl}?${params.toString()}`, {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(10_000),
        }),
      now,
    )
  })
  openAlexRequestQueue = request.then(
    () => undefined,
    () => undefined,
  )
  const response = await request
  const works = (await response.json() as OpenAlexResponse).results ?? []
  const mapped = works
    .map(mapWorkToPaper)
    .filter((paper) => paper !== null)
    .map((paper) =>
      requiredTag === undefined ? paper : withRequiredTag(paper, requiredTag)
    )

  return {
    papers: collapseTitleDuplicates(mapped),
    exhausted: works.length < pageSize || page >= lastPage,
  }
}

/**
 * Fetches one bounded OpenAlex page for a navigation topic.
 * @param topic - Requested topic, or `All` for every field.
 * @param order - Which stream of the topic to walk.
 * @param page - One-based page number.
 * @param now - Boundary-supplied current time.
 * @returns The page's papers and whether the stream ends with it.
 */
function requestOpenAlexPage(
  topic: TopicFilter,
  order: CatalogOrder,
  page: number,
  now: number,
): Promise<CatalogPage> {
  return requestOpenAlexFilterPage(
    topic === "All" ? undefined : topicFilter(topic),
    order,
    page,
    now,
  )
}

/**
 * Fetches one page of papers for a curated sub-field from OpenAlex,
 * guaranteeing the sub-field's specific tag on every returned paper.
 * @param entry - Sub-field definition from `topicSubfields`.
 * @param order - Stream order (`acclaimed`, `rising`, `newest`, `most-cited`).
 * @param page - One-based page number; 1 is the head.
 * @param now - Boundary-supplied current time.
 * @returns The page's papers and whether the stream ends with it.
 */
export function fetchTopicSubfieldPage(
  entry: TopicSubfield,
  order: CatalogOrder,
  page: number,
  now: number,
): Promise<CatalogPage> {
  return requestOpenAlexFilterPage(entry.filter, order, page, now, entry.tag)
}

/** Fetcher function signature for a single curated sub-field. */
export type TopicSubfieldFetcher = (
  order: CatalogOrder,
  page: number,
  now: number,
) => Promise<CatalogPage>

/**
 * Named OpenAlex page fetchers for every curated sub-field across all 27
 * broad topics, keyed by sub-field id (e.g. `topicSubfieldFetchers.cybersecurity`,
 * `topicSubfieldFetchers.oncology`, `topicSubfieldFetchers.cosmology`).
 */
export const topicSubfieldFetchers: Readonly<
  Record<string, TopicSubfieldFetcher>
> = Object.fromEntries(
  topicSubfields.map((entry) => [
    entry.id,
    (order: CatalogOrder, page: number, now: number) =>
      fetchTopicSubfieldPage(entry, order, page, now),
  ]),
)

/** Requests already on the wire, so concurrent readers share one fetch. */
const pagesInFlight = new Map<string, Promise<CatalogPage>>()

/**
 * Fetches one page of a topic's stream. Nothing is cached here: the caller
 * stores the papers and how deep it has read, and asks again only to go deeper
 * or to refresh the head. Pages are numbered rather than walked by cursor
 * because numbered paging needs no API key; it reaches the first 10,000 works
 * of a stream.
 * @param topic - Requested topic, or `All` for every field.
 * @param order - Which stream of the topic to walk.
 * @param page - One-based page number; 1 is the head.
 * @param now - Boundary-supplied current time.
 * @returns The page's papers and whether the stream ends with it.
 */
export function fetchCatalogPage(
  topic: TopicFilter,
  order: CatalogOrder,
  page: number,
  now: number,
): Promise<CatalogPage> {
  const key = `${topic}\n${order}\n${page}`
  const flying = pagesInFlight.get(key)
  if (flying !== undefined) {
    return flying
  }

  const fetched = requestOpenAlexPage(topic, order, page, now).finally(() =>
    pagesInFlight.delete(key)
  )
  pagesInFlight.set(key, fetched)
  return fetched
}
