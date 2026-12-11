- 2026-04-11: `oxlint` panics when linting files outside the repository root (`path is expected to be under the root`). Keep lint fixtures under `cwd()` for rule tests.
- 2026-05-09: `bun run build` works after `bun install`, but the current TanStack Start/Nitro server path still serves an empty renderer template in this repo while `vite dev` serves the interactive client correctly. Verify both dev and production entry behavior before depending on Start SSR here.
- 2026-05-09: The paper feed now persists reader reactions in `./data/pglite-reader-state` by default, so browser/prod checks can inherit earlier likes, saves, views, and recommendation signals across server restarts unless that directory is cleared.
- 2026-05-09: OpenAlex catalog requests are serialized and cached in-process for 24 hours per topic/order; set `OPENALEX_MAILTO` so requests enter the provider's identified polite pool.
- 2026-05-10: `bun run test:coverage` selects by path argument, so a test under `src/routes/` (e.g. `src/routes/__root.test.tsx`) never runs in `validate`; only `src/lib`, `src/api`, `src/features`, `src/routes/api/**` and top-level `src/*.test.ts` are covered.
- 2026-06-13: `TypeError: Response body object should not be disturbed or locked` (undici) crashes `vite dev` when the browser aborts a document request mid-stream — e.g. clicking a sign-out that calls `globalThis.location.assign` while RPC traffic is in flight. It is dev-only: the built Nitro server handles the same flow. Reproduce in `build` + `preview` before chasing it in source.
- 2026-06-13: A TanStack Start file route can carry server-only logic as `server: { handlers: { GET: () => Response } }`; the module is then absent from the client graph and `beforeLoad`/`loader` stay client-safe. Use it for actions that set `Set-Cookie` on a document navigation.
- 2026-06-13: `TanStackDevtools` in `src/routes/__root.tsx` was mounted behind `isClient` only, so the launcher badge shipped into the production bundle and sat on top of the deck's bottom action bar. Gate every dev-only surface on `import.meta.env.DEV && isClient`; otherwise it also poisons screenshots and every visual critique.
- 2026-06-13: A Tailwind `line-clamp-*` utility loses to a later `block` on the same element (equal specificity, source order decides), so a clamped teaser silently grows to many lines and ragged list heights follow. Drop `block` and let the clamp own the display, or make the parent `flex flex-col`.

## 2026-06-13 — a flex child centred with `justify-center` loses its head

`justify-content: center` inside a scroll container pushes overflowing content
past the _top_ edge, where it cannot be scrolled back into view. A long abstract
in the deck silently lost its first lines. `margin: auto` on the child centres
when it fits and keeps the whole block reachable when it does not.

## 2026-06-13 — X's ranking weights are ratios on probabilities, not signal counts

`xai-org/x-algorithm` (`home-mixer/params/param.rs`) publishes like 0.708,
open-link 0.2, dwell 0.05, continuous dwell 0.0075/s, click-dwell 0.385/s,
not-dwelled −0.02 and not-interested −55.72. Those multiply _predicted
probabilities_, so a ranker that follows X must price a propensity (what the
reader did per similar paper shown), never a count of signals. X lets a
30-second dwell (0.05 + 0.225) outrank a bare link click (0.2); since
2026-12-05 the ladder does too, and only reading at the source (click-dwell)
outranks a like. The one ratio that cannot be carried over is not-interested:
it is tuned against a model that predicts it at near zero, and an estimator
built on a handful of impressions would bury a whole topic on one hide.
A CSS `filter: blur()` on a full-bleed background div fades its own edges, so
pair it with a slight `scale(105%)`; otherwise the viewport shows a pale frame on
every side that reads as a bug.

Blur radius is a budget, not a taste: features smaller than roughly twice the
radius vanish. At 12px the drawn broadsheet became flat grey, at 4–5px the column
gutters, headline bars and halftone block survive as structure. Choose the radius
from the smallest feature you need the reader to feel.

Text columns inside a link are legal and useful: `md:columns-2` on a paragraph
inside `<a>` gives a real broadsheet measure without splitting the anchor.

Onboarding opens on a "Welcome to AcademiTok" dialog that covers the picks, then one
scrollable list of 15; "Print edition" unlocks at five keeps — browser automation must
press "Continue" (or Escape) first, or every Keep click lands on the dialog.

