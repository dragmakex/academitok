/**
 * Schema migrations for the reader-state database. A schema change is one
 * entry appended to `migrations`; boot applies the entries a database has not
 * recorded in `schema_migrations`, in list order, each in one transaction with
 * its record. A change therefore runs once per database and no longer has to
 * be idempotent, and the ledger says which build's schema a database holds.
 *
 * PGlite and Postgres expose different clients while the steps are identical,
 * so the runner speaks to a narrow `MigrationExecutor` and each storage hands
 * it an adapter.
 */

import type { PGlite, Transaction } from "@electric-sql/pglite"
import * as Schema from "effect/Schema"
import type postgres from "postgres"

/** One schema change, applied once per database and never edited afterwards. */
export type Migration = {
  /** Ledger key; ids ascend in list order. */
  readonly id: string
  /** Statements run in one transaction, so nothing that refuses one. */
  readonly sql: string
}

/** Statements the runner sends on one connection. */
export type MigrationSession = {
  /** Runs one or more statements that take no parameters. */
  readonly exec: (sql: string) => Promise<unknown>
  /** Runs one parameterised statement and returns its rows. */
  readonly query: (
    sql: string,
    params: ReadonlyArray<string>,
  ) => Promise<ReadonlyArray<unknown>>
}

/** A database the runner can migrate. */
export type MigrationExecutor = MigrationSession & {
  /** Commits what `run` did when it resolves and rolls it back when it rejects. */
  readonly transaction: (
    run: (tx: MigrationSession) => Promise<void>,
  ) => Promise<void>
}

/**
 * The schema as it stood when migrations began to be recorded: every statement
 * boot used to run whole on each start. All of it is idempotent, so a database
 * built before the ledger adopts it by running it once more.
 */
