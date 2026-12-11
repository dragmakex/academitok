// @vitest-environment node

import { type Paper, type ReaderState } from "@/api/paper-schema"
import { pgliteMigrationExecutor, runMigrations } from "@/db/migrations"
import { makePaperPool, type PoolRelated } from "@/db/paper-pool"
import { impressionsTable } from "@/db/schema"
import { deriveReaderTaste, everyPaper } from "@/features/papers/recommendation"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const now = Date.UTC(2026, 5, 1)
const fixture = (id: string, overrides: Partial<Paper> = {}): Paper => ({
  id,
  title: `Paper ${id}`,
  abstract: "quantum lattice spectroscopy",
  summary: "A study of quantum lattices.",
  authors: ["Other Researcher"],
  year: 2024,
  publishedOn: "2024-04-01",
  venue: "Research Journal",
  establishedJournal: false,
  topics: ["Computer Science"],
  tags: ["Optics"],
  access: "open",
  citations: 0,
  readMinutes: 5,
  site: "OpenAlex",
  source: "openalex",
  ...overrides,
})

const client = new PGlite()
const db = drizzle({ client })
const pool = makePaperPool(db)
const request: PoolRelated = {
  taste: { terms: ["quantum", "lattice"], authors: ["Ada Researcher"] },
  filter: {
    ...everyPaper,
    topics: ["Computer Science"],
    tags: ["oPtIcS"],
    fromYear: 2020,
    toYear: 2026,
  },
  reader: "reader",
  excluded: ["excluded"],
  until: "2026-06-01",
  limit: 20,
}

beforeAll(async () => {
  await runMigrations(pgliteMigrationExecutor(client))
  await pool.save([
    fixture("popular", {
      abstract: "unrelated epidemiology",
      citations: 100_000,
    }),
    fixture("content"),
    fixture("author", {
      abstract: "unrelated ecology",
      authors: ["Ada Researcher"],
    }),
    fixture("title", {
      title: "Quantum lattice",
      abstract: "Title-only content match",
    }),
    fixture("single", { abstract: "quantum alone" }),
    fixture("excluded"),
    fixture("seen"),
    fixture("off-topic", { topics: ["Health"] }),
    fixture("wrong-tag", { tags: ["Genetics"] }),
    fixture("old", { year: 2019, publishedOn: "2019-04-01" }),
    fixture("future", { year: 2026, publishedOn: "2026-12-01" }),
    fixture("future-year", { year: 2027, publishedOn: "2026-04-01" }),
    fixture("undated", { publishedOn: undefined }),
  ])
  await db.insert(impressionsTable).values({
    id: "showing",
    readerId: "reader",
    paperId: "seen",
    shownAt: new Date(now),
    position: 0,
  })
}, 30_000)

afterAll(async () => {
  await client.close()
})

describe("personalised pool retrieval", () => {
  it("retrieves low-citation content and authors outside the normal window", async () => {
    const normal = await pool.candidates({
      topics: ["Computer Science"],
      tags: [],
      perTopic: 1,
      ranking: "citations",
      reader: "reader",
      excluded: ["excluded"],
      until: request.until,
    })
    expect(normal.map(({ id }) => id)).toEqual(["popular"])
    const related = await pool.related(request)
    expect(related.map(({ id }) => id).sort()).toEqual([
      "author",
      "content",
      "title",
    ])
  })

  it("honours excluded topics independently of selected topics", async () => {
    const related = await pool.related({
      ...request,
      filter: { ...request.filter, topics: [], excludedTopics: ["Health"] },
    })
    expect(related.map(({ id }) => id).sort()).toEqual([
      "author",
      "content",
      "title",
    ])
  })

  it("does not turn empty or exclusively negative taste into arbitrary papers", async () => {
    const history = [fixture("history")]
    const state: ReaderState = {
      profile: null,
      reactions: [{
        paperId: "history",
        kind: "hide",
        active: true,
        timestamp: now,
      }],
    }
    expect(
      await pool.related({ ...request, taste: { terms: [], authors: [] } }),
    )
      .toEqual([])
    expect(
      await pool.related({
        ...request,
        taste: deriveReaderTaste(state, history, now),
      }),
    )
      .toEqual([])
    expect(
      await pool.related({
        ...request,
        taste: { terms: ["quantum"], authors: [] },
      }),
    )
      .toEqual([])
  })

  it("treats punctuation as text, not SQL or tsquery syntax", async () => {
    const related = await pool.related({
      ...request,
      taste: { terms: ["'quantum'", "(lattice)"], authors: [] },
    })
    expect(related.map(({ id }) => id).sort()).toEqual(["content", "title"])
    expect(
      await pool.related({
        ...request,
        taste: {
          terms: ["'); DROP TABLE papers; --", "nonexistent"],
          authors: [],
        },
      }),
    )
      .toEqual([])
    expect((await pool.byIds(["content"])).map(({ id }) => id)).toEqual([
      "content",
    ])
  })

  it("bounds the extra candidate set and supports author-only taste", async () => {
    expect((await pool.related({ ...request, limit: 1 })).map(({ id }) => id))
      .toEqual(["author"])
    expect((await pool.related({
      ...request,
      taste: { terms: [], authors: ["Ada Researcher"] },
    }))
      .map(({ id }) => id))
      .toEqual(["author"])
    expect(await pool.related({ ...request, limit: 0 })).toEqual([])
  })
})
