import type { FeedItem } from "@/api/paper-schema"
import { buildFeedPage } from "@/features/papers/recommendation"
import { splitTrending } from "@/features/papers/trending"
import { describe, expect, it } from "vitest"

const feedItem = (
  id: string,
  score: number,
  citations = 0,
  year = 2026,
): FeedItem => ({
  paper: {
    id,
    title: `Paper ${id}`,
    authors: [`Author ${id}`],
    abstract: "An abstract.",
    summary: "An abstract.",
    year,
    venue: "Test Journal",
    establishedJournal: false,
    topics: ["Computer Science"],
    tags: [],
    access: "open",
    citations,
    readMinutes: 1,
    site: "OpenAlex",
    source: "openalex",
  },
  score,
  accessible: true,
  liked: false,
  bookmarked: false,
  hidden: false,
  exploration: false,
  again: false,
})

const ids = (items: ReadonlyArray<FeedItem>) =>
  items.map((item) => item.paper.id)

describe("trending lead", () => {
  it("leads with the rising works by citations per year and leaves the feed's order alone", () => {
    const edition = splitTrending(
      [
        feedItem("feed-a", 9),
        feedItem("classic", 3, 900, 2017),
        feedItem("feed-b", 2),
        feedItem("fresh", 1, 400, 2026),
      ],
      new Set(["classic", "fresh"]),
      new Map(),
      2026,
    )

    expect(ids(edition.lead)).toEqual(["fresh", "classic"])
    expect(ids(edition.rest)).toEqual(["feed-a", "feed-b"])
    expect(edition.rest.map((item) => item.score)).toEqual([9, 2])
  })

  it("fills a page from the lead before the feed, however the feed scores", () => {
    const edition = splitTrending(
      [
        feedItem("feed-a", 42),
        feedItem("uncited", 0),
        feedItem("feed-b", 7),
      ],
      new Set(["uncited"]),
      new Map(),
      2026,
    )
    const page = buildFeedPage(edition.rest, {
      requestedTopics: ["Computer Science"],
      placed: buildFeedPage(edition.lead, {
        requestedTopics: ["Computer Science"],
      }),
    })

    expect(ids(page)).toEqual(["uncited", "feed-a", "feed-b"])
  })

  it("puts a paper readers picked up this week in the lead, above an equally cited one", () => {
    const edition = splitTrending(
      [
        feedItem("feed-a", 9),
        feedItem("a-quiet", 1, 50),
        feedItem("b-read", 1, 50),
        feedItem("uncited-but-saved", 1),
      ],
      new Set(["a-quiet", "b-read"]),
      new Map([["b-read", 10], ["uncited-but-saved", 7]]),
      2026,
    )

    expect(ids(edition.lead)).toEqual([
      "b-read",
      "a-quiet",
      "uncited-but-saved",
    ])
    expect(ids(edition.rest)).toEqual(["feed-a"])
  })

  it("orders equal lead papers the same way on every request", () => {
    const items = [
      feedItem("b", 1, 7),
      feedItem("c", 1, 7),
      feedItem("a", 1, 7),
    ]
    const rising = new Set(["a", "b", "c"])

    expect(ids(splitTrending(items, rising, new Map(), 2026).lead))
      .toEqual(["a", "b", "c"])
    expect(
      ids(splitTrending([...items].reverse(), rising, new Map(), 2026).lead),
    )
      .toEqual(["a", "b", "c"])
  })
})
