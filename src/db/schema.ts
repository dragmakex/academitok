import type {
  Institution,
  PaperSite,
  PaperSource,
  ReactionKind,
  Topic,
  TopicFilter,
} from "@/api/paper-schema"
import type { CatalogOrder } from "@/lib/openalex"
import { sql } from "drizzle-orm"
import {
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core"

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" })

export const papersTable = pgTable("papers", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  abstract: text("abstract").notNull(),
  searchVector: tsvector("search_vector")
    .generatedAlwaysAs(
      sql`to_tsvector('simple'::regconfig, title || ' ' || abstract)`,
    )
    .notNull(),
  summary: text("summary").notNull(),
  year: integer("year").notNull(),
  /** Publication day; null for a row stored before the catalog kept it. */
  publishedOn: date("published_on", { mode: "string" }),
  venue: text("venue").notNull(),
  establishedJournal: boolean("established_journal").notNull().default(false),
  authors: jsonb("authors").$type<ReadonlyArray<string>>().notNull(),
  topics: jsonb("topics").$type<ReadonlyArray<Topic>>().notNull(),
  /** First topic, the one a slide prints; empty for a work no topic claims. */
  primaryTopic: text("primary_topic")
    .generatedAlwaysAs(sql`coalesce(topics->>0, '')`)
    .notNull(),
  tags: jsonb("tags").$type<ReadonlyArray<string>>().notNull().default([]),
  citations: integer("citations").notNull(),
  readMinutes: integer("read_minutes").notNull(),
  site: text("site").$type<PaperSite>().notNull(),
  source: text("source").$type<PaperSource>().notNull(),
  externalUrl: text("external_url"),
  isOpenAccess: boolean("is_open_access").notNull(),
  allowedInstitutions: jsonb("allowed_institutions")
    .$type<ReadonlyArray<Institution>>(),
  fetchedAt: timestamp("fetched_at", {
    mode: "date",
    withTimezone: true,
  })
    .notNull(),
}, (table) => [
  index("papers_search_vector_idx").using("gin", table.searchVector),
  index("papers_authors_idx").using("gin", table.authors),
])

/** How far the catalog has read each stream of each topic (SPEC §7). */
export const catalogStreamsTable = pgTable(
  "catalog_streams",
  {
    topic: text("topic").$type<TopicFilter>().notNull(),
    ordering: text("ordering").$type<CatalogOrder>().notNull(),
    pages: integer("pages").notNull(),
    exhausted: boolean("exhausted").notNull(),
    headFetchedAt: timestamp("head_fetched_at", {
      mode: "date",
      withTimezone: true,
    })
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.topic, table.ordering] })],
)

export const impressionsTable = pgTable("impressions", {
  id: text("id").primaryKey(),
  readerId: text("reader_id").notNull(),
  paperId: text("paper_id").notNull(),
  shownAt: timestamp("shown_at", {
    mode: "date",
    withTimezone: true,
  })
    .notNull(),
  dwellMs: integer("dwell_ms"),
  position: integer("position").notNull(),
  exploration: boolean("exploration").notNull().default(false),
})

export const reactionsTable = pgTable("reactions", {
  id: text("id").primaryKey(),
  readerId: text("reader_id").notNull(),
  paperId: text("paper_id").notNull(),
  kind: text("kind").$type<ReactionKind>().notNull(),
  active: boolean("active").notNull(),
  /** Time spent at the source, for a `read-through`; null for every other kind. */
  dwellMs: integer("dwell_ms"),
  createdAt: timestamp("created_at", {
    mode: "date",
    withTimezone: true,
  })
    .notNull(),
})

export const readerProfilesTable = pgTable("reader_profiles", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  institution: text("institution").$type<Institution>().notNull(),
  beats: jsonb("beats").$type<ReadonlyArray<Topic>>().notNull(),
  onboardedAt: timestamp("onboarded_at", {
    mode: "date",
    withTimezone: true,
  })
    .notNull(),
})

export const feedSessionsTable = pgTable("feed_sessions", {
  id: text("id").primaryKey(),
  readerId: text("reader_id").notNull(),
  seenPaperIds: jsonb("seen_paper_ids")
    .$type<ReadonlyArray<string>>()
    .notNull(),
  cursor: text("cursor"),
  updatedAt: timestamp("updated_at", {
    mode: "date",
    withTimezone: true,
  })
    .notNull(),
})

/**
 * A signed-in reader (SPEC §17.5). An account is only a claim on reader ids:
 * `readerId` is the canonical one whose state later devices merge into.
 */
export const accountsTable = pgTable("accounts", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  readerId: text("reader_id").notNull(),
  /**
   * The deck the account last asked for, so a signed-in reader opens on it
   * again. Decoded on read: a shape an older build stored falls back to the
   * front page.
   */
  deckQuery: jsonb("deck_query"),
  createdAt: timestamp("created_at", {
    mode: "date",
    withTimezone: true,
  })
    .notNull(),
})

/** Every reader id an account may be reached through, canonical first. */
export const accountReadersTable = pgTable("account_readers", {
  accountId: text("account_id").notNull(),
  readerId: text("reader_id").notNull(),
  claimedAt: timestamp("claimed_at", {
    mode: "date",
    withTimezone: true,
  })
    .notNull(),
})

/** One emailed sign-in link and 6-digit code. Only digests are stored. */
export const loginTokensTable = pgTable("login_tokens", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  codeHash: text("code_hash"),
  codeAttempts: integer("code_attempts").notNull().default(0),
  readerId: text("reader_id").notNull(),
  createdAt: timestamp("created_at", {
    mode: "date",
    withTimezone: true,
  })
    .notNull(),
  expiresAt: timestamp("expires_at", {
    mode: "date",
    withTimezone: true,
  })
    .notNull(),
  consumedAt: timestamp("consumed_at", {
    mode: "date",
    withTimezone: true,
  }),
})

/**
 * Distinct papers scrolled by an anonymous reader, keyed by both the reader's
 * cookie (`reader:<id>`) and the hashed client IP (`ip:<sha256>`). Swept after
 * 90 days alongside impressions.
 */
export const guestViewsTable = pgTable("guest_views", {
  subject: text("subject").notNull(),
  paperId: text("paper_id").notNull(),
  seenAt: timestamp("seen_at", {
    mode: "date",
    withTimezone: true,
  })
    .notNull(),
})

// Migration source only. New reader state is never written here.
export const readerStateTable = pgTable("reader_state", {
  id: text("id").primaryKey(),
  stateJson: text("state_json").notNull(),
  updatedAt: timestamp("updated_at", {
    mode: "date",
    withTimezone: true,
  })
    .notNull(),
})
