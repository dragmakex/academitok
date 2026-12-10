# PGlite with Drizzle Guide

Compact guide for using PGlite as a local embedded Postgres with:

- `drizzle-orm/pglite` for queries
- `@electric-sql/pglite` for storage
- `effect` for dependency injection and lifecycle

## Overview

Use PGlite when you want PostgreSQL-shaped local persistence without running a
separate database server.

Recommended pattern:

- Drizzle `pg-core` defines the schema
- PGlite powers local development and node-mode persistence tests
- PostgreSQL powers shared and deployed environments
- Effect provides the database service boundary

This keeps one SQL model instead of splitting local development onto SQLite.

---

## Installation

### 1. Install Dependencies

```bash
bun add drizzle-orm @electric-sql/pglite effect
```

**Package Purposes:**

- `drizzle-orm` - schema and type-safe queries
- `@electric-sql/pglite` - embedded Postgres runtime
- `effect` - dependency injection, scoping, cleanup

---

## Project Structure

Keep the layout small and explicit:

```text
src/
├── db/
│   ├── schema.ts            # Drizzle pg-core schema
│   ├── client.ts            # PGlite + Drizzle setup
│   ├── layer.ts             # Effect layer for DI
│   └── test-support.ts      # Seed helpers for tests
```

---

## Configuration

Use a local data directory for persisted development state:

```bash
PGLITE_DATA_DIR="./data/pglite"
```

For ephemeral tests, prefer per-test in-memory or isolated directories rather
than sharing one persistent database.

One server at a time: PGlite corrupts a data directory that two processes open
concurrently. The reader-state store therefore takes an exclusive
`<data-dir>.lock` beside the directory — a second live server is refused at
launch with the owning pid, and a stale lock from a killed process is taken
over. If a directory cannot be opened at all (damaged by an earlier concurrent
launch), it is moved to `<data-dir>.corrupt-<timestamp>` untouched and a fresh
store starts in its place, so a launch never bricks on old state. Only opening
is recovered this way: a migration that fails on a directory that opens fails
the boot and leaves the directory where it is (see Migrations).

---

## Schema Definition

Define the schema with `drizzle-orm/pg-core`, not SQLite schema types:

```ts
import { pgTable, text, timestamp } from "drizzle-orm/pg-core"

export const papersTable = pgTable("papers", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  abstract: text("abstract").notNull(),
  fetchedAt: timestamp("fetched_at", {
    mode: "date",
    withTimezone: true,
  })
    .notNull(),
})
```

This is the key design choice. The same schema can be used locally with PGlite
and remotely with PostgreSQL.

---

## Database Client Setup

Create `src/db/client.ts`:

```ts
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"

const dataDir = process.env.PGLITE_DATA_DIR || "./data/pglite"

export const makeDb = async () => {
  const client = new PGlite(dataDir)
  const db = drizzle({ client })

  return { db, client }
}
```

---

## Effect Integration

Create `src/db/layer.ts`:

```ts
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { makeDb } from "./client"

export class Db
  extends Context.Tag("Db")<Db, Awaited<ReturnType<typeof makeDb>>>()
{}

export const DbLive = Layer.scoped(
  Db,
  Effect.acquireRelease(
    Effect.promise(makeDb),
    ({ client }) => Effect.promise(() => client.close()),
  ),
)
```

Inject this service into repositories and application services instead of
constructing clients ad hoc.

---

## Migrations

The schema changes through `src/db/migrations.ts`, not through drizzle-kit: an
ordered list of `{ id, sql }`. Both storages hand the same runner an executor
at boot. The runner creates `schema_migrations (id, applied_at)`, reads it and
applies every migration the database has not recorded, in list order, each in
one transaction together with its record. A change therefore runs once per
database and does not have to be idempotent, and the ledger says which build's
schema a database holds.

`0001` is the baseline: everything boot used to run whole on every start. It is
idempotent, so a database older than the ledger adopts it by running it once
more.