const baselineSql = `
  CREATE TABLE IF NOT EXISTS reader_state (
    id text PRIMARY KEY,
    state_json text NOT NULL,
    updated_at timestamptz NOT NULL
  );
  CREATE TABLE IF NOT EXISTS papers (
    id text PRIMARY KEY,
    title text NOT NULL,
    abstract text NOT NULL,
    summary text NOT NULL DEFAULT '',
    year integer NOT NULL,
    published_on date,
    venue text NOT NULL,
    established_journal boolean NOT NULL DEFAULT false,
    authors jsonb NOT NULL,
    topics jsonb NOT NULL,
    tags jsonb NOT NULL DEFAULT '[]'::jsonb,
    citations integer NOT NULL,
    read_minutes integer NOT NULL DEFAULT 0,
    site text NOT NULL,
    source text NOT NULL DEFAULT 'openalex',
    external_url text,
    is_open_access boolean NOT NULL,
    allowed_institutions jsonb,
    fetched_at timestamptz NOT NULL,
    primary_topic text NOT NULL
      GENERATED ALWAYS AS (coalesce(topics->>0, '')) STORED
  );
  ALTER TABLE papers ADD COLUMN IF NOT EXISTS summary text NOT NULL DEFAULT '';
  ALTER TABLE papers ADD COLUMN IF NOT EXISTS read_minutes integer NOT NULL DEFAULT 0;
  ALTER TABLE papers
    ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'openalex';
  ALTER TABLE papers ADD COLUMN IF NOT EXISTS allowed_institutions jsonb;
  -- Rows pooled before journal standing and tags existed carry neither, and
  -- some are invented seed clippings an earlier catalog mixed in. Add the
  -- columns once, drop the seed rows and expire the rest so the next request
  -- refetches real metadata instead of waiting out the pool's 24 hours.
  DO $$ BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'papers'
        AND column_name = 'tags'
    ) THEN
      ALTER TABLE papers
        ADD COLUMN established_journal boolean NOT NULL DEFAULT false,
        ADD COLUMN tags jsonb NOT NULL DEFAULT '[]'::jsonb;
      DELETE FROM papers WHERE source = 'curated';
      UPDATE papers SET fetched_at = to_timestamp(0);
    END IF;
  END $$;
  CREATE TABLE IF NOT EXISTS impressions (
    id text PRIMARY KEY,
    reader_id text NOT NULL,
    paper_id text NOT NULL,
    shown_at timestamptz NOT NULL,
    dwell_ms integer,
    position integer NOT NULL,
    exploration boolean NOT NULL DEFAULT false
  );
  CREATE TABLE IF NOT EXISTS reactions (
    id text PRIMARY KEY,
    reader_id text NOT NULL,
    paper_id text NOT NULL,
    kind text NOT NULL,
    active boolean NOT NULL,
    created_at timestamptz NOT NULL
  );
  CREATE TABLE IF NOT EXISTS reader_profiles (
    id text PRIMARY KEY,
    name text NOT NULL,
    institution text NOT NULL,
    beats jsonb NOT NULL,
    onboarded_at timestamptz NOT NULL
  );
  CREATE TABLE IF NOT EXISTS feed_sessions (
    id text PRIMARY KEY,
    reader_id text NOT NULL,
    seen_paper_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
    cursor text,
    updated_at timestamptz NOT NULL
  );
  ALTER TABLE feed_sessions
    ADD COLUMN IF NOT EXISTS seen_paper_ids jsonb NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE feed_sessions
    ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
  -- The unused first shape required these; relax them so older databases accept new rows.
  ALTER TABLE feed_sessions ADD COLUMN IF NOT EXISTS cursor text;
  ALTER TABLE feed_sessions ALTER COLUMN cursor DROP NOT NULL;
  ALTER TABLE feed_sessions ADD COLUMN IF NOT EXISTS started_at timestamptz;
  ALTER TABLE feed_sessions ALTER COLUMN started_at DROP NOT NULL;
  CREATE INDEX IF NOT EXISTS feed_sessions_updated_at_idx
    ON feed_sessions (updated_at);
  CREATE TABLE IF NOT EXISTS accounts (
    id text PRIMARY KEY,
    email text NOT NULL UNIQUE,
    reader_id text NOT NULL,
    created_at timestamptz NOT NULL
  );
  CREATE TABLE IF NOT EXISTS account_readers (
    account_id text NOT NULL,
    reader_id text NOT NULL,
    claimed_at timestamptz NOT NULL,
    PRIMARY KEY (account_id, reader_id)
  );
  CREATE INDEX IF NOT EXISTS account_readers_reader_idx
    ON account_readers (reader_id);
  CREATE TABLE IF NOT EXISTS login_tokens (
    id text PRIMARY KEY,
    email text NOT NULL,
    token_hash text NOT NULL UNIQUE,
    reader_id text NOT NULL,
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz
  );
  CREATE INDEX IF NOT EXISTS login_tokens_email_idx
    ON login_tokens (email, created_at);
  CREATE INDEX IF NOT EXISTS impressions_reader_shown_idx
    ON impressions (reader_id, shown_at);
  CREATE INDEX IF NOT EXISTS impressions_shown_at_idx
    ON impressions (shown_at);
  CREATE INDEX IF NOT EXISTS reactions_reader_created_idx
    ON reactions (reader_id, created_at);
  CREATE INDEX IF NOT EXISTS reactions_paper_kind_created_idx
    ON reactions (paper_id, kind, created_at);
  CREATE INDEX IF NOT EXISTS papers_fetched_at_idx
    ON papers (fetched_at);
  -- The pool used to be one keyword search per topic, refetched daily: rows
  -- filed under whatever topic word their text happened to contain, many of
  -- them dated in the future. The catalog now reads each topic's stream from
  -- the source's taxonomy and keeps what it reads, so the old rows would be
  -- offered forever. Once, drop every row no reader has seen or reacted to
  -- (saved shelves and histories still need the rest) and unfile what stays:
  -- a kept paper is refiled when a stream returns it.
  DO $$ BEGIN
    IF to_regclass('catalog_streams') IS NULL THEN
      DELETE FROM papers
      WHERE id NOT IN (
        SELECT paper_id FROM reactions
        UNION
        SELECT paper_id FROM impressions
      );
      UPDATE papers SET topics = '[]'::jsonb WHERE source = 'openalex';
    END IF;
  END $$;
  CREATE TABLE IF NOT EXISTS catalog_streams (
    topic text NOT NULL,
    ordering text NOT NULL,
    pages integer NOT NULL,
    exhausted boolean NOT NULL,
    head_fetched_at timestamptz NOT NULL,
    PRIMARY KEY (topic, ordering)
  );
  ALTER TABLE papers ADD COLUMN IF NOT EXISTS primary_topic text NOT NULL
    GENERATED ALWAYS AS (coalesce(topics->>0, '')) STORED;
  ALTER TABLE papers ADD COLUMN IF NOT EXISTS published_on date;
  CREATE INDEX IF NOT EXISTS papers_topic_citations_idx
    ON papers (primary_topic, citations DESC, id);
  CREATE INDEX IF NOT EXISTS papers_topic_latest_idx
    ON papers (primary_topic, published_on DESC, citations DESC, id);
`

