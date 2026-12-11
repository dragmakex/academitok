import {
  type FeedItem,
  type Paper,
  type ReaderState,
  unknownAuthors,
  unknownVenue,
} from "@/api/paper-schema"
import { curatedPapers } from "@/data/papers"
import {
  buildFeedItems,
  buildFeedPage,
  decodeFeedCursor,
  deriveReaderTaste,
  encodeFeedCursor,
  everyPaper,
  followedTopics,
  hiddenPaperIds,
  markedPaperIds,
  savedPaperIds,
  sequencePaperIds,
  spreadAcrossTopics,
  viewedPaperIds,
} from "@/features/papers/recommendation"
import * as EffectArray from "effect/Array"
import { describe, expect, it } from "vitest"

const now = Date.UTC(2026, 5, 1)

const baseState: ReaderState = {
  profile: {
    name: "Ada",
    institution: "MIT",
    interests: ["Computer Science", "Health"],
  },
  reactions: [],
}

const stranger: ReaderState = { profile: null, reactions: [] }

const paperFixture = (
  id: string,
  abstract: string,
  overrides: Partial<Paper> = {},
): Paper => ({
  id,
  title: `Paper ${id}`,
  authors: [`Author ${id}`],
  abstract,
  summary: abstract,
  year: 2024,
  venue: `Journal ${id}`,
  establishedJournal: false,
  topics: ["Computer Science"],
  tags: [],
  access: "open",
  citations: 0,
  readMinutes: 5,
  site: "OpenAlex",
  source: "curated",
  ...overrides,
})

type Reaction = ReaderState["reactions"][number]

const did = (
  paperId: string,
  kind: Reaction["kind"],
  extra: Partial<Reaction> = {},
): Reaction => ({ paperId, kind, active: true, timestamp: now, ...extra })

// Scores candidates for a reader whose history is a separate set of papers.
const scoresFor = (
  reactions: ReadonlyArray<Reaction>,
  candidates: ReadonlyArray<Paper>,
  history: ReadonlyArray<Paper>,
  profile: ReaderState["profile"] = null,
) =>
  new Map(
    buildFeedItems(
      { profile, reactions: [...reactions] },
      candidates,
      everyPaper,
      "recommended",
      history,
      now,
    )
      .map((item) => [item.paper.id, item.score] as const),
  )