- 2026-12-02: OpenAlex's dehydrated `primary_location.source` carries `type` (`journal`, `repository`, `conference`) and `is_core` (the CWTS core set) — the only venue-quality signal a work record gives without a second request. Core is broad (it lists MDPI titles such as `Smart Cities`), so the slide says "Established journal", never "top journal". Per-work tags are `keywords[].display_name`, and `doi` is the stable link when `best_oa_location.landing_page_url` is missing.
- 2026-12-05: OpenAlex has a real taxonomy on every work (`primary_topic` → subfield → field, 252 subfields in 26 fields, a subfield's first two digits being its field) and it filters on it: `primary_topic.field.id:17`, `primary_topic.subfield.id:3314|3316`, negation as a separate clause (`primary_topic.subfield.id:!1702`). It cannot OR across attributes. A text `search` for a topic word sorted by date returns mostly zero-citation works dated in the future; always add `to_publication_date:<today>`.
- 2026-12-05: OpenAlex cursor paging (`cursor=*`) now answers 401 without an API key past the first page; numbered paging (`page=N`, up to result 10,000) needs none. Without a key all requests from one address share $0.10 a day at $0.0001 per list request (see the `x-ratelimit-*` response headers); a free key (`api_key=`) has its own $1. `select=` cuts a 100-work page from megabytes to a few hundred kilobytes.
- 2026-12-05: Drizzle 0.45 does top-N-per-group in one typed query: `.from(sql\`jsonb_array_elements_text(...) AS wanted(topic)\`).crossJoinLateral(subquery.as("best"))`with`select({ best: best._.selectedFields })`. Pass a long id list as one JSON parameter (`id NOT IN (SELECT jsonb_array_elements_text(${json}::jsonb))`), not as an expanded`IN (...)`: a list repeated per branch runs into Postgres's 65,535-parameter limit.
- 2026-12-05: `ALTER TABLE … ADD COLUMN IF NOT EXISTS x text GENERATED ALWAYS AS (…) STORED` works on PGlite and Postgres alike and gives a jsonb expression a plain indexable column (`papers.primary_topic`); Drizzle's `.generatedAlwaysAs(sql\`…\`)` keeps it out of inserts.
- 2026-12-09: Tailwind 4 type tokens carry their own tracking and leading: `--text-meta`,
  `--text-meta--letter-spacing`, `--text-meta--line-height` in `@theme` give one `text-meta` class,
  and a later `tracking-[…]`/`leading-…` still overrides it. `@custom-variant short (@media
  (max-height: 32rem));` gives a named `short:` variant that wins over `md:` (custom variants are
  emitted after the built-ins). `lucide-react` icons take a rem string (`size="1.25rem"`), so they
  scale with the root on a 4K panel like everything else.
- 2026-12-09: Tailwind's `border-2`, `outline-2` are literal pixels; on a canvas wider than 1920px
  the root font grows but they do not. Heavy rules and focus rings are `[0.125rem]` for that reason.
- 2026-12-10: OpenAlex lists a one-line editor teaser as `abstract_inverted_index` for some
  _Science_/_Nature_ works (W4399848789 "GPTs are GPTs": ten words). `has_abstract:true` does not
  filter them; ingestion drops abstracts under 25 words (`minAbstractWords`).
- 2026-12-10: `touch-action: pan-y pinch-zoom` (`touch-pan-y touch-pinch-zoom`) disables the
  browser's double-tap zoom without blocking pinch zoom or vertical scroll-snap, so a slide can
  read its own double taps and horizontal swipes. Handler tests dispatch a native `Event` with
  touch payload properties; desktop WebKit and Firefox do not expose Chromium's `Touch` constructor.
- 2026-12-10: Add both `motion/react` and `motion/react-m` to Vite's `optimizeDeps.include`.
  Discovering them during Vitest browser execution reloads the iframe and can leave motion
  hooks using a different React dispatcher (`Invalid hook call`). Prebundling both avoids the
  reload; clearing caches alone is not the fix.
- 2026-12-10: Tailwind 4 emits `wrap-anywhere` (`overflow-wrap: anywhere`), not
  `overflow-wrap-anywhere`. The latter silently emits no CSS. Use the real utility with
  `min-w-0`/`minmax(0,1fr)` to prevent long scientific titles or tags from widening grid tracks.
- 2026-12-10: The built preview sends Secure reader cookies even with runtime
  `NODE_ENV=development`. Chromium accepts them on HTTP loopback; WebKit needs local HTTPS.
  Test the production-style cookie flow over HTTPS rather than weakening cookie flags.
- 2026-12-10: React Grab's development overlay can own a mobile tap (`data-react-grab`
  intercepts it), while the production opener opens normally. Gate the loader on
  `matchMedia('(pointer: fine)')` rather than changing application gesture handlers.
