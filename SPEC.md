# AcademiTok: Build Specification

> Status: core feed shipped; launch hardening and optional work in `TASKS.md` · Owner: feed

## 1. Product

A short-form, full-screen, swipe-native feed of **academic papers**, dressed as an **old-school
newspaper broadsheet**. The reader meets one paper per screen, reacts in under a second, and the
feed adapts: topic weight, author/venue affinity, and content similarity move with every
impression, dwell, like, save, hide and open.

Positioning sentence: _"TikTok's rhythm, a newsroom's typography, a researcher's firehose."_

Success = a reader saves 1-3 papers per 100 impressions without filtering manually, and the
composition of the feed visibly shifts toward what they actually read.
Reader-facing copy calls them **papers**, and the saved collection **Saved papers**. The newspaper
is the typography, not an archive metaphor: no clipping, morgue or filing language in headings,
messages, accessibility labels, sharing, downloads or install shortcuts.

## 2. Non-goals (explicitly cut)

- No social graph, comments, follower counts, or profiles in P0-P2.
- No PDF hosting, full-text extraction, or highlight rewriting. Metadata + link out only.
- No LLM summarisation in P0 (abstract-derived dek only). Revisit in P2 behind a flag.
- No native mobile app. Responsive web, mobile-first; gestures degrade to buttons.
- No collaborative filtering across users until there are users.
- No recommendation "training jobs". Learning is online and per-reader.

## 3. Current state: keep or restart

The repo is an Effect/TanStack template with a working paper-feed prototype on branch
`feat/paper-feed-newspaper`. Audit result:

| Area                                                          | Files                                                                      | Verdict                             | Reasoning                                                                                                                                                                |
| ------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Runtime stack (Effect, TanStack Start, Drizzle/PGlite, atoms) | whole `src/`, `vite.config.ts`                                             | **KEEP**                            | Validated, instrumented, matches repo patterns. No reason to fight it.                                                                                                   |
| Contracts                                                     | `src/api/paper-schema.ts`                                                  | **KEEP + EXTEND**                   | Effect Schema is the right boundary. Add `Impression`, `FeedPage`, `Cursor`, `OnboardingPicks`.                                                                          |
| Reaction reducer                                              | `src/features/papers/reactions.ts`                                         | **KEEP**                            | Correct event-sink shape: append, toggle, dedupe.                                                                                                                        |
| Scoring core                                                  | `src/features/papers/recommendation.ts` (`topicWeights`, decay, rationale) | **KEEP AS BASELINE**                | The decayed topic-affinity idea is sound. It becomes one term in a larger scorer.                                                                                        |
| Single-shot sort as the feed                                  | `buildFeedItems()` returning one fully sorted catalog                      | **REPLACE**                         | Root cause of the fake feed. A global sort of everything is not a feed: it repeats, has no exploration, no diversity, no paging.                                         |
| Infinite deck by duplication                                  | `cycleIndex` re-mapping in `src/routes/-index/app.tsx`                     | **DELETE**                          | Cycles the same N papers. This is the prototype's biggest lie.                                                                                                           |
| Catalog resolution per request                                | `resolveCatalog()` in `application.ts` calling OpenAlex on every snapshot  | **REPLACE**                         | No cache, no upstream budget, no dedupe, no persistence. Becomes `PaperCatalog` service with DB pool + TTL refresh.                                                      |
| Reader persistence                                            | `src/db/reader-state-repository.ts`, `reader_state` table                  | **KEEP, SPLIT LATER**               | Single JSON blob is fine for one reader. Split into `reactions`/`impressions` tables when multi-reader or aggregation lands (threshold: >5k reaction rows or >1 reader). |
| Feed UI shell                                                 | `FeedDeck`, `FeedStateSlide`, `PaperSlide`, `EdgeDrawer`                   | **REBUILD LAYOUT, KEEP PRIMITIVES** | Drawer and state slides are reusable. The deck's duplicate-cycle and the panel `78vh` viewport are wrong.                                                                |
| Newspaper styling                                             | warm oklch paper tokens + Georgia body in `src/styles.css`                 | **KEEP + EXTEND**                   | Good foundation, too timid. Needs display scale, rules, stamps, folios, halftone texture.                                                                                |
| Todo feature + todo docs                                      | `src/features/todos/`, `docs/app/todo-*`                                   | **RETIRED**                         | Template residue, removed in one cleanup commit once the feed was green.                                                                                                 |
| Repo identity                                                 | `README.md`, `package.json` name `effect-tanstack-start`                   | **REPLACE**                         | Product docs must describe AcademiTok.                                                                                                                                   |

**Verdict: refactor, not rewrite.** The plumbing is correct and expensive to redo; the feed model
is what is wrong, and it is ~3 files.

## 4. Surfaces

```
┌──────────────────────────────────────────────┐
│  /                     full-screen feed deck │  P0
│  /desk                 account, share        │  P0 (drawer, not route)
│  /saved                saved papers          │  P2 (route)
│  /trending             the deck, trending    │  P1 (route)
│  /paper/$id            permalink (shared)    │  P2 (route)
│  /privacy              privacy and contact   │  P1 (route)
└──────────────────────────────────────────────┘
```

The desk stays an **edge drawer** (swipe in from the left, `Esc` closes) so the feed never loses
its full-screen contract. Its top holds Close and nothing else; below it are two buttons and a
link (§5.6).

The document itself never scrolls. The deck scrolls inside its sheet, and the printed pages
(`/saved`, `/paper/$id`, `/privacy`) scroll inside their own `main`, so content below the fold
stays reachable while the deck keeps the viewport.

**Every full-screen surface is as tall as what the browser shows, not as tall as the layout.**
The deck, the printed pages, sheets and the desk are `h-app`: `var(--app-height, 100dvh)`.
`100dvh` is right wherever the browser reports its own chrome; `useAppHeight` (mounted by `Page`)
tightens it to `visualViewport.height`, because a toolbar that floats over the page (iOS 26
Safari), an in-app web view and a software keyboard cover part of the layout viewport without
resizing it, and the rail pinned to the bottom edge would sit under them. Pinch zoom
(`scale ≠ 1`) is magnification and changes nothing. With that height the slide is a flex column
that cannot overflow: the rail is fixed, the abstract takes whatever lines are left, and a short
screen drops furniture before content (§5.3). `FeedDeck.test.tsx` holds the contract on fifteen
screens from a folded phone (280×653) to a 4K TV, in Chromium, Firefox and WebKit.

`/saved` prints one blue bookmark as its icon-only heading, accessibly named **Saved papers**,
with no visible title, subtitle, archive label or saved-count folio. When empty its only message is
**No papers saved yet**: no explanation and no call-to-action.
The normal back navigation remains; populated collections keep topic filters and remove/undo
without displaying saved totals. A saved paper is a row whose headline is its one link: it opens
the paper's own site in a new tab (and records `open-site`, like the deck). There is no "Source"
label and no page in between. **Saved papers live in the reader's account in the database and
nowhere else: nothing exports or downloads them**: no BibTeX, no citation copy, no file.

The app is also installable: `public/manifest.json` declares scope, standalone display, any
orientation and a white theme and launch colour (the paper), and a hand-rolled `public/sw.js` precaches the shell. The worker skips `/api/`
by construction (an RPC answer must never be replayed from cache), and registration is gated on
`import.meta.env.PROD` so no dev server can serve a stale shell.

