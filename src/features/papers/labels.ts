import { isTopicName, type Paper, unknownAuthors } from "@/api/paper-schema"

/** Tags printed on one paper; the slide gives them a single line. */
const maxClippingTags = 10

/**
 * Sets the line under a headline: who wrote the paper and when. Two authors
 * are both named; a longer list keeps the first two and "et al.".
 * @param paper - Authors in source order and the publication year.
 * @returns The byline, or the year alone when the source lists no authors.
 */
export function formatByline(paper: Pick<Paper, "authors" | "year">): string {
  const authors = paper.authors.filter((author) => author !== unknownAuthors)
  const [first, second] = authors
  if (first === undefined) {
    return `${paper.year}`
  }

  const names = second === undefined
    ? first
    : authors.length === 2
    ? `${first} and ${second}`
    : `${first}, ${second} et al.`
  return `${names} · ${paper.year}`
}

/**
 * Normalizes a list of paper tags: trims whitespace, drops blanks and broad
 * navigation topic names, removes case-variant duplicates while preserving
 * first-seen casing, and optionally bounds the result.
 * @param tags - Candidate tag strings.
 * @param limit - Maximum number of tags to return, when bounded.
 * @returns Clean, specific tags in input order.
 */
export function sanitizeTags(
  tags: ReadonlyArray<string>,
  limit?: number,
): ReadonlyArray<string> {
  const seen = new Set<string>()
  const clean: Array<string> = []
  for (const raw of tags) {
    const tag = raw.trim()
    if (tag.length === 0 || isTopicName(tag)) {
      continue
    }
    const key = tag.toLowerCase()
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    clean.push(tag)
    if (limit !== undefined && clean.length >= limit) {
      break
    }
  }
  return clean
}

/**
 * Combines several tag lists into one deduplicated sequence, keeping earlier
 * lists first and excluding every broad topic name.
 * @param groups - Ordered tag groups (for example active tags then suggestions).
 * @returns Distinct specific tags in print order.
 */
export function mergeTagChoices(
  groups: ReadonlyArray<ReadonlyArray<string>>,
): ReadonlyArray<string> {
  return sanitizeTags(groups.flat())
}

/**
 * Lists the specific tags printed on one paper. Topics stay on the topic
 * dimension (kicker and Topics filter) and never appear as tag pills.
 * @param paper - Paper tags.
 * @returns Distinct specific tags in print order, compared without case.
 */
export function clippingTags(
  paper: Pick<Paper, "tags">,
): ReadonlyArray<string> {
  return sanitizeTags(paper.tags, maxClippingTags)
}
