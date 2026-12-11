// @vitest-environment node

import {
  type Migration,
  type MigrationExecutor,
  migrations,
  pendingMigrations,
  pgliteMigrationExecutor,
  runMigrations,
} from "@/db/migrations"
import { papersTable } from "@/db/schema"
import { AllRoutes } from "@/routes/api/$"
import { PGlite } from "@electric-sql/pglite"
import { getTableConfig } from "drizzle-orm/pg-core"
import * as ConfigProvider from "effect/ConfigProvider"
import { HttpRouter } from "effect/http"
import * as Layer from "effect/Layer"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"

const directories: Array<string> = []

const temporaryDirectory = async () => {
  const directory = await mkdtemp(join(tmpdir(), "academitok-migrations-"))
  directories.push(directory)
  return directory
}

afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) =>
      rm(directory, { force: true, recursive: true })
    ),
  )
})

// One boot, as a server would: the directory is opened, migrated and closed.
// What the run left behind is read before closing, whether or not it failed.
const boot = async (
  dataDir: string,
  all: ReadonlyArray<Migration>,
  executorOf: (client: PGlite) => MigrationExecutor = pgliteMigrationExecutor,
) => {
  const client = new PGlite(dataDir)
  try {
    const [run] = await Promise.allSettled([
      runMigrations(executorOf(client), all),
    ])
    const ledger = await client.query<{ id: string; applied_at: Date }>(
      "SELECT id, applied_at FROM schema_migrations ORDER BY id",
    )
    const tables = await client.query<{ name: string }>(
      "SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1",
    )
    return {
      run,
      ledger: ledger.rows,
      tables: tables.rows.map((row) => row.name),
    }
  } finally {
    await client.close()
  }
}

const applied = (ids: ReadonlyArray<string>) => ({
  status: "fulfilled",
  value: ids,
})

// None of these can run twice: a second application fails the run.
const createNotes: Migration = {
  id: "0001",
  sql: "CREATE TABLE notes (body text NOT NULL);",
}
const pinNotes: Migration = {
  id: "0002",
  sql: "ALTER TABLE notes ADD COLUMN pinned boolean NOT NULL DEFAULT false;",
}
const createShelves: Migration = {
  id: "0003",
  sql: "CREATE TABLE shelves (name text NOT NULL);",
}

describe("pendingMigrations", () => {
  it("offers every migration, oldest first, to a database that holds none", () => {
    expect(pendingMigrations([], [createNotes, pinNotes, createShelves]))
      .toEqual([createNotes, pinNotes, createShelves])
  })

  it("offers only what the ledger lacks, in list order", () => {
    const all = [createNotes, pinNotes, createShelves]

    expect(pendingMigrations(["0001"], all)).toEqual([pinNotes, createShelves])
    // The ledger is a set: the order it is read in does not matter.
    expect(pendingMigrations(["0003", "0001"], all)).toEqual([pinNotes])
    expect(pendingMigrations(["0002", "0003", "0001"], all)).toEqual([])
  })

  it("ignores a record this build does not know", () => {
    // A newer build's migration, met after a rollback, is not this build's to run.
    expect(pendingMigrations(["0001", "0009"], [createNotes, pinNotes]))
      .toEqual([pinNotes])
  })
})

describe("migrations", () => {
  it("lists ids in strictly ascending order", () => {
    // A repeated id would be taken for applied and silently never run.
    const ids = migrations.map((migration) => migration.id)

    expect(ids).toEqual([...new Set(ids)].sort())
  })
})