- 2026-12-10: Python `eval` exposes the Playwright `browser` extension directly. `browser.open()`
  and `tab.screenshot()` return the actual image to the active model; no model-routing shell helper
  is necessary for visual checks. `tab.run` executes in the extension runtime, not the page: use
  `await page.$eval(...)` inside it for DOM/CSS assertions. In this runtime, `tab.evaluate` with
  a JavaScript function-expression string returned `{}` rather than the function's return value.
- 2026-12-11: In JavaScriptCore (Bun), `for…of` and `.entries()` over a typed array go through
  the generic iterator (`arrayIteratorNextHelper` in a CPU profile) and cost about five times an
  indexed `for` loop; so does `copyWithin` on a 24-element array. In the ranker's inner loops,
  index.
- 2026-12-11: `bun --cpu-prof-md --cpu-prof-dir=<dir> run <script>` writes a grep-friendly CPU
  profile. Inlined functions are charged to the wrong line, so trust totals per function, not lines.
- 2026-12-11: PGlite runs one statement at a time and queues the rest. Summing the duration of
  statements issued together counts the queue several times (four parallel 0.8 ms queries read as
  2 ms each); time the span in which any statement is outstanding instead.
- 2026-12-11: `dprint fmt` takes files or quoted globs (`"src/db/*.ts"`), not directories: a
  directory formats nothing and exits 14.
- 2026-12-11: postgres.js `unsafe(sql, params)` serialises a parameter cast `$1::jsonb` as JSON,
  so a string that is already JSON is encoded twice. Cast through text: `$1::text::jsonb`.
- 2026-12-11: Homebrew's Postgres 14 is on this machine (`initdb`, `pg_ctl`); a throwaway cluster
  in `/tmp` on a spare port is enough to run `scripts/bench-feed.ts --database-url …` against the
  storage production uses. Bun cannot count allocations; build the script for Node
  (`bun build --target=node --packages=external`) and it samples them with V8's heap profiler.
- 2026-12-11: `EXPLAIN (ANALYZE)` reads the clock twice per row per node, so a node rescanned
  hundreds of times looks several times dearer than it is. `EXPLAIN (ANALYZE, TIMING OFF)` still
  reports Planning Time and Execution Time; to apportion a statement's cost, run variants of it
  uninstrumented, round-robin, and compare medians.
- 2026-12-11: PGlite plans a statement on every execution. A pool read with a nested
  `NOT EXISTS` over `reactions` took about 0.3 ms to plan against 0.06 ms without it, four times
  a page. Ids the application already holds cost almost nothing to plan as one JSON list. For
  the reader's impressions a per-row `NOT EXISTS` probe beat a hashed `NOT IN (SELECT …)` for
  every reader measured.
- 2026-12-11: A base-against-head benchmark needs no second worktree:
  `git archive <sha> | tar -x -C /tmp/x`, link this checkout's `node_modules` into it, and run
  `scripts/bench-feed.ts` there (12 s). With `--golden` on both sides it is a byte-level check
  that a query change serves the same feed. A Postgres 14 cluster made with `--locale=C` writes
  the same golden file as PGlite.
- 2026-12-11: `validate`'s coverage figure is taken over 148 statements in all, so its 99% says
  nothing about the ranker, the repository or the catalog; what covers a change there is the
  tests written for it.
- 2026-12-11: Drizzle 0.45's `inArray` takes a `ReadonlyArray`, `notInArray` a mutable array
  only; `not(inArray(column, values))` avoids the copy.
- 2026-12-11: oxlint here wants a helper that captures nothing at module scope
  (`unicorn/consistent-function-scoping`), and a function with a doc block to document every
  parameter and its return (`jsdoc/require-param`); the test files' module-level helpers carry
  no doc block.
- 2026-12-11: `vi.useFakeTimers({ toFake: ["Date"] })` with `vi.setSystemTime` moves the
  repository's clock while PGlite keeps working, so retention can be tested in one runtime
  without ageing rows through SQL.
- 2026-12-11: Booting against Postgres prints nine NOTICEs (`column … already exists,
  skipping`) through postgres.js's default `onnotice`: the boot DDL re-adding base columns.