/** Every schema change, oldest first. Append; never edit or reorder an entry. */
export const migrations: ReadonlyArray<Migration> = [
  { id: "0001", sql: baselineSql },
  // A signed-in reader's filters, kept with the account (SPEC §5.7).
  { id: "0002", sql: "ALTER TABLE accounts ADD COLUMN deck_query jsonb" },
  // The topic table was redrawn: law, business, religion, the environment and
  // energy have topics of their own; history of science and materials
  // chemistry moved. The pool keeps a paper's topics, not the subfield they
  // came from, so a paper of a topic that gave subfields away cannot be
  // refiled here. Drop those no reader has seen or reacted to, and restart
  // the streams of every topic that changed, so the catalog fetches them
  // again under the new table, and of every topic whose filter now names
  // subfields it used to miss. A kept paper is refiled when a stream returns
  // it.
  {
    id: "0003",
    sql: `
      DELETE FROM papers
       WHERE source = 'openalex'
         AND primary_topic IN ('Political Science', 'Economics', 'History',
           'Philosophy', 'Ecology', 'Climate', 'Physics', 'Engineering')
         AND id NOT IN (
           SELECT paper_id FROM reactions
           UNION
           SELECT paper_id FROM impressions
         );
      DELETE FROM catalog_streams
       WHERE topic IN ('Political Science', 'Economics', 'History',
         'Philosophy', 'Ecology', 'Climate', 'Physics', 'Engineering',
         'Chemistry', 'Health', 'Computer Science');
    `,
  },
  // AI and Robotics are now part of Computer Science. Re-label what is
  // already stored, including a reader's interests and remembered filters,
  // rather than leave names this schema no longer accepts. The temporary
  // function folds both old names into Computer Science in place and removes
  // a duplicate that merger can create, preserving topic order.
  {
    id: "0004",
    sql: `
      CREATE FUNCTION pg_temp.merge_computing_topics(labels jsonb)
      RETURNS jsonb LANGUAGE sql AS $merge$
        WITH normalized AS (
          SELECT CASE WHEN value IN ('AI', 'Robotics')
               THEN 'Computer Science' ELSE value END AS topic,
                 ordinality::int AS position
          FROM jsonb_array_elements_text(labels) WITH ORDINALITY
        ), unique_topics AS (
          SELECT topic, min(position) AS position
          FROM normalized GROUP BY topic
        )
        SELECT jsonb_agg(topic ORDER BY position) FROM unique_topics
      $merge$;

      UPDATE papers
         SET topics = pg_temp.merge_computing_topics(topics)
       WHERE source = 'openalex'
         AND (topics ? 'AI' OR topics ? 'Robotics');

      UPDATE reader_profiles
         SET beats = pg_temp.merge_computing_topics(beats)
       WHERE beats ? 'AI' OR beats ? 'Robotics';

      UPDATE accounts
         SET deck_query = jsonb_set(
           jsonb_set(deck_query, '{topics}',
             pg_temp.merge_computing_topics(deck_query -> 'topics')),
           '{excludedTopics}',
           pg_temp.merge_computing_topics(deck_query -> 'excludedTopics'))
       WHERE deck_query IS NOT NULL
         AND (deck_query -> 'topics' ? 'AI'
           OR deck_query -> 'topics' ? 'Robotics'
           OR deck_query -> 'excludedTopics' ? 'AI'
           OR deck_query -> 'excludedTopics' ? 'Robotics');

      DELETE FROM catalog_streams
       WHERE topic IN ('AI', 'Robotics', 'Computer Science');

      DROP FUNCTION pg_temp.merge_computing_topics(jsonb);
    `,
  },
  // A read at the source is its own reaction, kept with the reader's other
  // deliberate acts, and carries how long it lasted. Until now it was stored
  // as an impression's dwell, where a slide left open for a minute could not
  // be told from it. Stored impressions keep their dwell; from here on a
  // dwell is time on the slide and nothing else.
  { id: "0005", sql: "ALTER TABLE reactions ADD COLUMN dwell_ms integer" },
  // A read at the source carries time spent, and the privacy notice says time
  // spent is deleted after 90 days. It is swept with the impressions on each
  // feed request, so the sweep must find the old ones without reading every
  // reaction: this index holds read-throughs only, by age.
  {
    id: "0006",
    sql: `
      CREATE INDEX reactions_read_through_created_idx
        ON reactions (created_at) WHERE kind = 'read-through'
    `,
  },
  // The pool leaves out what a reader has been shown or holds a mark on by
  // asking, per paper it reads, whether that reader has an impression of it
  // and whether their newest mark on it stands. Both questions lead with the
  // reader and the paper, which no index did.
  {
    id: "0007",
    sql: `
      CREATE INDEX impressions_reader_paper_idx
        ON impressions (reader_id, paper_id);
      CREATE INDEX reactions_reader_paper_kind_created_idx
        ON reactions (reader_id, paper_id, kind, created_at);
    `,
  },
  {
    id: "0008",
    sql: `
      ALTER TABLE papers ADD COLUMN search_vector tsvector
        GENERATED ALWAYS AS (
          to_tsvector('simple'::regconfig, title || ' ' || abstract)
        ) STORED NOT NULL;
      CREATE INDEX papers_search_vector_idx ON papers USING gin (search_vector);
      CREATE INDEX papers_authors_idx ON papers USING gin (authors);
    `,
  },
  {
    id: "0009",
    sql: `CREATE INDEX reactions_created_idx ON reactions (created_at);`,
  },
  // Topics and tags are strictly separate filters. Strip any stored paper tag
  // or remembered filter tag that names one of the 27 broad topics (or
  // OpenAlex's "archeology" spelling) and remove case-variant duplicates while
  // preserving first-seen order.
  {
    id: "0010",
    sql: `
      CREATE FUNCTION pg_temp.clean_specific_tags(labels jsonb)
      RETURNS jsonb LANGUAGE sql AS $clean$
        WITH trimmed AS (
          SELECT btrim(value) AS tag,
                 lower(btrim(value)) AS key,
                 ordinality::int AS position
          FROM jsonb_array_elements_text(labels) WITH ORDINALITY
          WHERE btrim(value) <> ''
            AND lower(btrim(value)) NOT IN (
              'anthropology', 'archaeology', 'archeology', 'astronomy',
              'biology', 'business', 'chemistry', 'climate',
              'computer science', 'ecology', 'economics', 'education',
              'energy', 'engineering', 'environment', 'geology', 'health',
              'history', 'law', 'linguistics', 'mathematics', 'neuroscience',
              'philosophy', 'physics', 'political science', 'psychology',
              'religion', 'sociology'
            )
        ), first_seen AS (
          SELECT DISTINCT ON (key) tag, position
          FROM trimmed
          ORDER BY key, position
        )
        SELECT coalesce(jsonb_agg(tag ORDER BY position), '[]'::jsonb)
        FROM first_seen
      $clean$;

      UPDATE papers
         SET tags = pg_temp.clean_specific_tags(tags)
       WHERE jsonb_array_length(tags) > 0;

      UPDATE accounts
         SET deck_query = jsonb_set(
           deck_query,
           '{tags}',
           pg_temp.clean_specific_tags(deck_query -> 'tags')
         )
       WHERE deck_query IS NOT NULL
         AND jsonb_typeof(deck_query -> 'tags') = 'array'
         AND jsonb_array_length(deck_query -> 'tags') > 0;

      DROP FUNCTION pg_temp.clean_specific_tags(jsonb);
    `,
  },
  // Distinct papers scrolled without an account, keyed by both the reader
  // cookie and a one-way digest of the client network address so clearing
  // cookies does not reset the anonymous reading limit.
  {
    id: "0011",
    sql: `
      CREATE TABLE guest_views (
        subject text NOT NULL,
        paper_id text NOT NULL,
        seen_at timestamptz NOT NULL,
        PRIMARY KEY (subject, paper_id)
      );
      CREATE INDEX guest_views_seen_at_idx ON guest_views (seen_at);
    `,
  },
  // Each sign-in mail also carries a 6-digit code alongside the magic link.
  // Only the code's SHA-256 digest (bound to the email) is stored, and failed
  // guesses are counted per issued token to prevent brute-forcing.
  {
    id: "0012",
    sql: `
      ALTER TABLE login_tokens ADD COLUMN code_hash text;
      ALTER TABLE login_tokens ADD COLUMN code_attempts integer NOT NULL DEFAULT 0;
      CREATE INDEX login_tokens_email_code_idx
        ON login_tokens (email, code_hash);
    `,
  },
]