// Every test below boots PGlite two or three times; under coverage
// instrumentation that outruns the 5s default.
describe("runMigrations", { timeout: 15_000 }, () => {
  it("applies every migration in order, records each and applies none on the next boot", async () => {
    const dataDir = await temporaryDirectory()

    const first = await boot(dataDir, [createNotes, pinNotes])
    const second = await boot(dataDir, [createNotes, pinNotes])

    // The second migration alters the first one's table, so order is proven.
    expect(first.run).toEqual(applied(["0001", "0002"]))
    expect(first.ledger.map((row) => row.id)).toEqual(["0001", "0002"])
    expect(second.run).toEqual(applied([]))
    // Same rows, same instants: nothing was recorded anew.
    expect(second.ledger).toEqual(first.ledger)
  })

  it("runs a migration appended later exactly once", async () => {
    const dataDir = await temporaryDirectory()
    await boot(dataDir, [createNotes])

    const appended = await boot(dataDir, [createNotes, pinNotes])
    const rebooted = await boot(dataDir, [createNotes, pinNotes])

    expect(appended.run).toEqual(applied(["0002"]))
    expect(rebooted.run).toEqual(applied([]))
    expect(rebooted.ledger).toEqual(appended.ledger)
  })

  it("leaves no record and no half-applied change when a migration fails", async () => {
    const dataDir = await temporaryDirectory()
    const broken: Migration = {
      id: "0002",
      sql: `
        CREATE TABLE half_made (id text PRIMARY KEY);
        INSERT INTO no_such_table VALUES (1);
      `,
    }

    const failed = await boot(dataDir, [createNotes, broken, createShelves])
    const repaired = await boot(dataDir, [createNotes, pinNotes, createShelves])

    expect(failed.run).toMatchObject({
      status: "rejected",
      reason: { message: expect.stringContaining("no_such_table") },
    })
    // The migration before it stays; its own first statement is rolled back
    // and the migration after it is never reached.
    expect(failed.ledger.map((row) => row.id)).toEqual(["0001"])
    expect(failed.tables).toEqual(["notes", "schema_migrations"])
    // Still pending: the repaired build resumes exactly where this one stopped.
    expect(repaired.run).toEqual(applied(["0002", "0003"]))
  })

  it("skips a migration another server recorded after this one read the ledger", async () => {
    const dataDir = await temporaryDirectory()
    await boot(dataDir, [createNotes, pinNotes])

    // This server's ledger read came back empty: the other had not committed.
    const late = await boot(dataDir, [createNotes, pinNotes], (client) => ({
      ...pgliteMigrationExecutor(client),
      query: async () => [],
    }))

    expect(late.run).toEqual(applied([]))
  })
})

describe("0003 redrawn topics", { timeout: 15_000 }, () => {
  it("drops unread papers of changed topics and restarts their streams", async () => {
    const dataDir = await temporaryDirectory()
    await boot(dataDir, migrations.filter((migration) => migration.id < "0003"))
    const seed = new PGlite(dataDir)
    const paper = (id: string, topic: string, source = "openalex") =>
      seed.query(
        `INSERT INTO papers (id, title, abstract, year, venue, authors, topics,
           citations, site, source, is_open_access, fetched_at)
         VALUES ($1, $1, '', 2024, '', '[]', $2::text::jsonb, 0, '', $3, true,
           now())`,
        [id, JSON.stringify([topic]), source],
      )
    await paper("unread-law", "Political Science")
    await paper("saved-law", "Political Science")
    await paper("seen-ecology", "Ecology")
    await paper("unread-astronomy", "Astronomy")
    await paper("unread-engineering", "Engineering")
    await paper("curated-economics", "Economics", "curated")
    await seed.query(
      `INSERT INTO reactions (id, reader_id, paper_id, kind, active, created_at)
       VALUES ('r', 'reader', 'saved-law', 'bookmark', true, now())`,
    )
    await seed.query(
      `INSERT INTO impressions
         (id, reader_id, paper_id, shown_at, dwell_ms, position, exploration)
       VALUES ('i', 'reader', 'seen-ecology', now(), 0, 0, false)`,
    )
    for (
      const topic of ["Political Science", "Chemistry", "Astronomy", "All"]
    ) {
      await seed.query(
        `INSERT INTO catalog_streams
           (topic, ordering, pages, exhausted, head_fetched_at)
         VALUES ($1, 'acclaimed', 3, false, now())`,
        [topic],
      )
    }
    await seed.close()

    // Only this migration: the ones appended after it are not its concern.
    const migrated = await boot(
      dataDir,
      migrations.filter((migration) => migration.id <= "0003"),
    )
    const client = new PGlite(dataDir)
    try {
      const papers = await client.query<{ id: string }>(
        "SELECT id FROM papers ORDER BY id",
      )
      const streams = await client.query<{ topic: string }>(
        "SELECT topic FROM catalog_streams ORDER BY topic",
      )

      expect(migrated.run).toEqual(applied(["0003"]))
      expect(papers.rows.map((row) => row.id)).toEqual([
        "curated-economics",
        "saved-law",
        "seen-ecology",
        "unread-astronomy",
      ])
      expect(streams.rows.map((row) => row.topic)).toEqual(["All", "Astronomy"])
    } finally {
      await client.close()
    }
  })
})