const feedItem = (
  id: string,
  topic: Paper["topics"][number] | undefined,
  score: number,
  overrides: Partial<Paper> = {},
): FeedItem => ({
  paper: paperFixture(id, `abstract ${id}`, {
    topics: topic === undefined ? [] : [topic],
    ...overrides,
  }),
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

describe("personalised retrieval taste", () => {
  it("learns bounded positive content and meaningful authors", () => {
    const liked = paperFixture(
      "liked",
      "quantum quantum lattice lattice spectroscopy alpha beta gamma delta epsilon zeta eta theta",
      {
        authors: [
          unknownAuthors,
          ...EffectArray.makeBy(12, (index) => `Researcher ${index}`),
        ],
      },
    )
    const skipped = paperFixture("skipped", "background background background")
    const taste = deriveReaderTaste(
      {
        profile: null,
        reactions: [did(liked.id, "like"), did(skipped.id, "view")],
      },
      [liked, skipped],
      now,
    )
    expect(taste.terms).toContain("quantum")
    expect(taste.terms).toContain("lattice")
    expect(taste.terms).not.toContain("background")
    expect(taste.terms.length).toBeLessThanOrEqual(8)
    expect(taste.authors.length).toBeLessThanOrEqual(8)
    expect(taste.authors).not.toContain(unknownAuthors)
    expect(taste.authors).toContain("Researcher 0")
  })

  it.each(["view", "hide", "onboard-reject"] as const)(
    "%s alone cannot become positive taste",
    (kind) => {
      const paper = paperFixture("negative", "quantum lattice")
      expect(
        deriveReaderTaste({ profile: null, reactions: [did(paper.id, kind)] }, [
          paper,
        ], now),
      )
        .toEqual({ terms: [], authors: [] })
    },
  )

  it("subtracts negative evidence instead of learning its exclusive terms", () => {
    const liked = paperFixture("liked", "shared quantum lattice")
    const hidden = paperFixture("hidden", "shared pollution pollution")
    const taste = deriveReaderTaste(
      {
        profile: null,
        reactions: [did(liked.id, "like"), did(hidden.id, "hide")],
      },
      [liked, hidden],
      now,
    )
    expect(taste.terms).toContain("quantum")
    expect(taste.terms).not.toContain("pollution")
    expect(taste.authors).toEqual(liked.authors)
  })

  it("uses the existing punctuation-safe tokenizer and ignores absent history", () => {
    const paper = paperFixture(
      "punctuation",
      "Quantum's (lattice): 'spectroscopy' & recovery!",
    )
    const state = { profile: null, reactions: [did(paper.id, "like")] }
    expect(deriveReaderTaste(state, [paper], now).terms).toEqual([
      "lattice",
      "quantum",
      "recovery",
      "s",
      "spectroscopy",
    ])
    expect(deriveReaderTaste(state, [], now)).toEqual({
      terms: [],
      authors: [],
    })
    expect(deriveReaderTaste(stranger, [paper], now)).toEqual({
      terms: [],
      authors: [],
    })
  })
})

describe("value model", () => {
  it.each(["like", "bookmark"] as const)(
    "ranks abstracts similar to %sd content above unrelated abstracts",
    (kind) => {
      const papers = [
        paperFixture("source", "neural networks learn image representations"),
        paperFixture("similar", "neural networks learn visual representations"),
        paperFixture("unrelated", "ocean currents alter coastal sediment"),
      ]
      const ranked = ids(buildFeedItems(
        { profile: null, reactions: [did("source", kind)] },
        papers,
        everyPaper,
        "recommended",
      ))

      expect(ranked.indexOf("similar")).toBeLessThan(
        ranked.indexOf("unrelated"),
      )
    },
  )

  it("learns from onboarding keeps and never shows a rejected clipping", () => {
    const papers = [
      paperFixture("kept", "neural networks learn image representations"),
      paperFixture("similar", "neural networks learn visual representations"),
      paperFixture("unrelated", "ocean currents alter coastal sediment", {
        topics: ["Climate"],
      }),
      paperFixture("rejected", "neural networks classify images"),
    ]
    const ranked = ids(buildFeedItems(
      {
        profile: { name: "Guest Reader", institution: "Guest", interests: [] },
        reactions: [
          did("kept", "onboard-keep"),
          did("rejected", "onboard-reject"),
        ],
      },
      papers,
      everyPaper,
      "recommended",
    ))

    expect(ranked.indexOf("similar")).toBeLessThan(ranked.indexOf("unrelated"))
    expect(ranked).not.toContain("rejected")
  })

  it("prices an unkept onboarding card as passed over, not as a dismissal", () => {
    const shown = paperFixture("shown", "seen one")
    const neighbour = [paperFixture("neighbour", "fresh one")]
    const scoreAfter = (kind: "onboard-reject" | "hide") =>
      scoresFor([did("shown", kind)], neighbour, [shown]).get("neighbour") ?? 0
    const untouched = scoresFor([], neighbour, []).get("neighbour") ?? 0

    expect(scoreAfter("onboard-reject")).toBeGreaterThan(scoreAfter("hide"))
    expect(scoreAfter("onboard-reject")).toBeLessThan(untouched)
  })

  it("predicts more for a new paper by an author the reader keeps liking", () => {
    const shared = { authors: ["Shared Author"] }
    const scores = scoresFor(
      [did("source-left", "like"), did("source-right", "like")],
      [
        paperFixture("later", "shared neutral abstract", shared),
        paperFixture("unrelated", "shared neutral abstract"),
      ],
      [
        paperFixture("source-left", "shared neutral abstract", shared),
        paperFixture("source-right", "shared neutral abstract", shared),
      ],
    )

    expect(scores.get("later")).toBeGreaterThan(scores.get("unrelated") ?? 0)
  })

  it("does not take a missing byline or venue for a shared one", () => {
    const unsigned = { authors: [unknownAuthors], venue: unknownVenue }
    // Nothing links the liked paper to either candidate but the placeholders.
    const scores = scoresFor(
      [did("liked", "view"), did("liked", "like")],
      [
        paperFixture("also-unsigned", "basalt strata", {
          ...unsigned,
          topics: ["Geology"],
        }),
        paperFixture("signed", "granite fault", { topics: ["Geology"] }),
      ],
      [
        paperFixture("liked", "quantum lattice", {
          ...unsigned,
          topics: ["Physics"],
        }),
      ],
    )

    expect(scores.get("also-unsigned")).toBeCloseTo(scores.get("signed") ?? 0)
  })

  it("rates recency by a paper's age, the same in whatever year it is read", () => {
    const scoreOf = (year: number, readIn: number) =>
      buildFeedItems(
        stranger,
        [paperFixture("paper", "an abstract", { year })],
        everyPaper,
        "recommended",
        [],
        Date.UTC(readIn, 5, 1),
      )[0]
        ?.score ?? 0

    expect(scoreOf(2030, 2030)).toBeCloseTo(scoreOf(2026, 2026))
    expect(scoreOf(2021, 2026)).toBeLessThan(scoreOf(2026, 2026))
    // Past the window a paper has no recency left to lose.
    expect(scoreOf(2015, 2026)).toBeCloseTo(scoreOf(2021, 2026))
  })

  it("prices a propensity, not a count", () => {
    // Physics was shown fifty times and liked twice; Biology was shown twice
    // and liked twice. Summing likes would call them equal.
    const shown = EffectArray.makeBy(
      48,
      (index) =>
        paperFixture(`physics-seen-${index}`, `seen ${index}`, {
          topics: ["Physics"],
        }),
    )
    const liked = [
      paperFixture("physics-liked-0", "liked a", { topics: ["Physics"] }),
      paperFixture("physics-liked-1", "liked b", { topics: ["Physics"] }),
      paperFixture("biology-liked-0", "liked c", { topics: ["Biology"] }),
      paperFixture("biology-liked-1", "liked d", { topics: ["Biology"] }),
    ]
    const scores = scoresFor(
      [
        ...shown.map((paper) => did(paper.id, "view")),
        ...liked.flatMap((paper) => [
          did(paper.id, "view"),
          did(paper.id, "like"),
        ]),
      ],
      [
        paperFixture("physics-next", "fresh one", { topics: ["Physics"] }),
        paperFixture("biology-next", "fresh two", { topics: ["Biology"] }),
      ],
      [...shown, ...liked],
    )

    expect(scores.get("biology-next")).toBeGreaterThan(
      scores.get("physics-next") ?? 0,
    )
  })

  it("reads time spent as interest and a flick past as its absence", () => {
    const candidates = [
      paperFixture("like-read", "fresh one", { topics: ["Physics"] }),
      paperFixture("like-skipped", "fresh two", { topics: ["Biology"] }),
      paperFixture("untouched", "fresh three", { topics: ["Geology"] }),
    ]
    const scores = scoresFor(
      [
        did("read", "view"),
        did("read", "dwell", { dwellMs: 25_000 }),
        did("skipped", "view"),
        did("skipped", "dwell", { dwellMs: 600 }),
      ],
      candidates,
      [
        paperFixture("read", "seen one", { topics: ["Physics"] }),
        paperFixture("skipped", "seen two", { topics: ["Biology"] }),
      ],
    )

    expect(scores.get("like-read")).toBeGreaterThan(
      scores.get("untouched") ?? 0,
    )
    expect(scores.get("like-skipped")).toBeLessThan(
      scores.get("untouched") ?? 0,
    )
  })

  it("rewards a long read more than a brief skip", () => {
    const target = paperFixture("target", "an abstract")
    const scoreAfter = (dwellMs: number) =>
      scoresFor([did("target", "dwell", { dwellMs })], [target], [target])
        .get("target") ?? 0

    expect(scoreAfter(12_000)).toBeGreaterThan(scoreAfter(800))
  })

  it("ranks a read at the source above a like, and a slide left open below one", () => {
    const candidates = [
      paperFixture("like-idle", "fresh one", { topics: ["Physics"] }),
      paperFixture("like-liked", "fresh two", { topics: ["Biology"] }),
      paperFixture("like-read", "fresh three", { topics: ["Geology"] }),
    ]
    const scores = scoresFor(
      [
        did("idle", "view"),
        did("idle", "dwell", { dwellMs: 5 * 60_000 }),
        did("liked", "view"),
        did("liked", "like"),
        did("read", "view"),
        did("read", "open-site"),
        did("read", "read-through", { dwellMs: 5 * 60_000 }),
      ],
      candidates,
      [
        paperFixture("idle", "seen one", { topics: ["Physics"] }),
        paperFixture("liked", "seen two", { topics: ["Biology"] }),
        paperFixture("read", "seen three", { topics: ["Geology"] }),
      ],
    )

    expect(scores.get("like-idle")).toBeLessThan(scores.get("like-liked") ?? 0)
    expect(scores.get("like-read")).toBeGreaterThan(
      scores.get("like-liked") ?? 0,
    )
  })

  it("lets a dismissal temper its topic, and several sink it, without a negative score", () => {
    const candidates = [
      paperFixture("neighbour", "fresh one"),
      paperFixture("elsewhere", "fresh two", { topics: ["Physics"] }),
    ]
    const dismissed = EffectArray.makeBy(
      3,
      (index) => paperFixture(`dismissed-${index}`, `seen ${index}`),
    )
    const after = (count: number) =>
      scoresFor(
        dismissed.slice(0, count).map((paper) => did(paper.id, "hide")),
        candidates,
        dismissed,
      )
    const [before, once, thrice] = [after(0), after(1), after(3)]

    // One hide lowers the topic but leaves it above the squeezed range.
    expect(once.get("neighbour")).toBeLessThan(before.get("neighbour") ?? 0)
    expect(once.get("neighbour")).toBeGreaterThan(0.1)
    // Three sink it under everything else, in order, still above zero.
    expect(thrice.get("neighbour")).toBeLessThan(thrice.get("elsewhere") ?? 0)
    expect(thrice.get("neighbour")).toBeGreaterThan(0)
    expect(thrice.get("neighbour")).toBeLessThan(0.001)
  })

  it("discounts papers outside the topics a reader chose by a quarter", () => {
    const scores = scoresFor(
      [],
      [
        paperFixture("chosen", "fresh one"),
        paperFixture("outside", "fresh two", { topics: ["Physics"] }),
        paperFixture("filed-under", "fresh three", {
          topics: ["Physics", "Computer Science"],
        }),
      ],
      [],
      { name: "Ada", institution: "Guest", interests: ["Computer Science"] },
    )

    expect((scores.get("outside") ?? 0) / (scores.get("chosen") ?? 1))
      .toBeCloseTo(0.75)
    expect(scores.get("filed-under")).toBeCloseTo(scores.get("chosen") ?? 0)
  })

  it("discounts papers outside the topics a reader's engagement points to", () => {
    const liked = paperFixture("liked", "quantum lattice", {
      topics: ["Physics"],
    })
    const outside = paperFixture("outside", "basalt strata", {
      topics: ["Geology"],
    })
    // Nothing links the two papers, so only the discount can part the scores.
    const forStranger = scoresFor([], [outside], [])
    const forPhysicist = scoresFor(
      [did("liked", "view"), did("liked", "like")],
      [outside],
      [liked],
    )

    expect(
      (forPhysicist.get("outside") ?? 0) / (forStranger.get("outside") ?? 1),
    )
      .toBeCloseTo(0.75)
  })

  it("attenuates an author's later papers so one group cannot hold the top", () => {
    const prolific = { authors: ["Prolific Author", "A Colleague"] }
    const ranked = ids(buildFeedItems(
      stranger,
      [
        paperFixture("first", "one", { ...prolific, citations: 100 }),
        paperFixture("second", "two", { ...prolific, citations: 90 }),
        paperFixture("third", "three", { ...prolific, citations: 80 }),
        paperFixture("other", "four", { citations: 70 }),
      ],
      everyPaper,
      "recommended",
    ))

    expect(ranked).toEqual(["first", "other", "second", "third"])
  })

  it("breaks score ties by paper id so equal pools rank identically", () => {
    const papers = [
      paperFixture("c-tie", "same abstract", { venue: "One" }),
      paperFixture("a-tie", "same abstract", { venue: "One" }),
      paperFixture("b-tie", "same abstract", { venue: "One" }),
    ]

    expect(ids(buildFeedItems(stranger, papers, everyPaper, "recommended")))
      .toEqual(["a-tie", "b-tie", "c-tie"])
  })
})

describe("feed filters and orders", () => {
  it("never resurfaces hidden papers in another ordering", () => {
    const target = curatedPapers[0]
    if (target === undefined) {
      throw new Error("missing curated paper fixture")
    }
    const state = { ...baseState, reactions: [did(target.id, "hide")] }

    for (const sort of ["recommended", "latest", "citations"] as const) {
      expect(ids(buildFeedItems(state, curatedPapers, everyPaper, sort)))
        .not
        .toContain(target.id)
    }
    expect([...hiddenPaperIds(state)]).toEqual([target.id])
  })

  it("counts a paper as marked while a like, a save, a hide or a rejection stands", () => {
    const state = {
      ...baseState,
      reactions: [
        did("liked", "like"),
        did("saved", "bookmark"),
        did("hidden", "hide"),
        did("unkept", "onboard-reject"),
        // Newest first: a like since taken back.
        did("regretted", "like", { active: false }),
        did("regretted", "like", { timestamp: now - 1 }),
        // Neither a kept pick nor an open keeps a paper from being offered.
        did("kept", "onboard-keep"),
        did("opened", "open-site"),
      ],
    }

    expect([...markedPaperIds(state)].sort()).toEqual([
      "hidden",
      "liked",
      "saved",
      "unkept",
    ])
  })

  it("uses the newest toggle event as the current state", () => {
    const target = curatedPapers[0]
    if (target === undefined) {
      throw new Error("missing curated paper fixture")
    }

    const items = buildFeedItems(
      {
        ...baseState,
        reactions: [
          did(target.id, "hide", { active: false }),
          did(target.id, "hide", { timestamp: now - 1 }),
        ],
      },
      curatedPapers,
      everyPaper,
      "recommended",
    )

    expect(ids(items)).toContain(target.id)
  })

  it("files a paper under its first topic only", () => {
    const papers = [
      paperFixture("health-first", "one", {
        topics: ["Health", "Computer Science"],
      }),
      paperFixture("ai-first", "two", {
        topics: ["Computer Science", "Health"],
      }),
      paperFixture("unfiled", "three", { topics: [] }),
    ]

    expect(ids(buildFeedItems(
      stranger,
      papers,
      { ...everyPaper, topics: ["Health"] },
      "recommended",
    )))
      .toEqual(["health-first"])
    expect(ids(buildFeedItems(stranger, papers, everyPaper, "recommended")))
      .toHaveLength(3)
  })

  it("holds papers filed under any chosen topic that carry any chosen keyword", () => {
    const papers = [
      paperFixture("ai-tagged", "one", {
        topics: ["Computer Science"],
        tags: ["Large Language Models"],
      }),
      paperFixture("health-tagged", "two", {
        topics: ["Health", "Computer Science"],
        tags: ["clinical trials", "large language models"],
      }),
      paperFixture("ai-untagged", "three", {
        topics: ["Computer Science"],
        tags: ["vision"],
      }),
      paperFixture("physics-tagged", "four", {
        topics: ["Physics"],
        tags: ["large language models"],
      }),
    ]
    const deck = (topics: ReadonlyArray<"Computer Science" | "Health">) =>
      ids(buildFeedItems(
        stranger,
        papers,
        {
          ...everyPaper,
          topics,
          tags: ["LARGE language models", "Clinical Trials"],
        },
        "citations",
      ))

    expect(new Set(deck(["Computer Science", "Health"])))
      .toEqual(new Set(["ai-tagged", "health-tagged"]))
    expect(new Set(deck([])))
      .toEqual(new Set(["ai-tagged", "health-tagged", "physics-tagged"]))
    expect(ids(buildFeedItems(
      stranger,
      papers,
      { ...everyPaper, topics: ["Computer Science", "Physics"] },
      "citations",
    )))
      .toHaveLength(3)
  })

  it("leaves out papers filed under a hidden topic or outside the years", () => {
    const papers = [
      paperFixture("ai-2019", "one", {
        topics: ["Computer Science"],
        year: 2019,
      }),
      paperFixture("ai-2022", "two", {
        topics: ["Computer Science"],
        year: 2022,
      }),
      paperFixture("physics-2020", "three", {
        topics: ["Physics", "Computer Science"],
        year: 2020,
      }),
      paperFixture("health-2025", "four", { topics: ["Health"], year: 2025 }),
    ]
    const deck = (filter: Partial<typeof everyPaper>) =>
      new Set(ids(buildFeedItems(
        stranger,
        papers,
        { ...everyPaper, ...filter },
        "citations",
      )))

    expect(deck({ excludedTopics: ["Physics"] }))
      .toEqual(new Set(["ai-2019", "ai-2022", "health-2025"]))
    expect(deck({ fromYear: 2020, toYear: 2022 }))
      .toEqual(new Set(["ai-2022", "physics-2020"]))
    expect(deck({ fromYear: 2022 }))
      .toEqual(new Set(["ai-2022", "health-2025"]))
    expect(deck({ toYear: 2019 })).toEqual(new Set(["ai-2019"]))
    expect(
      deck({
        topics: ["Computer Science"],
        excludedTopics: ["Computer Science"],
      }),
    )
      .toEqual(new Set())
  })

  it("honours the latest and most-cited orders through a page", () => {
    const papers = [
      paperFixture("new-quiet", "one", {
        year: 2026,
        citations: 1,
        topics: ["Computer Science"],
      }),
      paperFixture("old-loud", "two", {
        year: 2025,
        citations: 500,
        topics: ["Physics"],
      }),
      paperFixture("new-loud", "three", {
        year: 2026,
        citations: 50,
        topics: ["Biology"],
      }),
    ]
    const paged = (sort: "latest" | "citations") =>
      ids(buildFeedPage(buildFeedItems(stranger, papers, everyPaper, sort), {
        ordered: true,
      }))

    expect(paged("latest")).toEqual(["new-loud", "new-quiet", "old-loud"])
    expect(paged("citations")).toEqual(["old-loud", "new-loud", "new-quiet"])
  })

  it("lists saved papers newest first and forgets unsaved ones", () => {
    const saved = savedPaperIds({
      ...baseState,
      reactions: [
        { paperId: "paper-1", kind: "bookmark", active: false, timestamp: 40 },
        { paperId: "paper-2", kind: "bookmark", active: true, timestamp: 30 },
        { paperId: "paper-3", kind: "bookmark", active: true, timestamp: 20 },
        { paperId: "paper-1", kind: "bookmark", active: true, timestamp: 10 },
      ],
    })

    expect(saved).toEqual(["paper-2", "paper-3"])
  })

  it("counts every paper a reader has viewed, however long ago", () => {
    const day = 86_400_000
    const viewed = viewedPaperIds({
      profile: null,
      reactions: [
        did("three-days", "view", { timestamp: now - 3 * day }),
        did("fifty-days", "view", { timestamp: now - 50 * day }),
        did("liked", "like"),
      ],
    })

    expect([...viewed]).toEqual(["three-days", "fifty-days"])
  })
})

describe("reader hydration", () => {
  it("reads the action sequence newest first, each paper once", () => {
    expect(sequencePaperIds({
      profile: null,
      reactions: [
        did("c", "like"),
        did("b", "view"),
        did("c", "view"),
        did("a", "view"),
      ],
    }))
      .toEqual(["c", "b", "a"])
  })

  it("keeps what a reader liked in the model however much they scroll past afterwards", () => {
    const flicked = EffectArray.makeBy(
      300,
      (index) =>
        paperFixture(`flicked-${index}`, `seen ${index}`, {
          topics: ["Biology"],
        }),
    )
    const liked = paperFixture("liked", "seen liked", { topics: ["Physics"] })
    // Newest first: three hundred papers flicked past since the like.
    const reactions = [
      ...flicked.flatMap((paper) => [
        did(paper.id, "view"),
        did(paper.id, "dwell", { dwellMs: 600 }),
      ]),
      did("liked", "view"),
      did("liked", "like"),
    ]

    const sequence = sequencePaperIds({ profile: null, reactions })
    expect(sequence).toContain("liked")
    // The views are bounded on their own: the oldest flick has left the model.
    expect(sequence).not.toContain("flicked-299")

    const scores = scoresFor(
      reactions,
      [
        paperFixture("like-liked", "fresh one", { topics: ["Physics"] }),
        paperFixture("untouched", "fresh two", { topics: ["Geology"] }),
      ],
      [...flicked, liked],
    )
    expect(scores.get("like-liked")).toBeGreaterThan(
      scores.get("untouched") ?? 0,
    )
  })

  it("follows the topics a reader chose, then the ones they engage with", () => {
    const history = [
      paperFixture("liked", "one", { topics: ["Physics", "Mathematics"] }),
      paperFixture("read", "two", { topics: ["Biology"] }),
      paperFixture("glanced", "three", { topics: ["Chemistry"] }),
      paperFixture("hidden", "four", { topics: ["Geology"] }),
    ]
    const followed = followedTopics(
      {
        profile: { name: "Ada", institution: "Guest", interests: ["Health"] },
        reactions: [
          did("liked", "like"),
          did("read", "dwell", { dwellMs: 30_000 }),
          did("glanced", "view"),
          did("hidden", "hide"),
        ],
      },
      history,
      now,
    )

    expect(followed).toEqual(["Health", "Physics", "Biology"])
    expect(followedTopics(stranger, history, now)).toEqual([])
  })

  it("carries served papers in a cursor and reads a bad cursor as empty", () => {
    const served = EffectArray.makeBy(130, (index) => `paper-${index}`)
    const carried = decodeFeedCursor(encodeFeedCursor(served))

    // The cursor is bounded: it carries the latest hundred.
    expect(carried).toEqual(served.slice(-100))
    expect(decodeFeedCursor(encodeFeedCursor([]))).toEqual([])
    expect(decodeFeedCursor(null)).toEqual([])
    expect(decodeFeedCursor("%E0%A4%A")).toEqual([])
    expect(decodeFeedCursor(encodeURIComponent("{\"ids\":3}"))).toEqual([])
    expect(decodeFeedCursor(encodeURIComponent("[\"a\",7,\"b\"]")))
      .toEqual(["a", "b"])
  })
})

describe("page selection", () => {
  it("demotes a near-duplicate that raw score ranks ahead", () => {
    const candidates: ReadonlyArray<
      readonly [string, string, Paper["topics"][number], number]
    > = [
      [
        "leader",
        "neural networks classify medical images",
        "Computer Science",
        10,
      ],
      [
        "near",
        "neural networks classify medical images",
        "Computer Science",
        9.9,
      ],
      ["diverse", "ocean currents reshape coastal sediment", "Health", 9.8],
      ["explore", "forest fungi exchange soil nutrients", "Climate", 2],
      ["filler-left", "protein folding under pressure", "Biology", 1],
      ["filler-right", "quantum states in new materials", "Physics", 0.5],
    ]
    const ranked = candidates.map(([id, abstract, topic, score]) => ({
      ...feedItem(id, topic, score),
      paper: paperFixture(id, abstract, { topics: [topic] }),
    }))

    const page = ids(buildFeedPage(ranked, { limit: 4 }))

    expect(page.indexOf("diverse")).toBeLessThan(page.indexOf("near"))
  })

  it("does not take papers with no listed authors for one author's", () => {
    const unsigned = { authors: [unknownAuthors] }
    const page = buildFeedPage(
      [
        feedItem("first", "Computer Science", 3, unsigned),
        feedItem("second", "Health", 2, unsigned),
        feedItem("third", "Climate", 1, unsigned),
      ],
      { limit: 3 },
    )

    expect(ids(page).sort()).toEqual(["first", "second", "third"])
  })

  it("pages without topic monopolies or repeated authors, with one exploration", () => {
    const ranked = buildFeedItems(
      baseState,
      curatedPapers,
      everyPaper,
      "recommended",
    )
    const first = buildFeedPage(ranked, { limit: 5 })
    const topicCounts = new Map<string, number>()
    for (const item of first) {
      const topic = item.paper.topics[0] ?? ""
      topicCounts.set(topic, (topicCounts.get(topic) ?? 0) + 1)
    }
    const authors = first.flatMap((item) => item.paper.authors)

    expect(first).toHaveLength(5)
    expect([...topicCounts.values()].every((count) => count <= 2)).toBe(true)
    expect(new Set(authors).size).toBe(authors.length)
    expect(first.filter((item) => item.exploration)).toHaveLength(1)
  })

  it("caps unfiled papers like any topic", () => {
    const page = buildFeedPage([
      feedItem("unfiled-0", undefined, 10),
      feedItem("unfiled-1", undefined, 9),
      feedItem("unfiled-2", undefined, 8),
      feedItem("filed", "Computer Science", 1),
    ])

    expect(ids(page).filter((id) => id.startsWith("unfiled")))
      .toHaveLength(2)
  })

  it("exempts the requested topic from the per-topic cap on topic feeds", () => {
    const items = EffectArray.makeBy(
      5,
      (index) => feedItem(`physics-${index}`, "Physics", 10 - index),
    )

    expect(buildFeedPage(items, { requestedTopics: ["Physics"] }))
      .toHaveLength(5)
  })

  it("refills an exhausted page from the top 3% of ranked repeats", () => {
    const fresh = [
      feedItem("fresh-0", "Computer Science", 10),
      feedItem("fresh-1", "Computer Science", 9),
      feedItem("fresh-2", "Physics", 8),
      feedItem("fresh-3", "Physics", 7),
      feedItem("fresh-4", "Biology", 6),
      feedItem("fresh-5", "Biology", 5),
    ]
    const repeats = [
      feedItem("repeat-0", "Health", 4),
      feedItem("repeat-1", "Health", 3),
      feedItem("repeat-2", "Economics", 2),
      feedItem("repeat-3", "Economics", 1),
      feedItem("repeat-4", "Psychology", 1),
      feedItem("repeat-5", "Psychology", 1),
      ...EffectArray.makeBy(
        194,
        (index) => feedItem(`outside-${index}`, "Climate", 0),
      ),
    ]

    const page = buildFeedPage(fresh, { repeats })

    expect(page).toHaveLength(10)
    expect(new Set(ids(page)).size).toBe(10)
    expect(ids(page.filter((item) => item.again))).toEqual([
      "repeat-0",
      "repeat-1",
      "repeat-2",
      "repeat-3",
    ])
  })

  it("never refills an exhausted slot from a repeat outside the top 3%", () => {
    const fresh = [
      feedItem("fresh-0", "Computer Science", 10),
      feedItem("fresh-1", "Computer Science", 9),
      feedItem("fresh-2", "Physics", 8),
    ]
    const repeats = [
      ...EffectArray.makeBy(
        6,
        (index) => feedItem(`blocked-${index}`, "Computer Science", 0),
      ),
      ...EffectArray.makeBy(
        194,
        (index) => feedItem(`outside-${index}`, "Health", 0),
      ),
    ]

    // The six repeats inside the top 3% are capped out by topic, and the
    // Health ones that would fit lie outside it: the page stays short.
    expect([...ids(buildFeedPage(fresh, { repeats }))].sort()).toEqual([
      "fresh-0",
      "fresh-1",
      "fresh-2",
    ])
  })

  it("deals a short list across topics instead of from the top field", () => {
    const ranked = [
      feedItem("ai-0", "Computer Science", 10),
      feedItem("ai-1", "Computer Science", 9),
      feedItem("ai-2", "Computer Science", 8),
      feedItem("health-0", "Health", 7),
      feedItem("physics-0", "Physics", 6),
      feedItem("health-1", "Health", 5),
    ]

    expect(ids(spreadAcrossTopics(ranked, 4))).toEqual([
      "ai-0",
      "health-0",
      "physics-0",
      "ai-1",
    ])
    expect(spreadAcrossTopics(ranked, 20)).toHaveLength(6)
  })
})

describe("vocabulary", () => {
  it("scores the same papers the same once the word list has started over", () => {
    const [liked] = curatedPapers
    const reactions = liked === undefined ? [] : [did(liked.id, "like")]
    const scores = () => [
      ...scoresFor(reactions, curatedPapers, curatedPapers, baseState.profile),
    ]
    const before = scores()

    // More distinct words than the vocabulary holds before it starts over.
    const flood = EffectArray.makeBy(270, (paper) =>
      paperFixture(
        `flood-${paper}`,
        EffectArray.makeBy(1_000, (word) => `w${paper}x${word}`).join(" "),
      ))
    scoresFor([], flood, [])

    expect(scores()).toEqual(before)
  })
})