Every rendered document carries exactly one `Content-Security-Policy`, and the app sends it, not
the proxy: only the renderer knows the nonce it printed on the scripts it inlines for hydration.
`src/router.tsx` mints a nonce per request, TanStack Start prints it on each inline script, and
the root route sends the policy `src/content-security-policy.ts` builds: `default-src 'self'`;
`script-src 'self' 'nonce-…'` with neither `'unsafe-inline'` nor `'unsafe-eval'`;
`style-src 'self' 'unsafe-inline'` (the interface animations write inline styles);
`connect-src 'self'`; and `frame-ancestors 'none'; base-uri 'none'; form-action 'self';
object-src 'none'`. The browser's PostHog and Sentry clients are compiled in from `VITE_*`
constants and the policy is derived from the same constants: a build with neither reaches nothing
but its own origin, and a build with one names exactly the hosts that client calls plus
`worker-src 'self' blob:`. Responses that are not documents carry no policy and `vite dev` sends
none. `deploy/Caddyfile` keeps HSTS, `nosniff`, `X-Frame-Options`, `Referrer-Policy` and
`Permissions-Policy` and must not set a policy of its own.

## 5. Interaction spec

### 5.1 Deck contract

- Deck is `100dvh`, `overflow-y: auto`, `scroll-snap-type: y mandatory`, one child per paper with
  `scroll-snap-align: start`.
- Exactly one paper at rest. Nothing else on screen except the rail, folio and masthead strip.
- The nameplate never scrolls away. Under it, one line holds the edition tabs (For you ·
  Trending) and the Filter opener; while the deck is narrowed a second line prints every condition
  as a removable pill (§5.7). No page title, folio line or count repeats them.
- Only the visible slide ±1 is mounted with full content; neighbours render a skeleton (windowing).
- No paginated scrolling inside a slide. If the abstract is long, it is truncated with `…` and the
  full text lives at the source link or the P2 permalink.

### 5.2 Navigation and actions

| Input                                               | Action           | Notes                                                                   |
| --------------------------------------------------- | ---------------- | ----------------------------------------------------------------------- |
| Swipe up / wheel down / `ArrowDown` / `j` / `Space` | next paper       | `Space` respects focused element                                        |
| Swipe down / wheel up / `ArrowUp` / `k`             | previous paper   | Re-emitting `previous` never re-arms the impression                     |
| Double-tap / double-click / `l` / rail heart        | like             | needs an account (§5.8); the heart prints red; a double tap only likes  |
| `s` / rail bookmark                                 | save             | needs an account (§5.8); the bookmark prints blue; no notice            |
| `h` / rail eye-slash                                | hide             | removes from feed, topic affinity penalty, Hidden notice with Undo (5s) |
| `o` / the rail's "Read the paper" / swipe left      | open source      | new tab, `rel="noopener noreferrer"`, tracked; the sheet is no link     |
| a tag pill on the sheet                             | narrow the deck  | adds the specific tag to `tags`, never changing `topics` (§5.7)         |
| `d` / nameplate menu                                | open desk drawer | focus trap, `Esc` closes                                                |
| `?`                                                 | shortcut sheet   | focus trap, `Esc` closes, rows read the key table                       |

The rail is a band under the sheet, aligned to the text column: like, save, share and hide stamps
and then "Read the paper", the one solid-ink control (an arrow up and to the left: a link that
leaves, pointing the way the swipe that opens it goes), at the leading edge; previous/next chevrons at the trailing edge. A hairline closes the
paper **under** the rail, never above it: a rule between the text and its actions read as the
start of the next paper (reader feedback). Below 22.4rem (a folded phone) the five actions fill
the bar and the chevrons drop out; the deck pages by swipe. Notices float above the rail, never
on it. Deck shortcuts are off while the onboarding picks hold the screen.

**First visit, touch screens: the swipe coach.** A fresh reader is taught the swipe once, without
a word. When the deck first appears after the onboarding picks, on a coarse pointer, the whole page
blurs behind a light veil and a fingertip carrying a left arrow presses at the right, sweeps to
the left on the iOS sheet curve and lifts, three times, with two fainter copies trailing it as
motion blur. No banner, no text. The veil takes no press: any touch, key or wheel lifts it and the
touch goes on to the deck, so the reader's first swipe is the lesson's last step; otherwise it
lifts when the last sweep ends (about 5 s). Under Reduce Motion the fingertip rests and the veil
lifts after 2.4 s.

"Fresh" is decided by the server, not the browser: only a page load that began with the
onboarding picks (no reader cookie, or a reader who never set a front page) and whose session is
anonymous qualifies, so a returning reader or an account never sees it. On top of that it is
claimed once per browser (`localStorage`, `academitok_swipe_hint_seen`), so signing out (which
mints a fresh reader) does not teach it twice. A mouse has the rail's "Read the paper" and is
shown nothing.

### 5.3 Slide anatomy (the paper)

```
┌─────────────────────────────────────────────────┐ full-bleed nameplate band
│ [≡]               AcademiTok               [▥]  │ desk opener · wordmark · saved papers
├─────────────────────────────────────────────────┤ heavy ink rule
│  FOR YOU   TRENDING                   [FILTER·2] │ edition tabs · filter opener
│  (COMPUTER SCIENCE ×) (LARGE LANGUAGE MODELS ×) CLEAR │ only while narrowed (§5.7)
├─────────────────────────────────────────────────┤
│  ┌───────────────────────────────────────────┐  │
│  │ COMPUTER SCIENCE · 412 CIT · 6 MIN        │  │ kicker, caps, 0.2em tracking
│  │                                           │  │
│  │ Scaling Sparse Mixture-of-Experts         │  │ display serif, ≤27ch, one screen
│  │ Routing Without Token Collapse            │  │
│  │ A. Author, B. Author et al. · 2025        │  │ byline: first two authors, year
│  │ NATURE                                    │  │ venue, by name
│  │                                           │  │
│  │ abstract, fitted to the height left       │  │ body, 1.45 leading
│  │                                           │  │
│  │ (SPARSE ROUTING) (MOE) (AI)               │  │ tag pills, one line, never wraps
│  └───────────────────────────────────────────┘  │ sheet: one centred column, 44rem
│  ♥  ▢  ↑  ⊘  [↖]                       ⌃   ⌄    │ rail: like, save, share, hide, read; pager
├─────────────────────────────────────────────────┤ hairline under the rail
└─────────────────────────────────────────────────┘
```

Rules: one paper per screen, nothing scrolls out of the sheet; headline ≤ 3 lines at
100dvh × 390px; no access badge, rationale or record rail; every fact comes from real metadata,
never invented. Nothing is a readout: the order of the deck is the only explanation of why a paper
is here.

- **Byline**: the first two authors and the year; a longer list ends in "et al.", and a paper
  whose source lists no authors prints the year alone.
- **Venue**: the journal or server the paper appeared in, printed by name under the byline
  (`Nature`, `arXiv`): no stamp, no standing claim. The pool still records whether the venue is in
  the CWTS core set (`established_journal`); the slide does not print it.
- **Tags**: up to ten specific, non-topic tags derived from the source's keywords and specific
  primary subfield (never secondary broad topics and never any of the 27 broad topic names), as
  pills clipped to one line so they never take height from the abstract. In the deck each pill is a
  control that narrows the deck by tag (§5.7).
- **Source link**: "Read the paper" in the rail and a swipe to the left are the only ways out. The sheet is
  read, not pressed: a tap on the abstract does nothing, a double tap likes. A clipping without a
  link that addresses the work prints no prompt, ignores the swipe and records no open.

The saved shelf and the permalink print the same venue and tags; there the tags are print.

On a short screen (`max-height: 32rem`, a phone on its side) the headline widens to 48ch and
clamps at three lines; the kicker, the venue line and the tags drop
out, and the filter pills under the nameplate fold into the Filter opener's count, so the abstract
keeps its lines.

### 5.3a The field the deck is printed on