describe("0008 personalised retrieval", { timeout: 15_000 }, () => {
  it("backfills searchable text for existing papers and installs declared indexes", async () => {
    const dataDir = await temporaryDirectory()
    await boot(dataDir, migrations.filter(({ id }) => id < "0008"))
    const seed = new PGlite(dataDir)
    try {
      await seed.exec(`
        INSERT INTO papers (id, title, abstract, summary, year, venue, authors, topics,
          citations, read_minutes, site, source, is_open_access, fetched_at)
        VALUES ('existing', 'Quantum lattice', 'Entanglement measurements', '', 2025,
          'Journal', '["Research Group"]', '["Physics"]', 0, 1, 'OpenAlex',
          'openalex', true, now());
      `)
    } finally {
      await seed.close()
    }
    const upgraded = await boot(
      dataDir,
      migrations.filter(({ id }) => id <= "0008"),
    )
    expect(upgraded.run).toEqual(applied(["0008"]))
    const inspection = new PGlite(dataDir)
    try {
      const matched = await inspection.query<{ id: string }>(`
        SELECT id FROM papers WHERE search_vector @@ plainto_tsquery('simple', 'lattice entanglement')
          AND authors ?| ARRAY['Research Group']
      `)
      expect(matched.rows).toEqual([{ id: "existing" }])
      const installed = await inspection.query<{ indexname: string }>(
        "SELECT indexname FROM pg_indexes WHERE tablename = 'papers'",
      )
      expect(installed.rows.map(({ indexname }) => indexname)).toEqual(
        expect.arrayContaining(
          getTableConfig(papersTable).indexes.map(({ config }) => config.name),
        ),
      )
    } finally {
      await inspection.close()
    }
  })
})

describe("0004 computing topics", { timeout: 15_000 }, () => {
  it("relabels papers, interests and remembered filters without losing their order", async () => {
    const dataDir = await temporaryDirectory()
    await boot(dataDir, migrations.filter((migration) => migration.id < "0004"))
    const seed = new PGlite(dataDir)
    const paper = (id: string, topics: ReadonlyArray<string>) =>
      seed.query(
        `INSERT INTO papers (id, title, abstract, year, venue, authors, topics,
           citations, site, source, is_open_access, fetched_at)
         VALUES ($1, $1, '', 2024, '', '[]', $2::text::jsonb, 0, '', 'openalex',
           true, now())`,
        [id, JSON.stringify(topics)],
      )
    await paper("ai", ["AI"])
    await paper("merged", ["AI", "Health", "Robotics", "Computer Science"])
    await paper("unrelated", ["Astronomy"])
    await seed.query(
      `INSERT INTO reader_profiles (id, name, institution, beats, onboarded_at)
       VALUES ('reader', 'Ada', 'Guest',
         '["AI", "Robotics", "Health", "Robotics"]', now())`,
    )
    await seed.query(
      `INSERT INTO accounts (id, email, reader_id, deck_query, created_at)
       VALUES ('account', 'ada@example.org', 'reader', $1, now())`,
      [JSON.stringify({
        topics: ["AI", "Health"],
        excludedTopics: ["Robotics", "Physics"],
        tags: [],
        fromYear: null,
        toYear: null,
        sort: "recommended",
      })],
    )
    for (const topic of ["AI", "Robotics", "Computer Science", "Astronomy"]) {
      await seed.query(
        `INSERT INTO catalog_streams
           (topic, ordering, pages, exhausted, head_fetched_at)
         VALUES ($1, 'acclaimed', 3, false, now())`,
        [topic],
      )
    }
    await seed.close()

    const migrated = await boot(
      dataDir,
      migrations.filter(({ id }) => id <= "0004"),
    )
    const client = new PGlite(dataDir)
    try {
      const papers = await client.query<
        { id: string; topics: Array<string>; primaryTopic: string }
      >(
        "SELECT id, topics, primary_topic AS \"primaryTopic\" FROM papers ORDER BY id",
      )
      const profile = await client.query<{ beats: Array<string> }>(
        "SELECT beats FROM reader_profiles",
      )
      const account = await client.query<{
        topics: Array<string>
        excludedTopics: Array<string>
      }>(
        "SELECT deck_query -> 'topics' AS topics, deck_query -> 'excludedTopics' AS \"excludedTopics\" FROM accounts",
      )
      const streams = await client.query<{ topic: string }>(
        "SELECT topic FROM catalog_streams",
      )

      expect(migrated.run).toEqual(applied(["0004"]))
      expect(papers.rows).toEqual([
        {
          id: "ai",
          topics: ["Computer Science"],
          primaryTopic: "Computer Science",
        },
        {
          id: "merged",
          topics: ["Computer Science", "Health"],
          primaryTopic: "Computer Science",
        },
        { id: "unrelated", topics: ["Astronomy"], primaryTopic: "Astronomy" },
      ])
      expect(profile.rows[0]?.beats).toEqual(["Computer Science", "Health"])
      expect(account.rows[0]).toEqual({
        topics: ["Computer Science", "Health"],
        excludedTopics: ["Computer Science", "Physics"],
      })
      expect(streams.rows).toEqual([{ topic: "Astronomy" }])
    } finally {
      await client.close()
    }
  })
})