const createLedgerSql = `
  CREATE TABLE IF NOT EXISTS schema_migrations (
    id text PRIMARY KEY,
    applied_at timestamptz NOT NULL
  )
`

/**
 * Claims a migration by writing its record first. A second server booting
 * against the same Postgres waits on that uncommitted row: when the first
 * commits, the conflict inserts nothing and the second skips the migration;
 * when the first rolls back, the second's row goes in and it applies the
 * migration itself.
 */
const claimMigrationSql = `
  INSERT INTO schema_migrations (id, applied_at)
  VALUES ($1, now())
  ON CONFLICT (id) DO NOTHING
  RETURNING id
`

const decodeLedger = Schema.decodeUnknownSync(
  Schema.Array(Schema.Struct({ id: Schema.String })),
)

/**
 * Selects the migrations a database has yet to apply.
 * @param applied - Ids the database's ledger holds, in any order.
 * @param all - Every migration this build knows, oldest first.
 * @returns The unrecorded migrations in list order; an id the build does not
 * know (a newer build's migration, after a rollback) is ignored.
 */
export const pendingMigrations = (
  applied: ReadonlyArray<string>,
  all: ReadonlyArray<Migration>,
): ReadonlyArray<Migration> => {
  const recorded = new Set(applied)
  return all.filter((migration) => !recorded.has(migration.id))
}