One pre-blurred crop of the reference newspaper (`public/newsprint.webp`) fills the viewport,
without tiling on wide screens. The masthead always spans the viewport, and the centre column reaches
the bottom edge. Below 48rem the feed spans the same width as the masthead and the texture is shown
only in the masthead; from 48rem up the sheet is `min(92%, 52rem)` wide, so a wide screen shows
more newspaper, not a longer line. At every width the nameplate band is three cells: the reading
desk opener at the leading edge, the wordmark centred, saved papers at the trailing edge,
drawn as a blue book with a ribbon so the shelf is not mistaken for the rail's save.
From 48rem the surrounding field multiplies the newsprint texture with `--color-paper-deep`, so it
recedes behind the pure-white reading column. Below that width the paper fills the viewport, with
no field to darken. The side cells are 44pt squares, so nothing can cover the wordmark. The feed
banner has no heavy bottom rule separating it from the deck; printed-page headers keep their rule.

Above a 1920×1080 canvas the root font size scales with the screen
(`max(100%, min(0.8333vw, 1.4815vh))`). Every size in the design system is rem-based, icons
included, so a 4K panel lays out exactly like a 1080p one at twice the size (a ~91px headline on a
~1660px sheet) instead of printing a postage stamp in the middle of the wall. Below that canvas the
reader's own font size is untouched.

### 5.4 Newspaper identity (design tokens)

Extend `src/styles.css` `@theme`; never hardcode colour in components.

| Token                | Value       | Use                                                   |
| -------------------- | ----------- | ----------------------------------------------------- |
| `--color-ink`        | `#0b0b0b`   | headline, body, stamps                                |
| `--color-ink-muted`  | `#4f4f4f`   | kicker tail, secondary lines                          |
| `--color-paper`      | `#ffffff`   | sheet ground, nameplate, pager                        |
| `--color-paper-deep` | `#c8c3ba`   | the darker newspaper outside the reading column       |
| `--color-rule`       | `#0b0b0b`   | heavy rules                                           |
| `--color-rule-soft`  | `#6b6b6b`   | hairlines inside a sheet                              |
| `--color-stamp`      | `#0b0b0b`   | alias of ink                                          |
| `--color-ink-red`    | `#c8102e`   | a like; a skipped onboarding pick; a hidden topic     |
| `--color-ink-blue`   | `#1d4ed8`   | a save; a kept onboarding pick; a topic or tag filter |
| `--radius-*`         | `0rem`      | squares, except pills (`rounded-full`)                |
| `--shadow-*`         | `none`      | depth comes from rule weight                          |
| `--text-meta`        | `0.6875rem` | kickers, folio, tags, stamps: the 11px floor          |
| `--text-control`     | `0.75rem`   | every control label                                   |
| `--spacing-touch`    | `2.75rem`   | 44pt: the smallest control edge                       |

Ink on paper, plus two spot inks: red marks a like, a skipped pick and a hidden topic; blue marks a
save, a kept pick and a topic or tag filter, including the saved-page and shelf bookmarks. These
controls use their inks before selection too; a pressed control or active filter pill inverts to
paper on its ink.
A pressed like or save is answered by its colour alone, never by a notice. No unrelated furniture
takes an accent. No scrollbar is drawn anywhere
(`scrollbar-width: none`, `::-webkit-scrollbar`): the deck pages by swipe, wheel and keys.
There is no dark mode; the paper is printed once. `--font-masthead` is Chomsky (SIL OFL) and is used
for the nameplate and nothing else; `--font-display`/`--font-body` are Times New Roman; `--font-label`
is the system serif set in caps for kickers.

### 5.5 Motion

Native scroll-snap moves the deck; no script drags it. Framer Motion supplies interruptible
springs, exits and gesture feedback inside the design system. `foundation/motion.ts` names every
spring, fade and distance: surfaces settle without overshoot; only reaction glyphs and the
double-tap heart bounce. Sheets rise from the bottom on phones and settle as cards on wide
screens; the desk slides from the leading edge. Both fade their scrim, drag shut and release focus
as soon as they close, while their inert exit finishes. Filter pills, notices, saved rows and
loading states enter and leave instead of popping. The active clipping's text settles without
moving its snap boundary; source swipes follow the finger and a hide slides the text away.

Every control built from `controlClass` shares one delegated press listener (scale .97, then
spring back), loaded with the animation engine after hydration. Server markup starts visible;
until the engine arrives controls still work and surfaces stay at rest. First paint fades the
line and clipping in after the nameplate without changing geometry. Reduce Motion removes
travel, scale and smooth scrolling, leaving opacity feedback. Cross-document navigations fade
where the browser supports View Transitions.

### 5.6 Interface standard

The newspaper is the look; Apple's Human Interface Guidelines are the floor under it
(`docs/design-system/rules.md` § 8).

- **One control recipe.** Buttons, links drawn as buttons, glyph stamps and choice sets share
  `foundation/control.ts`: 44pt on both edges, caps label, press stamp, rem focus ring, pressed
  state from `aria-pressed`. One `primary` per screen.
- **Navigation where Apple puts it.** The deck: desk opener leading, saved papers trailing.
  Every printed page (`/saved`, `/paper/$id`, `/privacy`, sign-in, not found, error): a back
  control at the leading edge, visibly labelled only **back** and accessibly named for its
  destination ("Back to front page"), with the page's one extra action trailing.
- **The desk is two buttons, a link and a coffee.** Sign in (or Sign out, the address under it),
  Share AcademiTok, which opens the share sheet or copies the link, Ko-fi's own red "Buy me a
  coffee" button (served same-origin from `public/kofi.png`), and Privacy and contact. Close is
  the only thing above them. Filters open from the line under the nameplate and saved papers
  from the nameplate, and from nowhere else; Trending is a tab under the nameplate.
- **Pop-ups are one sheet.** The welcome card, the filter sheet, the sign-in sheet and the shortcut
  sheet are all `Dialog`: title row, scrolling body, pinned footer, focus trapped, Escape closes.
  Header and footer must fit the available viewport, including safe areas and the keyboard;
  only the middle content scrolls. Clear and Show papers remain entirely visible and clickable
  on 320×568 and 375×667 phones, upright and in landscape, while every topic and tag is reachable.
- **Undo over confirm.** Hide and remove act at once and offer Undo in a notice.
- **Every screen.** 320×568 upright and on its side up to a 4K TV; safe-area insets respected;
  `src/component/Responsive.test.tsx` holds the 44pt floor and the no-sideways-scroll rule there.
  A pill draws 32pt tall and reaches 44pt with an invisible hit area.

### 5.7 Filters

