import { type Paper, unknownAuthors } from "@/api/paper-schema"

/** Tags printed on one clipping; the slide gives them a single line. */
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
 * Lists the tags of a clipping: the topics it is filed under beyond the one
 * its kicker already prints, then the source's own keywords.
 * @param paper - Topics and source keywords.
 * @returns Distinct tags in print order, compared without regard to case.
 */
export function clippingTags(
  paper: Pick<Paper, "topics" | "tags">,
): ReadonlyArray<string> {
  const [kicker, ...filedUnder] = paper.topics
  const printed = new Set(kicker === undefined ? [] : [kicker.toLowerCase()])

  return [...filedUnder, ...paper.tags]
    .filter((tag) => {
      const key = tag.toLowerCase()
      if (printed.has(key)) {
        return false
      }
      printed.add(key)
      return true
    })
    .slice(0, maxClippingTags)
}