describe("0010 separate topic and tag boundaries", { timeout: 15_000 }, () => {
  it("strips broad topic names and case duplicates from paper tags and remembered filters", async () => {
    const dataDir = await temporaryDirectory()
    await boot(dataDir, migrations.filter(({ id }) => id < "0010"))
    const seed = new PGlite(dataDir)
    const paper = (id: string, tags: ReadonlyArray<string>) =>
      seed.query(
        `INSERT INTO papers (id, title, abstract, year, venue, authors, topics,
           tags, citations, site, source, is_open_access, fetched_at)
         VALUES ($1, $1, '', 2024, '', '[]', '["Health"]'::jsonb,
           $2::text::jsonb, 0, '', 'openalex', true, now())`,
        [id, JSON.stringify(tags)],
      )
    await paper("mixed", [
      "Economics",
      " Cancer Incidence ",
      "cancer incidence",
      "Health",
      "Archeology",
      "Oncology",
      "",
    ])
    await paper("only-topics", ["Economics", "Computer Science"])
    await paper("clean", ["Generative AI", "Accounting"])
    await seed.query(
      `INSERT INTO accounts (id, email, reader_id, created_at, deck_query)
       VALUES ('a', 'reader@example.com', 'r', now(), $1::text::jsonb)`,
      [JSON.stringify({
        topics: ["Health"],
        excludedTopics: [],
        tags: ["Economics", "Cancer Incidence", "cancer incidence", "Oncology"],
        fromYear: null,
        toYear: null,
        sort: "recommended",
      })],
    )
    await seed.close()

    const migrated = await boot(
      dataDir,
      migrations.filter(({ id }) => id <= "0010"),
    )
    const client = new PGlite(dataDir)
    try {
      const papers = await client.query<{ id: string; tags: Array<string> }>(
        "SELECT id, tags FROM papers ORDER BY id",
      )
      const account = await client.query<{ tags: Array<string> }>(
        "SELECT deck_query -> 'tags' AS tags FROM accounts",
      )

      expect(migrated.run).toEqual(applied(["0010"]))
      expect(papers.rows).toEqual([
        { id: "clean", tags: ["Generative AI", "Accounting"] },
        { id: "mixed", tags: ["Cancer Incidence", "Oncology"] },
        { id: "only-topics", tags: [] },
      ])
      expect(account.rows[0]?.tags).toEqual(["Cancer Incidence", "Oncology"])
    } finally {
      await client.close()
    }
  })
})

describe("/api/ready", () => {
  it("does not answer OK when boot's migration fails", async () => {
    const dataDir = await temporaryDirectory()
    // A table the baseline cannot index: its own columns are missing.
    const seed = new PGlite(dataDir)
    await seed.exec("CREATE TABLE reactions (id integer PRIMARY KEY)")
    await seed.close()
    const app = HttpRouter.toWebHandler(
      AllRoutes.pipe(
        Layer.provide(
          ConfigProvider.layer(
            ConfigProvider.fromEnv({
              env: { PGLITE_READER_STATE_DIR: dataDir },
            }),
          ),
        ),
      ),
    )

    try {
      // A boot that failed answers nothing at all: the request is refused
      // with the migration's own error.
      await expect(app.handler(new Request("http://localhost/api/ready")))
        .rejects
        .toThrow("reader_id")
    } finally {
      await app.dispose()
    }
  }, 15_000)
})