A deck is a `FeedQuery`: an order, any number of topics, any number of hidden topics, any number
of tags and a year range. A paper is in it when its primary topic is one of the topics (none
chosen: any) and none of the hidden ones, it carries one of the tags, compared without case (none
chosen: any), and its year lies from the From year through the To year (either blank: open). The
filter sheet edits a draft: Order (For you · Latest · Most cited, segmented; absent on trending,
whose order is the edition), Topics (27 broad discipline pills, any number), Hide topics (the same
27; choosing a topic in one list drops it from the other), From year and To year (four digits or
blank; "Show papers" waits until both read as years in order), and Tags (specific non-topic tags
that subdivide the chosen topics from the pool, merged with any tags picked from papers; up to ten
selected at once), and reprints the deck once, on "Show papers". Topics and tags never overlap:
`FeedTag` rejects every broad topic name, and a tag pressed on a slide only ever adds itself to
`tags`, never changing `topics` or `excludedTopics`. The opener is a bare funnel at
the trailing edge of the line under the nameplate: no word, no box, filled while anything narrows
the deck. While it does, that line prints what narrows it as pills (order, topics and tags in blue, "No
<topic>" in red, years as "2015-2020", "Since 2015", "Until 2015" or "2015"), each removing itself,
plus Clear. In the filter sheet Topics and Tags print in blue and Hide topics in red, inverting to
solid blue or solid red when chosen; slide tag pills print in blue. A narrowed deck that holds nothing says so and offers Clear filters. A signed-in reader's
filters are kept with their account (`accounts.deck_query`): the first page of every deck they ask
for replaces them, and both editions open on them, For you with its kept order and Trending with
its own. Without an account nothing is kept: For you and Trending always open whole.

### 5.8 Accounts: likes, saves and reading past five papers

A like or a save is something a reader keeps, so it is tied to an account. Without one, the heart,
the bookmark, a double tap and `l`/`s` open the sign-in sheet, which says only "Sign in", instead
of reacting. The server holds the same rule: `react` fails with `SignInRequired` for a like or save
given by a reader with no account, and the client answers that refusal with the same sheet. A
reader may still take back a like or save made before the rule. Hide and source opens stay open to
everyone; they tune the feed and keep nothing.

An anonymous reader may scroll at most five distinct papers without an account (`anonymousPaperLimit`
= 5), owned by the one-year `HttpOnly` `academitok_reader_id` cookie (`reader:<id>`). A network address
never supplies another reader's allowance. A feed snapshot or prefetch does not spend the allowance:
the client records a paper only after it becomes visible. For both For you and Trending, a fresh
reader's first snapshot is capped at its remaining allowance, initially five papers; changing edition
does not create a second allowance. Refreshing the page preserves the count through the cookie, and
clearing cookies starts a new anonymous reader as specified in §17.1. Once five papers have been
scrolled, scrolling past the fifth paper or reloading opens the sign-in sheet automatically and the
server serves no further papers (`accountRequired: true`, `nextCursor: null`) until the reader signs in.
This required gate cannot be closed by a Close button, Escape, tapping outside it or a downward gesture.
Only the sign-in sheet accepts interaction while it is open; background controls are inert, and focus
stays inside the modal. Its Privacy and contact link opens in a new tab so reading the notice
does not navigate away from the required gate. Successful authentication closes it and restores
background interaction. A sign-in sheet opened voluntarily by the menu or a like/save remains
dismissible.

## 6. Data model

```mermaid
erDiagram
  PAPER ||--o{ PAPER_TOPIC : tagged
  PAPER ||--o{ IMPRESSION : shown_in
  PAPER ||--o{ REACTION : reacted
  READER_PROFILE ||--o{ REACTION : emits
  READER_PROFILE ||--o{ IMPRESSION : sees
```

Drizzle (`src/db/schema.ts`):

| Table             | Key columns                                                                                                                                                                                                                                                                                                                               | Note                                                                    |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `papers`          | `id` (DOI or source id, PK), `title`, `abstract`, `summary`, `year`, `published_on`, `venue`, `established_journal`, `authors jsonb`, `topics jsonb`, `primary_topic` (generated: first topic), `tags jsonb`, `citations`, `read_minutes`, `site`, `source`, `external_url`, `is_open_access`, `allowed_institutions jsonb`, `fetched_at` | Local pool; feed writes it, `/saved` and permalinks read it             |
| `catalog_streams` | `topic`, `ordering` (PK together), `pages`, `exhausted`, `head_fetched_at`                                                                                                                                                                                                                                                                | How far each stream of each topic has been read (§7)                    |
| `impressions`     | `id`, `reader_id`, `paper_id`, `shown_at`, `dwell_ms`, `position`                                                                                                                                                                                                                                                                         | One row per slide that entered viewport ≥ 400ms                         |
| `reactions`       | `id`, `reader_id`, `paper_id`, `kind`, `active`, `dwell_ms`, `created_at`                                                                                                                                                                                                                                                                 | Append-only; `active=false` = undo; `dwell_ms` only on a `read-through` |
| `reader_profiles` | `id`, `name`, `institution`, `beats jsonb`, `onboarded_at`                                                                                                                                                                                                                                                                                | Replaces profile-inside-blob                                            |
| `feed_sessions`   | `id`, `reader_id`, `seen_paper_ids jsonb`, `cursor`, `updated_at`                                                                                                                                                                                                                                                                         | The last 400 papers a session served                                    |
| `guest_views`     | `subject` (`reader:<id>`), `paper_id` (PK together), `seen_at`                                                                                                                                                                                                                                                                            | Distinct papers scrolled by an anonymous reader; swept after 90 days    |

Keep the existing JSON `reader_state` blob **only** as a migration source; P0 may continue writing
it behind `ReaderStateRepository` until the tables land, but the feed API must speak in
`FeedPage`, not "the whole sorted catalog".

**Schema changes are recorded.** The schema changes only through `src/db/migrations.ts`: an
ordered list of `{ id, sql }`. At boot both storages hand one runner an executor; it creates
`schema_migrations` (`id` PK, `applied_at`), reads it and applies each migration the database has
not recorded, in list order, each in one transaction with its record. A migration therefore runs
once per database and need not be idempotent, and the ledger says which build's schema a database
holds. `0001` is the baseline (everything boot used to run whole on every start); it is
idempotent, so a database older than the ledger adopts it by running it once more. A migration
that fails rolls back with its record, later ones are not attempted, and the boot fails: the
repository does not build and `/api/ready` does not answer `OK`. On PGlite that is not treated as
a damaged directory, so nothing is moved aside. Two servers booting against one Postgres do not
apply a migration twice: the transaction inserts the ledger row first, so the second server waits
on it and then skips, or applies the migration itself if the first rolled back. An older build
ignores ledger ids it does not know, so a rollback boots. Work that belongs to every start, the
teaser sweep of §7, is a boot step that runs after the migrations, not a migration.

Retention: impressions 90 days, and with them a `read-through`, which carries time spent; every
other reaction forever; papers forever. The pool does not expire: it only grows, one stream page
at a time (§7). What is past its keep is deleted by a sweep that a feed request triggers, at
most once an hour in each server process.

The state a page is ranked from is a slice of a reader's record: the newest 512 impressions,
the newest 512 opens and reads at the source, and the newest state of every like, save, hide
and onboarding pick. Of these only the marks grow with the reader's history. The pool read
grows with it too, differently: a reader shown much of a topic's best is read further down the
topic to find what they have not seen.

## 7. Ingestion (`PaperCatalog` Effect service)

- Sources: **OpenAlex** (primary, metadata + inverted abstract), **arXiv** (P2, atom feed),
  **bioRxiv/medRxiv** (P2), **Crossref** (P2, DOI enrichment).
- **A topic is a place in the source's taxonomy, not a search.** `src/lib/openalex-taxonomy.ts`
  maps each of the 27 topics onto OpenAlex fields and subfields. One table serves both directions:
  it builds the filter a topic is fetched with (`primary_topic.subfield.id`: every subfield of the
  snapshot filed under the topic, one OR list of at most 100 values, Health's 68 the longest) and
  it files an arriving work under topics. A work's first topic is the home of its **primary**
  classification, so a topic's stream returns exactly the works filed under it first, and a topic
  feed shows exactly those. A work whose primary subject has no topic here (music, literature) is
  left unfiled and appears only unfiltered. A test holds the table to a snapshot of all 252
  subfields (`openalex-subfields.json`): each is filed under a topic or listed in
  `unfiledSubfields`, and each topic's filter names exactly the subfields filed under it.
  `scripts/audit-topics.ts` shows which subfields actually fill each topic; its first run
  (2026-12-11) found Law filling Political Science, marketing Economics, religion Philosophy and
  water pollution Ecology, which is why Law, Business, Religion, Environment and Energy are topics.
  Field-owning topics are asked for as subfields because OpenAlex cannot OR a field with a
  subfield; asking by field had left 18 claimed subfields (Materials Chemistry for Chemistry, three
  for Health, seven for Engineering…) never fetched by their own topic.
  Keyword matching is gone: it filed a model's system card under Health and dropped most of what
  a topic search returned.
- **Streams.** Each topic can be walked in four orders, each a long stable sequence:
  `acclaimed` (most cited, last three years), `rising` (most cited, last twelve months), `newest`
  (by publication day) and `most-cited` (all time). Every request adds `to_publication_date:today`,
  because the source lists works dated years ahead. A page is 100 works, selected down to the
  fields the catalog reads, fetched by page number (cursor paging needs an API key; numbered
  paging reaches a stream's first 10,000 works, which is 1,000 feed pages per stream per topic).
- **The pool is the cache, and it does not expire.** `catalog_streams` records how many pages of
  each stream are stored. A feed request reads the pool for papers _this reader has not been
  shown_ (§8.1), so each reader finds what lies below what they have seen. The catalog goes
  upstream for three reasons only, in this order: a stream the request reads was never fetched;
  a topic holds fewer than three pages (30) of unseen papers for this reader, so its stream is
  read one page deeper; a stream's first page is more than a day old, so it is read again and new
  work arrives. That is the whole reason the feed does not end.
- **The server remembers what it ranks.** A page ranks several hundred papers to print ten, and
  the next page ranks nearly the same ones. A pool query therefore answers with ids and the
  instant each row was stored (`fetched_at`); the papers come from memory (`makePaperPool`, the
  4,096 asked for most recently) unless that instant has moved. Storing a paper is the only thing
  that changes one, so a paper in memory is always the stored one, with a second server writing
  to the same database included.
- **Who waits.** A page waits on the source only for indispensable supply: a page it could not
  otherwise fill, or the head of the edition's own stream when that was never read. A supplied
  continuation returns from the pool and starts up to two nonessential top-ups in the server
  runtime's scope. At most two run across requests, duplicate streams coalesce, and shutdown
  interrupts them before the database closes. A failed top-up leaves the pool unchanged and a
  later page can request it again. The first page starts no nonessential top-ups.
- Polite usage: `mailto` in the OpenAlex query, `api_key` when `OPENALEX_API_KEY` is set (without
  one every request shares a small daily budget with the whole network address), one concurrent
  request per host, exponential backoff (1s → 8s, 3 tries), hard 10s timeout, circuit-break a
  source for 15 min after 3 consecutive errors. Concurrent readers of the same page share one
  request.
- If the pool holds nothing for a request **and** upstream fails, serve a frozen seed file
  (`src/data/papers.ts`) with a visible "offline edition" notice. Never an empty screen. The seed
  is fifteen real open-access works frozen from OpenAlex, so even the offline edition links to the
  works it prints; it is never mixed into a live page and never written to the pool. A reader who
  has merely read everything the pool holds is not given the seed: their feed ends on an empty
  page, and only then.
- Source link: the first of the open copy's landing page, the DOI, the publisher's landing page and
  the OpenAlex record that addresses the work. A bare host (`https://arxiv.org/`) is not a source
  and is skipped; the link is never invented.
- Venue standing, tags and the publication day are read from the same record
  (`primary_location.source`, `keywords`, `primary_topic.subfield`, `publication_date`). Paper tags
  keep sanitized source keywords first plus the work's specific non-topic primary subfield when one
  applies, up to ten distinct tags in total; broad navigation topic names are always excluded. A
  pool window only ever holds dated papers, so nothing dated ahead of today, or not dated at all,
  is offered.
- A paper keeps six author names at most: the first five and the last, who in most fields leads
  the group. A work with no listed authors, or no venue, carries a placeholder to print
  (`unknownAuthors`, `unknownVenue`); the ranker never reads a placeholder as a shared author or
  venue, so such papers are not attenuated or capped as one author's.
- Boot upgrades an older pool once: rows filed by keyword are dropped unless a reader has seen or
  reacted to them, and what stays is unfiled until a stream returns it.
- **A teaser is not an abstract.** OpenAlex lists some journals' one-line editor teasers as the
  abstract ("GPTs are GPTs" in _Science_, W4399848789: ten words, so the slide printed one
  sentence and blank paper). A work whose reconstructed abstract is under 25 words is not
  ingested, and boot deletes pooled teasers no reader has saved. A 30-word summary still prints.
- Abstract reconstruction from `abstract_inverted_index` is `O(n log n)` per work; keep the existing
  helper, add a property test (reconstruct → no duplicated words, order preserved).

## 8. Recommendation system ("the algo")

The feed follows the stages of X's open-sourced For You pipeline (`xai-org/x-algorithm`): hydrate
the reader, source candidates, filter, score by predicted engagement, select, record what was
served. Deterministic, no training infrastructure. Where it departs from X, it says so below.

### 8.1 Pipeline

```mermaid
flowchart LR
  A[hydrate\naction sequence] --> B[source\nfollowed topics deep\nevery topic wide\ncontent and authors]
  B --> C[filter\nhidden, marked, retained views,\nserved, off-topic]
  C --> D[score\nΣ weight × predicted action\n× author diversity\n× out-of-network]
  D --> E[select\nMMR, 2 per topic,\n1 per author, 1 explores]
  E --> F[page of 10\n+ session remembers]
```

| X stage             | Here                                                                                                                                                                                                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Query hydration     | The reader's action sequence, as two bounded sequences: the newest 256 papers they acted on and the newest 256 they were merely shown, so scrolling cannot push a like out of the model. 256 views is X's figure; the engaged length is chosen here (`sequencePaperIds`, `actionSequence`) |
| In-network source   | The topics a reader follows (chosen at onboarding, then learned from engagement; three at most), read 60 deep each (`followedTopics`, `catalog.ts`)                                                                                                                                        |
| Out-of-network      | Every other topic, read for its best 12, so no field is left out and none can crowd the rest out of the candidates                                                                                                                                                                         |
| Pre-scoring filters | Dismissed, liked and saved papers never return, and a paper the reader was shown stays out while its impression is kept (90 days, §6); the pool query leaves them out with what this session served (showings by lookup, marks by list); outside the deck asked for (§5.7) when filtered   |
| Weighted scorer     | `Σ weight × predicted action`, the value model below                                                                                                                                                                                                                                       |
| Author diversity    | The k-th paper by an author already ranked above keeps `0.75·0.5^k + 0.25` of its score                                                                                                                                                                                                    |
| OON scorer          | A paper outside the topics the reader follows (the in-network topics above: chosen, or learned from engagement) keeps 0.75 of its score; a reader who follows nothing yet is discounted nowhere                                                                                            |
| Selection           | Top of the ranking with an MMR rerank, the page caps and one exploration slot                                                                                                                                                                                                              |
| Side effects        | The session stores what it served; impressions and reactions arrive from the client                                                                                                                                                                                                        |

1. **Candidates**: the pool, asked only for what this reader may still be shown. Chosen
   topics read their `acclaimed` and `rising` streams 200 deep. Chosen tags narrow every window
   in the pool query itself (a case-insensitive match on `papers.tags`), and every topic is then
   read 200 deep for them, so a window of N is N tagged papers. The unfiltered feed reads the same
   two streams for every topic, followed topics deeper. `latest` and `citations` read `newest` and
   `most-cited` and keep that order through the page. Hidden topics are never read, so never
   fetched. A year range narrows every window's publication days in the pool query; a stream
   whose recency window starts after the From year (or any windowed stream, when only To is set)
   cannot supply those years, so the deck reads the all-time `most-cited` stream in its place.
   Old years therefore fill only as deep as that stream has been read.
   Recommended ordering also retrieves up to 200 extra papers by learned content or engaged
   authors, independently of citation windows. The bounded action sequence yields at most eight
   positive TF-IDF terms and eight author names; evidence is centred on the neutral prior so
   skips and hides cannot create positive taste. Content requires two learned terms together,
   using a simple-language full-text index over titles and abstracts; author matching uses the
   stored names. Both sources obey the same deck, date, seen and explicit exclusion filters.
   Latest and Most cited never use this source. These are retrieval hints, not a trained model.
2. **Score**: X predicts a probability per action with a transformer and sums them with fixed
   weights. There is no trained model here, so the prediction is an estimate from the reader's own
   record: what they did with the papers of their history, averaged by how alike each is to the
   candidate, shrunk toward a prior set by the candidate's standing.

```
predicted(p) = (k·standing(p) + Σᵢ wᵢ·sim(p, i)·valueᵢ) / (k + Σᵢ wᵢ·sim(p, i))     k = 2

sim(p, i)   = 0.4·jaccard(topics) + 0.4·cosine(tf-idf abstracts) + 0.2·byline
              byline: 1 for a shared author, 0.5 for the same venue;
              a placeholder for a missing byline or venue is shared by no one (§7)
wᵢ          = 1 / min(12, ageDays(i))          // recent impressions count in full
valueᵢ      = what the reader did with paper i, priced on the ladder below
standing(p) = 0.4 + (recency + citations + access) / 8, never below 0.2
              recency: 0.7·max(0, 5 − years since publication), the same in any year

score(p) = offset(predicted(p)) × outOfNetwork(p) × authorDiversity(p)
```

As in X, the weights price a predicted propensity, never a count: a topic shown fifty times and
liked twice predicts less than one shown twice and liked twice. With no history every paper
scores its standing. `offset` is X's `offset_score`: a prediction below zero is squeezed into
`(0, 0.001)` in order, so every score is positive and a multiplier can only lower it.

The ladder (`src/features/papers/engagement.ts`) is X's weights
(`home-mixer/params/param.rs`) rescaled so a like is 10: favorite 0.708, open-link 0.2, dwell
0.05, continuous dwell 0.0075/s, not-dwelled −0.02.

| Signal            | Weight      | X                                         |
| ----------------- | ----------- | ----------------------------------------- |
| away read ≥ 5 min | 28          | click-dwell, the strongest positive       |
| away read 1 min   | 14          | click-dwell                               |
| like              | 10          | favorite 0.708                            |
| save              | 7           | no X weight; sits just under a like       |
| dwell 30s+        | 3.7         | dwell + 30s of continuous dwell           |
| source open       | 2.8         | open-link 0.2                             |
| dwell 1.5s+       | 0.7 + 0.1/s | dwell 0.05 + continuous dwell 0.0075/s    |
| view              | 0.3         | an impression alone sits below an average |
| skip < 1.5s       | −0.3        | not-dwelled −0.02                         |
| hide              | −2          | deliberately not X's −55.72, see below    |

Time on a slide and time at the source are two events. A `dwell` is time the slide was visible and
stops earning at 30s, so a slide left open is worth 3.7 however long it stays there. A
`read-through` is sent only when the reader opened the source and came back after 60s or more; it
is the away read above. It is stored as a reaction but carries time spent, so it is deleted with
the impressions at 90 days (§6). A dismissal replaces everything else the reader did with that
paper.

**Departures from X, each deliberate.**

- _No learned model._ The prediction is the kernel estimate above. It is exact arithmetic on the
  reader's own events, so it needs no training and explains itself, and it knows nothing a reader
  has not shown it.
- _Hide is −2, not 79 likes._ X weighs "not interested" at −55.72 against a probability its model
  keeps near zero for almost every post. This estimator works from a handful of impressions and
  has no such base rate; at X's ratio one hidden paper would bury its whole topic. At −2 one
  dismissal lowers a topic by about a third and three sink it under everything else. The paper
  itself never returns either way.
- _Hard page caps on top of the diversity scorer._ X attenuates and lets selection sort it out.
  Here a page of 10 also holds at most two papers per primary topic and one per author, because
  rotation is a bug in this product (§1). A filtered feed is exempt from the cap for its chosen
  topics, and a tag-filtered feed for every topic, since one keyword can live in one field.
- _An exploration slot._ One slot per page is taken from below the top 40% of the ranking and
  logged with `exploration: true`. X has none.
- _Followed topics, not followed accounts._ The in-network source and the out-of-network discount
  are keyed on topics, the only thing a reader of papers follows.

3. **Diversify (MMR)**: greedily pick `argmax(0.7·score/topScore - 0.3·maxSim(p, chosen))`,
   `sim` = 0.5·cosine(tf-idf) + 0.5·topicJaccard. Relevance is the score as a share of the best
   score on offer, so the trade is the same whatever scale scores are on.
4. **Seen-filter**: hidden, liked and saved papers never return, in pool reads, trending heat,
   seed fallback or repeats. A paper the reader was shown stays out for as long as its impression
   is kept, 90 days: the feed remembers a showing no longer than the privacy notice says. A reader
   who has run a deck dry is offered unliked, unsaved, unhidden papers they were shown before, from
   the top 3% of them, labelled "again".
5. **Page**: 10 items and a cursor. Every reader has a server-persisted feed session
   (`reader:<readerId>` by default, 24-hour idle TTL) that keeps the last 400 papers served across
   both SSR loads, refreshes and client pagination, so refreshing always serves a completely new
   batch of papers instead of repeating the previous batch. Its cursor carries only the page just
   served. The client asks for each cursor once, so no two pages share one. A page with papers on
   it always points on: the next request sources again and reads the catalog deeper if it has to.
   Only an empty page ends the feed.

**Calibration note.** The constants above are starting points, not measurements: prior strength
2, the kernel shares, the diversity parameters (the values X's own tests use; its production
configuration is unpublished), the out-of-network factor. Recency is `max(0, 5−age)·0.7`,
citations `2.4·log10(citations+1)`, access `0.8 / 0.3 / −0.6`. Every ranking ties off by paper id
so equal-score pools rank identically across requests. Scoring folds the history once, so a
page costs the same for a reader with 10 impressions as with 512. An abstract is read into
numbered words once per paper and kept with it, and the rerank stops reading candidates where the
best score still to come cannot beat the best it has found, so a warm page is scored and selected
in about 6 ms for 650 candidates. Both are exact: they change no score. Revisit the constants
against the §8.4 metrics after launch.

### 8.2 Cold start

Onboarding before the first page opens on one introduction card (`IntroSheet`): what the deck is,
what a reader can do, that it learns, and a single Continue (Escape does the same). It holds no
stored flag: it shows whenever the picks do. Then 15 candidate papers dealt across topics, in one
scrollable list; reader picks ≥ 5 "keep scrolling" / throws the rest away. The keeps are the first
impressions the value model reads. A card left unkept never returns, but it is priced as a slide
passed over, not as a hide: one unkept card says little about its topic. Skippable ("just
show me the front page"), then everything is exploration for the first 20 impressions. Keep and
Skip are one stamp in two inks: pressed, Keep prints blue and Skip red, and the clipping's frame
takes the same ink.

### 8.3 Explainability

The slide shows the paper and nothing else: no `WHY THIS` stamp, no score, no rationale. Ranking is
legible through the order of the deck, not through prose about it. Signal weights live in
`src/features/papers/engagement.ts` and are the single source of truth.

### 8.4 Metrics (feed health targets)

These are engineering targets read from PostHog and tests, **not** surfaces in the product. The desk
carries no readouts: the numbers below are for whoever maintains the ranker.

| Metric                                      | Target P1  |
| ------------------------------------------- | ---------- |
| Saves per 100 impressions                   | ≥ 1.0      |
| Median dwell                                | ≥ 8s       |
| Hide rate                                   | ≤ 3%       |
| Open-source rate                            | ≥ 12%      |
| Topic entropy (Shannon, per 50 impressions) | ≥ 1.6 nats |
| Duplicate rate per page                     | 0          |
| Cold-feed failure rate                      | < 0.5%     |

`evaluateReplay` (`src/features/papers/replay.ts`) evaluates first positive engagements against
strictly earlier events, grouping equal timestamps before training, and reports hit-rate@10,
MRR@10 and nDCG@10 beside citation popularity. Timestamped profile edits are replayed too;
unknown, unavailable, repeated and unsampled targets are counted explicitly. It uses a fixed
known corpus, not historical metadata or production candidate retrieval. Logged feedback remains
exposure-biased: this is not a causal or counterfactual quality estimate.

`bun run scripts/bench-feed.ts --replay` exercises that evaluator on labelled synthetic data;
it is smoke evidence only. Default timing runs accept `--crowd N` and `--concurrency N` to vary
site history and simultaneous sessions; PostgreSQL runs use an empty `--database-url` database.

### 8.5 Trending

`/trending` is the reading deck, not a list: the same one-clipping-per-viewport deck, rail,
paging, session dedupe and diversity caps as the front page, opened on the `trending` order. The
order is the reader's recommended feed with a **lead** in front of it. A reader who swipes past
the lead arrives in their regular feed, so the edition never ends before the pool does.

```
trend(p) = log10(1 + citations(p) / yearsInPrint(p))   // yearsInPrint = max(1, now.year − year + 1)
         + log10(1 + readerHeat(p))                    // this week, across identified readers
```

- **Lead**: the papers the pool holds from the `rising` stream: the most-cited works of the last
  twelve months, for the chosen topics or, unfiltered, for every topic (the best of each, so the
  edition spans every field instead of the one field that is cited most), plus a bounded supply
  of pooled papers readers liked, saved or opened in the last seven days. SQL aggregates the
  newest reaction per reader and kind, applies deck and seen filters, and admits the best 20
  additional heated papers per primary topic by `trend`, ties by paper id. Already sourced
  candidates retain their heat even below that bound. Only these candidates are hydrated and
  scored, rather than every paper anyone touched. The stream is supplied like any other (§7).
- **Reader heat**: like, save and source-open, priced on the engagement ladder (10 / 7 / 2.8). A
  reader counts once per kind and only their newest reaction of that kind speaks, so an undone
  like is silent and five opens are one. Hides and impressions do not count, and the cookie-less
  `singleton` reader is excluded so anonymous traffic cannot move the edition.
- **Then the feed**: every other candidate in recommended order. Lead and feed are scored on
  different scales and are never ranked against each other: a page is filled from the lead, and
  only what the lead cannot fill comes from the feed.
- **Same rules as the front page**: hidden and marked papers never appear, papers with retained
  impressions are held back (90 days), and a page holds at most two papers per primary topic
  and one per author. One slot per page explores. The lead is spread over the first pages rather
  than printed as a strict top-N, and a filter narrows lead and feed alike.
- **Fallback**: with nothing rising in the pool, reader activity alone leads and the rest is the
  feed.
- The order is the only readout. No rank, score, velocity or reader count is printed.

Both terms are log-damped so one runaway count cannot own the lead. The weighting between them is
uncalibrated until there are enough readers to measure it. The tabs under the nameplate switch
editions; on the trending edition the filter sheet offers topics, hidden topics, years and tags but
no order, because the order is the edition.

## 9. API surface (Effect RPC, existing `domain-rpc` pattern)

| Procedure         | Input                                       | Output                                      |
| ----------------- | ------------------------------------------- | ------------------------------------------- |
| `feed.next`       | `{topics, tags, sort, cursor}`              | `FeedPage {items, nextCursor, exploration}` |
| `feed.react`      | `{paperId, kind, active, dwellMs?}`         | `{item: FeedItem}`; `SignInRequired` (§5.8) |
| `feed.impression` | `{paperId, dwellMs, position, exploration}` | `void` (batched client-side)                |
| `profile.save`    | `{name, institution, interests}`            | `ReaderProfile`                             |
| `profile.onboard` | `{keptPaperIds, rejectedPaperIds}`          | `{seeded: true}`                            |
| `saved.list`      | `{cursor}`                                  | `FeedPage`                                  |

Impressions are batched (flush on `visibilitychange` + every 10 events) so scrolling does not spam
the server, and a flush is written in at most three statements whatever its size: a showing and
the dwell that followed it are one row. `feed.next` is never called per reaction; the client
keeps a 12-item queue.

**Request ceiling.** Every RPC procedure spends from one token bucket per client: 240 calls,
earned back evenly over a
minute. `auth.requestSignIn` also spends from a second bucket of 10 an hour, on top of the
per-address `maxLinksPerHour`. The limits live in one table, `rateLimits` in
`src/lib/rate-limit.ts`. A bucket starts full, so a client may burst to its capacity and then
keep the sustained pace; a refused call spends nothing. A refused procedure fails with
`RateLimited {retryAfterSeconds}`: a typed failure the RPC client decodes, distinct from
`RpcClientError`. `/api/health` and
`/api/ready` are never limited, and neither is server rendering, which does not go through the
API. The client is the last entry of `X-Forwarded-For`, the one the single Caddy proxy writes
from the connection it accepted; IPv6 callers are counted per /64; a request with no forwarded
address shares one key. The key is read from the HTTP request, never from headers inside the RPC
message. Buckets are in memory, per process (the deployment is one instance), and a bucket that
is full again is forgotten within one further interval.

## 10. Client state

- `feedAtom` (queue + cursor), `profileAtom`, `savedAtom`: all Effect atoms with `Atom.family`
  keyed by `{topics, tags, sort}`.
- Prefetch when queue ≤ 4. Deduplicate by `paper.id` on append: the client refuses duplicates even
  if the server errs.
- Impression: `IntersectionObserver` at `threshold: 0.6`, arm at 400ms, flush dwell on exit.
- Source journey: opening the paper records `open-site`; on return, away time ≥ 60s is sent as a
  `read-through` event carrying that duration (never as a dwell), which the ladder prices above a
  like.
  Re-entering the same slide does not create a second impression (one per session).
- Optimistic reactions; rollback on failure with a toast, never a silent divergence.
- No `useState` for server data, no `Effect.runPromise` in components, no `any`.

## 11. Performance budgets

| Budget                     | Target               |
| -------------------------- | -------------------- |
| `feed.next` p95 (server)   | < 120ms warm         |
| Page payload               | ≤ 40KB gzipped JSON  |
| JS on `/` to hydrate       | ≤ 235KB gzipped      |
| LCP (mobile, throttled 4G) | ≤ 1.8s               |
| Mounted slides             | 3 (visible ±1)       |
| Scroll jank (long task)    | 0 > 50ms during snap |

No cover images in P0: that is a newspaper, and it keeps the budget honest.

The deferred motion engine loads after hydration (approximately 42KB gzipped); it does not block
first paint. The hydration budget includes the eagerly imported React motion components. Keep
the enforced entry, async-chunk and total-client budgets in `scripts/check-bundle-size.ts` green.

`scripts/bench-feed.ts` holds the server budget to account. It seeds a pool of 7,680 papers and
five readers through SQL and reports milliseconds, statements and (under Node) bytes allocated
per page, on PGlite or, with `--database-url`, on Postgres. Measured on Postgres 14: a front page
is 15 ms at the median and 17 ms at p95 for a reader with 300 impressions, 18 ms and 20 ms with
3,000. With `--golden` it writes 217 pages as JSON; a change to the ranker, the pool or the
repository that claims to change no output must print the same bytes before and after.

## 12. Accessibility

- Landmark structure: `main` for the deck, each clipping an `article` with `aria-labelledby` →
  headline; rail is `role="group"` with labelled buttons; reactions expose `aria-pressed`.
- Keyboard: full parity with gestures (table 5.2). Focus ring uses `--color-focus-ring` at ≥3:1.
- Screen reader: on snap settle, announce `"<headline>, <venue> <year>, 3 of 10"` via polite live
  region. Dwell tracking must not depend on pointer events.
- Reduced motion: no transform animations; `scroll-behavior: auto`.
- Contrast: ink on paper ≥ 12:1; muted ink ≥ 5:1; stamp on paper ≥ 4.5:1 for text, 3:1 for graphics.
- Zoom 200% must not clip headlines: clamp + `overflow-wrap`.
- Targets: every control is at least 44pt on both edges; no text is set below 11px (`text-meta`).
- Every glyph-only control carries a label, which is also its pointer tooltip.

## 13. Testing

| Layer               | Tests                                                                                                                                                 |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ranker              | Weight monotonicity, decay over time, hide never resurfaces, topic cap respected, MMR diversity, deterministic given seed, no duplicate ids in a page |
| Ingestion           | Inverted-index reconstruction, DOI dedupe, title near-duplicate collapse, upstream failure → seed fallback                                            |
| Contracts           | Schema round-trip for `Paper`, `FeedPage`, `Impression`; invalid enum rejected                                                                        |
| Component (browser) | Slide renders all metadata; rail toggles `aria-pressed`; keyboard advances; drawer focus trap                                                         |
| Integration         | `feed.next` → react → `feed.next` shows the change; impression batch not lost on unmount                                                              |
| Visual              | One screenshot per clipping archetype (long headline, no abstract, non-OA) × light/night edition                                                      |

`bun run test:coverage` must stay above the repo threshold; ranker and ingestion need ≥ 90% lines.

## 14. Observability

Effect spans already exist (`PapersApp.snapshot`); keep the naming convention:
`feed.next`, `feed.source`, `catalog.refresh`, `impression.flush`. Attributes: `topic`, `sort`,
`order`, `page`, `reader.id` hashed. PostHog events mirror the server ones so client and server
stories can be reconciled.

Alert on the catalog failure streak and on `feed.next` p95 > 400ms. The streak's signal is the
warning `catalog.breaker.opened` (annotations `source`, `streak`), logged once each time a
source's circuit breaker opens, under the `catalog.refresh` span of the request that opened it;
the span itself ends without an error, because a failed read is caught so the feed can serve
from the pool. Both rules, with thresholds, windows and what to do when they fire, are in
`docs/guides/observability-setup.md` §7.

## 15. Legal and ethics

- Only metadata and open-access links. No PDF storage, no text redistribution beyond the abstract
  the source publishes openly.
- Respect `robots`-equivalent API etiquette: identified `mailto`, one concurrent request, cached
  responses, no scraping of paywalled content.
- Filters are never inferred from protected attributes. Only explicit topics and observed reading
  behaviour.
- "Why this" exists partly as an ethical requirement: opaque feeds are not acceptable for
  scientific literature. Never ship a score without a reason.
- The reader is told. `/privacy` is a static printed page that states what §6 and §17 settle: the
  `academitok_reader_id` cookie and its year from the last visit, impressions kept 90 days,
  reactions kept and shown only as anonymous counts, the account's e-mail address, the 15-minute
  single-use sign-in link stored as a SHA-256 digest, mail sent through Resend, PostHog and Sentry
  (including Sentry's session replay) only where configured, metadata and open-access links and
  never a PDF, and that clearing the cookie starts over. A change to a retention or lifetime
  constant changes this page in the same commit.
- One contact address, `contactAddress` in `src/routes/-privacy/privacy.tsx`, serves feedback,
  deletion and every other request. Deletion is by request until an in-app control exists.

## 16. Delivery plan

**P0: one paper, one screen (candidate)**
The deck now uses full-viewport snap slides with visible ±1 content, cursor paging, session dedupe,
primary-topic and author caps, deterministic exploration, keyboard/button/swipe navigation, and
400 ms impression arming with measured dwell. Reader events persist through the existing PGlite
reader-state migration source and affect subsequent ranking. The OpenAlex request runs only for feed
pages and falls back to the frozen seed edition; reactions no longer refetch the catalog.

**P1: the algo actually learns**
Reaction/impression tables, ε-greedy exploration, MMR + topic cap, tf-idf content affinity,
onboarding picks, `WHY THIS` from real terms, feed-health metrics wired to PostHog.

A feed page carries a session id that the server owns: `feed_sessions` stores the papers already
emitted for that session plus the last cursor, so a stale client cursor cannot reintroduce a paper.
A session idle for 24 hours is not read again, and goes with the next sweep (§6).

The catalog pool lives in `papers` and is read per reader: a feed page asks it for papers that
reader has not been shown, and the catalog reads a topic's stream one page deeper when fewer than
three pages of those remain (§7). A hundred swipes are one upstream request, and the hundred
after them are one more. The frozen seed edition remains the fallback when the pool holds nothing
and the source fails, and it is never written to the pool.

**P2: breadth**
arXiv/bioRxiv/Crossref sources, `/saved`, `/paper/$id` permalink, LLM dek behind a flag.

The permalink is where a shared paper lands: the paper, its record and one action, "Read the
paper". It carries no citation tools. Export was built and then removed at the owner's request
(see §5): saved papers are not downloadable in any format.

**P3: optional**
Multi-reader with collaborative signals, shareable "editions", reading-time analytics, native shell.

Retire the todo template in a single cleanup commit after P0 ships.

## 17. Open decisions

1. `reader_id` source: device cookie. Settled: personalisation needs no login. The
   `academitok_reader_id` cookie (value must match `[A-Za-z0-9-]{8,64}`) names an anonymous reader
   and every reaction, impression, session and profile is keyed on it. The server is its only
   writer (`HttpOnly`, `Secure` in production, `SameSite=Lax`): pages mint it on the first response
   and send it again on every load, so it lasts a year from the reader's last visit, and the RPC
   endpoint mints it for a call that arrives without one, so a reader who clears their cookies in
   an open tab is ranked for again from their next call. Clearing the cookie is starting over:
   the new id has no history and nothing leads back to the old one, whose impressions age out
   in 90 days and whose reactions remain only as anonymous counts. An `RpcMiddleware` beside
   `RpcLogger` resolves the cookie into the `ReaderId` service the repository writes under.
2. Topic taxonomy: settled: 27 research topics mapped onto OpenAlex fields and subfields
   (`src/lib/openalex-taxonomy.ts`, §7). Revisit when P2 sources land: they will need their own
   mapping onto the same 27.
3. Citation count as a quality signal biases toward old papers: currently damped by `log10`/3 and
   mixed with recency. Keep, measure, revisit if the feed feels archival.
4. `Space` for next conflicts with page scroll expectations in embedded contexts. P0: deck owns the
   viewport, no conflict.
5. Sign-in: settled: **email 6-digit code and magic link**, no passwords, no third-party redirect on first
   load. Login exists for exactly three jobs: the algorithm follows one taste profile across devices,
   the saved-paper library behaves like a Zotero shelf the reader can move between machines, and
   the reader's filters stay as they left them (§5.7).
   Shape: `accounts` (email unique, `reader_id` canonical, `deck_query` kept filters), `account_readers` (aliases a device
   claimed), `login_tokens` (SHA-256 digests only for both the link token and the email-bound 6-digit
   code, 15-minute expiry, single use across link and code, 5 failed code attempts per issued token,
   3 per address per hour). Each sign-in email prints the AcademiTok logo at the top, the 6-digit
   code, and the sign-in link, using plain "device" wording (never "reading desk"). A reader can
   either enter the 6-digit code in the sign-in sheet (`auth_verifySignInCode`) or open the link at
   `/auth/verify?token=…` (`auth_verifySignIn`); spending either attaches the _current_ anonymous
   reader to the account, so nothing the reader did before signing in is lost. A second device
   merges into the canonical reader: reactions keep the newest write per paper and kind,
   impressions and feed sessions simply move, and the canonical profile wins. Signing out hands
   the browser a fresh anonymous reader; the account keeps the old one, so signing in again folds
   the device back in. Mail goes through Resend (HTML and plain text) when `RESEND_API_KEY` is set
   and logs the code and link otherwise, so development needs no mail provider. The onboarding screen carries the sign-in as
   its fourth step ("Sign the front page"): the reader leaves an email after tuning the feed, the
   credential claims the anonymous reader that made the picks, and a cookie-less or forged-cookie RPC
   writer gets an orphan identity so unauthenticated traffic can never poison the shared
   `singleton` reader or the cross-reader counts. Rejected: Better Auth would install a second
   owner of identity beside `ReaderId`, with its own user/session tables competing with the
   `reader_id` foreign key that already keys every table. Revisit only for multi-provider sign-in,
   passwords, 2FA or teams.