### Adding a migration

1. Append an entry to `migrations` with the next id (`0002`, `0003`, …). Never
   edit, reorder or remove an entry that has shipped: a database that recorded
   it will not run it again, and a repeated id is taken for applied.
2. Write SQL that PGlite and Postgres both accept. It runs inside a
   transaction, so leave out what refuses one (`CREATE INDEX CONCURRENTLY`,
   `VACUUM`).
3. Change `src/db/schema.ts` in the same commit, so Drizzle's types match the
   tables.
4. Keep the previous build working against the new schema (add a column with a
   default now, drop the old one a release later). During a deploy, and after
   a rollback, an older build meets a ledger with ids it does not know; it
   ignores them and boots.
5. Run `bunx vitest run src/schema-migrations.test.ts src/reader-state-repository.test.ts`.

### What boot guarantees

- **A failing migration fails the boot.** Its statements and its record roll
  back together, later migrations are not attempted, the repository layer does
  not build and `/api/ready` does not answer `OK`. The next boot of a repaired
  build resumes at the same migration.
- **Two servers booting at once do not apply a migration twice.** A migration's
  transaction starts by inserting its ledger row. A second server's insert of
  the same id waits on that uncommitted row: if the first commits, the conflict
  inserts nothing and the second skips the migration; if the first rolls back,
  the second's row goes in and it applies the migration itself. On a brand-new
  Postgres both servers can also collide creating the ledger; the loser's
  error is retried by `migrateWithRetry`, which is there for a database that
  restarts under a booting server.
- **Boot steps are not migrations.** Work that must happen on every start, like
  the teaser sweep (SPEC §7), stays in `prepareSchema` in
  `src/db/reader-state-repository.ts` and runs after the migrations.

### The legacy JSON blob

AcademiTok's reader data lives in `papers`, `impressions`, `reactions`,
`reader_profiles`, and `feed_sessions`. On the first repository access after an
upgrade, `ReaderStateRepository` reads the legacy singleton `reader_state` JSON
row, writes its profile and events to the normalized tables in one transaction,
and deletes the source row only after those writes succeed. New code never
writes the JSON blob. A restart therefore reads only normalized rows while a
failed migration leaves the source available for retry.

PGlite should share the same Postgres-oriented schema model. Do not introduce a
second local schema just because the database is embedded.

---

## Testing With Seeded Instances

PGlite is a strong fit for repository and service invariant tests:

- create one isolated database per test or suite
- seed explicit named states
- run these tests in node mode
- prove behavior against persisted state instead of mocks

Minimal shape:

```ts
const client = new PGlite()
const db = drizzle({ client })
```

Then apply schema setup and seed data before running the invariant under test.

---

## Relationship To PostgreSQL

Use this split:

- PGlite for local development
- PGlite for deterministic persistence tests
- PostgreSQL for shared, staging, and production environments

The important consistency point is the schema and service boundary, not forcing
both environments through the exact same low-level driver.

---

## Practical Rules

- keep SQL structure in Drizzle `pg-core`
- change the schema by appending a migration, never by editing a shipped one
- inject the database through an Effect service
- use PGlite for local and test, PostgreSQL for shared environments
- avoid a separate SQLite path
- prefer seeded persistence tests over mocked repositories

## Vendored Source

Drizzle ORM source is vendored at `.repos/drizzle/` for reference when
implementing database patterns. This provides:

- Direct source code inspection for debugging and understanding
- Guaranteed access to the exact version (v1.0.0-rc.2) used in this project
- Offline reference without external network dependencies

To update the vendored copy:

```bash
git subtree pull --prefix=.repos/drizzle https://github.com/drizzle-team/drizzle-orm.git v1.0.0-rc.2 --squash
```

## Related

- [PostgreSQL Guide](./database-postgresql.md)
- [Testing Guide](./testing.md)