/**
 * Brings a database up to this build's schema. Each pending migration and its
 * ledger record commit together, so a migration that fails leaves neither
 * behind, rejects the run and keeps every later migration unapplied.
 * @param executor - Database to migrate.
 * @param all - Migrations to hold the database to, oldest first.
 * @returns Ids this run applied, in order; empty when the database was current.
 */
export const runMigrations = async (
  executor: MigrationExecutor,
  all: ReadonlyArray<Migration> = migrations,
): Promise<ReadonlyArray<string>> => {
  await executor.exec(createLedgerSql)
  const ledger = decodeLedger(
    await executor.query("SELECT id FROM schema_migrations", []),
  )
  const pending = pendingMigrations(ledger.map((row) => row.id), all)
  const applied: Array<string> = []
  for (const migration of pending) {
    await executor.transaction(async (tx) => {
      const claimed = await tx.query(claimMigrationSql, [migration.id])
      if (claimed.length === 0) {
        return
      }
      await tx.exec(migration.sql)
      applied.push(migration.id)
    })
  }
  return applied
}

/**
 * Adapts a PGlite client, or a transaction on it, to the runner's statements.
 * @param target - Client or open transaction.
 * @returns Session over that target.
 */
const pgliteSession = (
  target: Pick<Transaction, "exec" | "query">,
): MigrationSession => ({
  exec: (sql) => target.exec(sql),
  query: async (sql, params) => (await target.query(sql, [...params])).rows,
})

/**
 * Adapts the embedded database to the migration runner.
 * @param client - Open PGlite client.
 * @returns Executor over that client.
 */
export const pgliteMigrationExecutor = (client: PGlite): MigrationExecutor => ({
  ...pgliteSession(client),
  transaction: (run) => client.transaction((tx) => run(pgliteSession(tx))),
})

/**
 * Adapts a postgres.js client, or a transaction on it, to the runner's
 * statements. Without parameters postgres.js sends the simple protocol, which
 * is what lets one call carry a migration's many statements.
 * @param target - Client or open transaction.
 * @returns Session over that target.
 */
const postgresSession = (
  target: Pick<postgres.Sql, "unsafe">,
): MigrationSession => ({
  exec: (sql) => target.unsafe(sql),
  query: (sql, params) => target.unsafe(sql, [...params]),
})

/**
 * Adapts a shared Postgres to the migration runner.
 * @param client - postgres.js client.
 * @returns Executor over that client.
 */
export const postgresMigrationExecutor = (
  client: postgres.Sql,
): MigrationExecutor => ({
  ...postgresSession(client),
  transaction: (run) => client.begin((tx) => run(postgresSession(tx))),
})
