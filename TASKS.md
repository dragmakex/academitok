# TASKS — execution graph

Tasks are nodes, not a line. An unchecked task may start as soon as every task on its `After`
line is ticked (no `After` line: now), and any number may run at once: each task names the files
it `Owns`, and no two open tasks own the same file. `SPEC.md` and `TASKS.md` belong to the
integrator alone — a lane hands back the spec paragraph it needs instead of editing them.

- **Alone** (one agent, one loop): take the first unchecked task that is free to start,
  implement it, run `bun run validate`, commit, then tick the box. One box per run.
- **A lane of a wave** (you were handed a task number and a worktree): work only in that
  worktree, touch only what the task owns, run `bun run typecheck`, `bun run lint` and the test
  files you touched, commit once on the lane's branch, and report the commit plus any spec
  paragraph. Do not tick and do not push — the integrator picks each lane's commit onto the
  wave branch, validates once and ticks.

Never re-audit the whole repo and never report "already implemented" — if a task is already
satisfied, tick it with the commit that satisfies it and take the next one, but never tick a box
you did not verify against code. Gates are the integrator's and are not boxes: nothing is pushed,
merged or deployed without the owner's word.

Source of truth for requirements: `SPEC.md`. If a task conflicts with the spec, stop and
write the conflict at the bottom instead of guessing.

Why files and not order: 31 of the first 63 task commits touched `src/routes/-index/app.tsx` and
29 touched `src/features/papers/application.ts`. Tasks cut that way can never run more than two
abreast, however many agents there are; tasks cut by ownership can all run at once.

---

## Requested follow-ups

- [x] **74. Saved papers, without archive copy.** `/saved` has the single title `Saved papers`,
      no subtitle, no archive label and no saved-total count. Empty means only `No papers saved yet`,
      with no guidance or front-page action. Preserve back navigation and populated filtering,
      remove/undo and export. Use papers in every reader-facing message, metadata, accessible name,
      download and install shortcut; no clipping or morgue vocabulary.
      Accept: real empty/populated/error saved-page tests and affected output/caller tests pass;
      browser verification confirms the minimal empty page and the saved navigation name.
      - `3d5e08f` — saved empty/populated/error and caller tests; minimal empty page verified live.
- [x] **75. Responsive components and complete sheets.** Audit complete compositions and shared
      controls, including the actual filter sheet with all topics, long tags and its footer. Fix the
      shared height/overflow constraint so the title and action row stay inside the available viewport
      and only the body scrolls, without shrinking touch targets. Audit long text and enlarged text,
      onboarding, notices, drawers, form controls, paper details and saved rows.
      Accept: Clear and Show papers are fully visible and hittable on 320×568 and 375×667 phones
      upright and in landscape; every topic/tag is scroll-reachable; no horizontal overflow or
      clipped labels across the phone/tablet/desktop matrix. Verify Chromium and WebKit surfaces,
      keyboard-sized viewport changes, focus/dismissal, reduced motion and 44pt hit targets.
      - `3d5e08f` — 219 component checks across Chromium, Firefox and WebKit; 58 affected unit/caller
      tests; built-server smoke and bundle budgets pass. Chromium/WebKit live layout assertions
      passed at eight viewport sizes plus keyboard-sized height; settled WebKit SE screenshot
      confirms both footer actions fully visible. Separate runtime warnings are recorded below.

- [x] **76. Icon-only saved-page heading.** Replace the visible Saved papers title with a blue
      bookmark. Preserve the accessible heading name, the bare empty message, back navigation and
      populated filtering, undo and export. Verify the saved link is blue too.
      Verified by saved-page and partial-layout tests in all three engines and a visually inspected
      native mobile saved page: only the icon is visible; its accessible title remains Saved papers.
- [x] **77. Mobile desk opens on the first tap.** Audit the native opener, touch/click sequence,
      motion reversal and development-only overlays. Keep React Grab out of coarse-pointer
      development sessions, where its overlay intercepts touches; retain it for fine pointers.
      Accept: native taps open production repeatedly; no React Grab element exists in mobile dev;
      the drawer reverses safely while its exit plays.
      Coarse/fine pointer unit tests and four rapid reversal cycles in every engine pass. Twelve
      first-tap cycles passed in mobile-dev Chromium and built Chromium/WebKit. Zero inspector
      elements exist after the gate. The independent WebKit transport warning is retained below.
- [x] **78. Like red, save blue.** Print the unselected like glyph red and bookmark glyph blue,
      in addition to the existing selected-state inversion. Do not recolor unrelated controls.
      Accept: computed-style checks for both resting glyphs pass in all three browser engines.

- [x] **79. Name hiding after its action.** Keep the eye-slash control Hide paper and its
      confirmation Hidden, with Undo. No reader-facing Clipped out wording.
      Accept: actual hide/undo feedback is visible in a real browser and notice tests pass.
      Verified with a real mobile-Chromium hide/restore flow, screenshot and six notice tests
      across Chromium, Firefox and WebKit.

- [x] **80. Let the reading paper lead.** Darken only the feed's outer newspaper field with the
      existing deep-paper token and texture, keeping the scrolling paper white. No dark mode.
      Accept: wide-screen screenshots make the paper visibly dominant; computed field/paper colors
      differ; unread mobile paper and all existing geometry remain unchanged.
      Verified with eighteen responsive tests across three engines and native Python-Playwright
      screenshots at 1440×900 and 390×844; wide and mobile screenshot review by the current model.

- [x] **81. Native browser images, not a vision CLI.** Remove the external vision helper and its
      references. Drive every interactive visual audit through the Python eval extension's
      Playwright browser, returning screenshots directly to the active model. Document the explicit
      error when native image inspection is unavailable; never silently substitute another model.
      Accept: `.pi/vision.sh` is deleted, stale references are absent, and the Python browser path
      successfully handles a real UI visual check with an attached image.

- [x] **82. Open the feed beneath the wordmark.** Remove the heavy bottom rule from the feed
      nameplate, without changing the printed-page header, edition tabs or feed controls.
      Accept: banner border-bottom is 0px at phone and desktop sizes; layout remains one paper per
      viewport and native screenshots show no black divider beneath AcademiTok.
      Verified by 27 responsive/nameplate tests across three engines and native Python-Playwright
      screenshots at 1440×900 and 390×844. Full-viewport and border CSS assertions pass.

- [x] **83. Every part of a slide on every screen.** A full-screen surface was as tall as the
      layout viewport (`100dvh`), so wherever the browser covers part of it without resizing it
      (a floating toolbar, an in-app web view, a keyboard) the rail and the source link sat under
      the cover. Size every full-screen surface from the visible height instead (`h-app`,
      `useAppHeight`).
      Accept: the six rail controls, the headline, the source link and at least one abstract line
      are inside the viewport on fifteen screens from 280×653 to 3840×2160 in Chromium, Firefox
      and WebKit; with 84px of an iPhone 17 viewport covered the deck ends at 790px.
      Verified by `FeedDeck.test.tsx` and a touch-emulated 402×874 run of the real app.
- [x] **84. Say how to open the paper.** First visit on a touch screen: "Swipe left to read the
      paper" on the current slide, once per browser, gone after 8 s or on opening.
      Verified by `first-visit.test.ts`, `PaperSlide.test.tsx` and the live run (shown, left by
      itself, absent after a reload).
- [x] **85. No BibTeX, no export.** Saved papers stay in the account. Remove both `.bib` routes,
      the citation block and `CopyBlock`; a saved row's headline opens the paper's own site and
      the "Source" label goes. The permalink stays as the share landing page without citation
      tools.
- [x] **86. A contact address robots cannot harvest.** The privacy page prints it spelled out
      ("ät", "dot") and assembles the real one only when the reader presses "Write an e-mail":
      no `mailto:` and no `name@host` in the HTML or in any built file.
      Note: the address was printed whole in earlier commits of this file and in PR #16's
      description; git history cannot be unsaid.
- [x] **87. The actions belong to the paper on screen (reader feedback).** A reader took the
      action bar for the next paper's, because a rule separated it from the text above. Move the
      rule under the bar, and put "Read the paper" in the bar as the one solid-ink control with a
      diagonal arrow, replacing the text line under the abstract.
      Accept: no rule above the bar, one below; five actions in order on every screen without
      touching or leaving the viewport; the pager drops out only below 22.4rem.
- [x] **88. Teach the swipe with a gesture, not a sentence (owner request).** Replace the text
      pill of task 84 with a coach mark after Apple's guidance: the page blurs, a fingertip with a
      left arrow sweeps left three times, no banner or text. Only a fresh reader (the page load
      began with onboarding, anonymous session) on a touch screen, once per browser; a reader
      cookie that already holds a front page, or an account, never sees it.
      Accept: the veil carries no text and blurs the page; the fingertip starts right of centre
      and ends left of it; a press goes through the veil to the deck and lifts it; it lifts by
      itself after the last sweep; a reload, and a returning reader in a fresh browser, see none.

---

## Wave 1 — implemented, awaiting review and merge

65–71 close the remaining repository gaps from the 2026-11-24 launch review; 72 and 73 are the
owner's interface requests of 2026-12-10. All are implemented below, with their commits.
Task descriptions preserve their original requirements. 73 followed 72 because both own the
same interface files; the independent hardening lanes ran concurrently.

```mermaid
flowchart LR
  A["Gate A · land feat/feed-polish-round"]
  subgraph W1["Wave 1 · no two running tasks share a file"]
    T65["65 · request ceiling"]
    T66["66 · privacy notice"]
    T67["67 · recorded migrations"]
    T68["68 · alert signals"]
    T69["69 · script policy"]
    T70["70 · tooling advisories"]
    T71["71 · rule files"]
    T72["72 · desk and nameplate line"]
    T73["73 · motion"]
  end
  B["Gate B · join, validate once, PR, CI, merge"]
  C["Gate C · deploy, create the alert rules"]
  D1{{"Decision · first extra source"}}
  D2{{"Decision · LLM dek cost ceiling"}}
  D3{{"Decision · account deletion"}}
  A --> B
  T65 --> B
  T66 --> B
  T67 --> B
  T68 --> B
  T69 --> B
  T70 --> B
  T71 --> B
  T72 --> T73
  T73 --> B
  B --> C
  D1 -.-> N1["source client task"]
  D2 -.-> N2["dek task"]
  D3 -.-> N3["deletion task"]
  T66 -.-> N3
  T67 -.-> N3
```

- **Gate A — done.** `feat/feed-polish-round` landed in [PR #15](https://github.com/dragmakex/academitok/pull/15),
  merged as `8d48c28` after CI passed. The teaser filter, account gate and deck gestures are on
  `origin/main`.
- **Gate B — integrated and verified.** Tasks 65–73 are committed on `feat/launch-wave-1`;
  `bun run validate` and the built-server staging smoke pass. Publish the wave as a pull
  request, await its CI, then merge after review.
- **Gate C — operate.** Redeploy from `main` (`deploy/vps-deploy.sh`) and create the two alert
  rules task 68 writes down. Needs the server and the telemetry accounts, so it is not a lane.

- [x] **65. A ceiling on what one client may ask.** The only limit in the app is
      `maxLinksPerHour`, counted per e-mail address in `src/db/account-repository.ts`. Nothing
      bounds calls per client: one address can request links for any number of e-mail addresses
      and can drive `feed.next` — a ranked database read each time — as fast as it can send, and
      `deploy/Caddyfile` caps the size of a body, not the rate of requests. Add one pure
      token-bucket module (`src/lib/rate-limit.ts`, time injected, idle buckets dropped) and
      apply it in `src/routes/api/` as an `RpcMiddleware` beside `RpcLogger` and in front of the
      plain HTTP routes, keyed on the client address the proxy forwards and on one shared key
      when there is none. A refused call fails with a typed error the client can tell from an
      outage, and a refused HTTP route answers `429` with `Retry-After`. The limits live in one
      exported table; proposed: 240 calls a minute per client overall, 10 sign-in requests an
      hour per client. In memory, per process — the deployment is one instance. No dependency,
      no schema, ranking or PostHog change.
      Owns: `src/lib/rate-limit.ts`, `src/lib/rate-limit.test.ts`, `src/routes/api/**`,
      `src/api/**`.
      Accept: a client inside its budget is never refused; the call after the budget is spent
      is refused and the first call after the refill interval passes; two clients do not spend
      each other's budget; the sign-in budget runs out before the general one; a bucket idle
      past its refill is forgotten; `/api/health` and `/api/ready` are never limited; the
      bucket is unit-tested with an injected clock and the refusal is asserted from the real
      route handler.
      — `87e08a1`

- [x] **66. A privacy notice a reader can reach.** The app sets a year-long
      `academitok_reader_id` cookie on the first response, keys every impression, dwell and
      reaction on it, takes an e-mail address for the magic link, and reports to PostHog and
      Sentry when they are configured — and no page says so: `src/routes/` holds no notice and
      nothing links to one. Add `/privacy`, written from what SPEC §6, §15 and §17 already
      settle: the cookie and its lifetime, impressions kept 90 days, reactions kept and counted
      anonymously, the address and the 15-minute single-use token stored as a digest, mail sent
      through Resend, analytics only when configured, metadata only and never a PDF, and how to
      reach the owner — the contact address, for feedback, deletion and any other request,
      held in one exported constant. Build it from the registered `Page`, `PageHeader`,
      `Heading` and `Text`, and give it a name and description like every other surface (task
      36). The links to it from the desk and the sign-in sheet belong to task 72. No new
      component, no dependency, no data change.
      Owns: `src/routes/privacy.tsx`, `src/routes/page-heads.test.tsx`,
      `src/routeTree.gen.ts`.
      Accept: `/privacy` renders server-side with its own title and description; every claim on
      it matches a number in the spec (one year, 90 days, 15 minutes); the contact address is a
      link read from the constant; it links back to the papers; it scrolls as a page,
      not a deck; the route carries no `className`.
      — `37c39d9`

- [x] **67. Schema changes that run once and are recorded.** `createReaderStateTablesSql` in
      `src/db/reader-state-repository.ts` is one string of `CREATE … IF NOT EXISTS`,
      `ALTER … ADD COLUMN IF NOT EXISTS` and the teaser sweep, executed whole on every boot by
      both storages (`client.exec` on PGlite, `client.unsafe` under `migrateWithRetry` on
      Postgres). Nothing records what a database has had applied, so a change that is not
      idempotent cannot be written at all, two builds cannot be told apart by their schema, and
      a rollback has nothing to consult. Add `src/db/migrations.ts`: an ordered list of
      `{ id, sql }`, a `schema_migrations` table (`id`, `applied_at`), a pure
      `pendingMigrations(applied, all)` helper and one runner over an injected executor so both
      storages share it, each migration and its record in one transaction. The present string
      becomes migration `0001` unchanged — it is idempotent, so an existing database adopts it
      by running it once more — and the teaser sweep, which SPEC §7 makes a boot step, leaves
      the string and keeps running on every boot. No table, column, query, RPC contract or
      dependency change.
      Owns: `src/db/**`, `src/reader-state-repository.test.ts`,
      `docs/guides/database-pglite.md`.
      Accept: a fresh database applies every migration in order and records each; a second boot
      applies none; a migration appended later runs exactly once on a database that already
      holds the earlier ones; a failing migration leaves no record and fails the boot, so
      `/api/ready` does not answer `OK`; the teaser sweep still runs on every boot; the helper
      is unit-tested and the runner is asserted against a real PGlite directory opened twice.
      — `fd28705`

- [x] **68. A signal an alert can hang on.** SPEC §14 says "Alert on `catalog.refresh` failure
      streak and on `feed.next` p95 > 400ms". Both spans exist (`src/features/papers/catalog.ts`,
      `src/features/papers/application.ts`), but the breaker in `src/lib/source-guard.ts` opens
      in silence — `openedAt = now`, no log, no event — so the streak the spec alerts on leaves
      no trace, and no guide states either rule. Report the opening once per opening through a
      reporter injected into `createSourceGuard` (the guard stays pure; `src/lib/openalex.ts`
      passes a structured warning naming the source and the streak), and write both rules into
      `docs/guides/observability-setup.md` against the exact names the code emits, with the
      threshold, the window and what to do when each fires. Creating the rules is Gate C. No
      retry schedule, breaker threshold, ranking or PostHog change.
      Owns: `src/lib/source-guard.ts`, `src/lib/source-guard.test.ts`, `src/lib/openalex.ts`,
      `src/lib/openalex.test.ts`, `docs/guides/observability-setup.md`.
      Accept: three consecutive failures report one opening and a fourth call inside the
      cooldown reports nothing more; a success followed by three failures reports a second
      opening; two failures report nothing; the guide's two rules use the span names and the
      warning the code emits, with a threshold and a window each.
      — `eeb6b97`

- [x] **69. A content policy that names its scripts.** `deploy/Caddyfile` sends
      `frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'` — no
      `default-src` and no `script-src`, so an injected script runs exactly as it would with no
      policy. Send a policy with `default-src 'self'`, a `script-src` that admits neither
      `'unsafe-inline'` nor `'unsafe-eval'` (a per-response nonce or hashes for the scripts
      TanStack Start inlines for hydration), `connect-src` naming only the analytics hosts that
      are configured, and the four directives already there. `style-src 'self' 'unsafe-inline'`
      is allowed — the motion library of task 73 writes inline styles — scripts are the strict
      part. Whichever layer can know the nonce owns the header; the other stops sending one. If
      Start cannot nonce or hash its inline scripts, write that at the bottom and stop rather
      than ship `'unsafe-inline'` for scripts.
      Owns: `deploy/Caddyfile`, `src/routes/__root.tsx`, `scripts/smoke-staging.ts`,
      `docs/guides/deployment.md`.
      Accept: a document response from the built server carries exactly one
      `Content-Security-Policy` with `default-src` and a `script-src` free of `'unsafe-inline'`;
      the deck hydrates and pages under it with no violation reported; with PostHog and Sentry
      unset `connect-src` is `'self'` alone; `scripts/smoke-staging.ts` asserts the header and
      the hydrated deck.
      — `2fc9f09`

- [x] **70. Tooling without known-critical advisories.** `bun audit --prod` is clean over 257
      packages and CI gates on it, but the full `bun audit` lists 24 advisories — 3 critical, 14
      high, 5 moderate, 2 low — in `seroval`, `ws`, `protobufjs`, `minimatch`, `cross-spawn`,
      `@opentelemetry/core`, `@effect/platform` and `@ai-sdk/provider-utils`, reached through
      the test runner, the devtools and the workflow orchestrator. They never ship, and they
      run on every developer machine and CI runner with the repository's secrets beside them.
      Upgrade inside the declared ranges first, cross a major only where a critical or high
      survives, add no dependency.
      Owns: `package.json`, `bun.lock`.
      Accept: `bun audit` reports no critical and no high, or each survivor is written at the
      bottom with the package that pins it; `bun audit --prod` stays clean; `bun run validate`
      is green on the new lockfile before any other lane is joined.
      — `7e98e9f`; one moderate survives, `@effect/platform` 0.94.5 under the workflow
      orchestrator's Effect 3 peers (see the bottom of this file)

- [x] **71. Rule files that agree with the spec's inks.** SPEC §5.4 gives the page two spot inks
      with one job each — red for a like, blue for a save — while `CLAUDE.md` and `PROMPT.md`
      still list "one accent ink" among the non-negotiables, so an agent obeying its rules
      would paint the spec's colours back out. Make both lines say what §5.4 says. The
      integrator updates the spec's own status line ("P0 candidate", with P0–P3 shipped) at the
      join. No other rule changes.
      Owns: `CLAUDE.md`, `PROMPT.md`.
      Accept: neither file says "one accent ink"; both name the two inks and their one job
      each; nothing else in either file differs.
      — `1350b0f`

- [x] **72. A desk of two buttons and a quieter line under the nameplate.** The owner's
      requests. The sign-in sheet says "Sign in" and nothing more: the "Sign in to like papers."
      and "Sign in to save papers." lines go, and with them the reason the prompt atom carried —
      it becomes open or closed. Filters leave the desk; their one opener stays at the trailing
      edge of the line under the nameplate as a bare funnel glyph, no word and no box, filled
      while anything narrows the deck and still named "Filters, 2 on" for a screen reader.
      Saved clippings leave the desk too; the nameplate's trailing control is the way there,
      drawn as a book with its ribbon (`BookMarked`), so it reads as the shelf and not as the
      rail's save. The desk keeps Sign in (or Sign out), Share AcademiTok and a link to
      `/privacy` (task 66), which the sign-in sheet links as well.
      Owns: `src/routes/-index/app.tsx`, `src/routes/-index/sign-in-sheet.tsx`,
      `src/routes/-index/atoms.tsx`, `src/design-system/components/DeckNav.tsx`,
      `src/component/Responsive.test.tsx`.
      Accept: a like without an account opens a sheet whose only words are its title, the
      field, the button and the privacy link; the desk holds no Filters and no Saved clippings
      control; the opener under the nameplate has no visible text and no border, sits at the
      trailing edge, keeps a 44pt target, and is filled exactly while the deck is narrowed; the
      nameplate's trailing control leads to `/saved`; the 320×568 and sideways layouts in
      `src/component/Responsive.test.tsx` still hold.
      — `3624089`

- [x] **73. Motion on Apple's terms.** SPEC §5.5 allows three animations — the snap settle, a
      100 ms press stamp and the desk sliding in — so a sheet appears and vanishes inside one
      frame, a like changes colour with nothing moving under the finger, pills and notices pop
      in and out, and the first paint lands all at once. The owner asked for every swipe, press
      and transition to move as Apple's Human Interface Guidelines describe, with Framer Motion
      (`motion`, already in `package.json`; loaded through `LazyMotion` and `m` inside the
      design system so only the features used are shipped). Motion carries meaning and never
      waits: springs without overshoot for surfaces (sheets rise from the bottom edge on a
      phone and settle as a card on a wide screen, the desk slides from the leading edge, the
      scrim fades with them, and each can be dragged shut and leaves the way it came), an
      immediate press answer on every control from the one recipe in `foundation/control.ts`,
      a like and a save that answer with a short spring on the glyph, a double tap that prints
      a heart where the finger landed, pills, notices and state slides that enter and leave
      instead of popping, a clipping whose text settles as it becomes the page, and a first
      load that arrives in order — nameplate, line, clipping — without anything jumping. Every
      animation is interruptible, moves only `transform` and `opacity`, and under Reduce
      Motion becomes a short cross-fade. The deck keeps native scroll-snap: one clipping per
      viewport is the browser's job and no script drags it. Server-rendered text is visible
      before hydration. The CSS press stamp and the drawer's `starting:` transition are
      replaced, not doubled. Durations, springs and distances live in one exported table.
      After: 72.
      Owns: `src/design-system/**`, `src/styles.css`, `src/routes/-index/**`,
      `src/routes/-saved/**`, `src/component/**`, `docs/design-system/**`.
      Accept: opening and closing the desk, the filter sheet, the sign-in sheet and the
      shortcut sheet animate in both directions and can be reversed mid-flight; a press on any
      control answers within one frame; a like springs and a double tap prints its heart; with
      `prefers-reduced-motion: reduce` nothing translates or scales; the server HTML of `/`
      holds the nameplate and the first clipping with no `opacity: 0`; no long task over 50 ms
      during a snap (SPEC §11); the bundle budgets of `bun run size` hold; the browser tests
      pass without waiting on animations by sleeping.
      — `23027b8`; hydration JavaScript measures 224.3KiB gzip, plus a deferred 40.3KiB
      engine. SPEC §11 now budgets 235KiB for hydration; the enforced bundle checks pass.

---

## P1 leftover

- [x] **1. Persisted feed session state.** SPEC §16 remaining work: the cursor carries the
      session's seen ids, so a client can desynchronise from the server's idea of the session.
      Move it to a `feed_sessions` row (id, reader_id, seen paper ids, cursor, updated_at) with
      a TTL sweep. Accept: two `feed.next` calls with the same session id never repeat a paper
      even if the client passes a stale cursor; a fresh session id starts clean.
      — `41d1119`

- [x] **20. Anonymous reader cookie.** SPEC §17.1 settles `reader_id` on "anonymous cookie +
      `reader_id` in state, no login", but `src/db/reader-state-repository.ts` writes and reads the
      `reader_id` column as one module constant (`singletonId = "singleton"`, 42 uses) while the
      schema already carries `reader_id` on `impressions`, `reactions` and `feed_sessions` — so every
      visitor shares one reading history: one reader's saves, likes, hides, impressions, profile and
      feed-session seen-ids are handed to the next, the §16 session dedupe cannot tell two readers
      apart, and the desk and `/saved` show somebody else's clippings. Add one `ReaderId` Context
      service provided once per request from a first-party cookie (read via an `RpcMiddleware` beside
      the existing `RpcLogger`, name and id validation in one pure exported helper: `[A-Za-z0-9-]{8,64}`,
      everything else ignored rather than stored), have the repository replace the constant with that
      service, and have the client set the cookie from a generated id when the browser has none (no
      `document` on the server). A request with no cookie still resolves to `"singleton"` so offline
      scripts and existing tests keep their single-row behaviour. No login, no account model, no
      schema column, ranking, RPC contract or PostHog change.
      Accept: two reader ids keep separate saved sets, so a save under one is absent under the other;
      two `feed.next` calls with the same session id under different reader ids do not share seen
      papers; a request without the cookie resolves to `"singleton"` and a garbage cookie value is
      ignored instead of written; the cookie-name and id parser is unit-tested, and a repository test
      proves the two-reader separation.

- [x] **35. The 14-day seen filter and the `again` label.** SPEC §8.1 step 5 says a paper
      impressed in the last 14 days returns "only if score is in the top 3% and the pool is
      exhausted (labelled 'again')", but `buildFeedPage` in `src/features/papers/recommendation.ts`
      filters only session-seen ids, so a reader who stops at nine clippings on Monday is served
      yesterday's page on Tuesday: yesterday's papers rank on the affinity they just earned, take
      the top slots and push unseen work off the page, and nothing marks the repeat because
      `FeedItem` has no field for it. Add one pure exported `recentPaperIds` helper beside
      `buildFeedItems` over the reader's `view` reactions and an injected `now`, returning the ids
      viewed inside the 14-day window; drop those papers from the ranked candidates in
      `getPaperFeedSnapshot`; when the fresh candidates cannot fill a page of ten, refill the
      remaining slots from repeats inside the top 3% of the ranked list and mark them `again: true`
      (a new `again` boolean on `FeedItem`, carried through `buildFeedItems`); let `PaperSlide`
      print `Again` in the kicker line when it is set. No new dependency, no weight change, no RPC
      procedure, persistence or PostHog payload change, and the one-clipping-per-viewport snap is
      untouched.
      Accept: a paper viewed 3 days before the injected clock is absent from the next page while an
      unviewed paper in the same beat is present; a paper viewed 15 days before the injected clock
      ranks as fresh with `again: false`; a six-paper fresh pool on a ten-slot page is refilled with
      four repeats from the top 3% of the ranked list, each carrying `again: true`, and the slide
      renders `Again`; a repeat whose score sits outside that top 3% never fills an exhausted slot;
      the page still holds no duplicate ids and no topic above 2 of 10; the helper is unit-tested
      with an injected clock and the filter is asserted from the real `getPaperFeedSnapshot`.
      — `dbe2ecd`

## P2 — breadth

- [x] **2. `/saved` route.** SPEC §5: saved clippings as a static, filterable list, not a
      deck. Reuse the clipping component in a compact variant; no new design language. Accept:
      a saved paper appears there after a save and disappears after unsave; empty state reads
      as a broadsheet notice, not a spinner.
      — `70caa4a`
- [x] **3. `/paper/$id` permalink.** SPEC §5: canonical page per paper with the clipping
      anatomy, full metadata and a copyable citation (authors, year, title, venue, DOI or URL).
      Accept: URL renders server-side for a known id, unknown id returns the not-found notice,
      citation copies to the clipboard, and the deck's permalink control reaches it.
      — `e3d60a1`
- [x] **4. Saved-collection export (BibTeX).** SPEC §14: generate `.bib` from the saved
      set in the repository layer, one `@article` per paper, DOIs as `doi`, stable keys.
      Accept: a 3-paper fixture yields 3 parseable entries with stable keys across runs; no
      network calls.
      — `608bb76`
- [x] **5. Archival-drift metric on `feed.next`.** SPEC §17.3 keeps citation count as a quality
      signal on the condition that we measure whether the feed feels archival — there is no number
      for that today. Report the median publication year of each returned page as a property of the
      existing `feed.next` feed-health event, computed by a pure helper so it can be tested without
      PostHog. Measurement only: ranking output must not change. Accept: years 2019/2022/2024 report
      2022, even-sized pages average the two middle years, and the ranked page for a fixed seed is
      identical before and after.
      — `0cf58b2`
- [x] **6. `?` shortcut sheet.** SPEC §5.2 lists `?` as the last unbuilt row of the keyboard
      table: a sheet that names every binding so the deck is learnable without reading the spec.
      Open it on `?`, close on `?`/`Esc`, list the bindings from one shared table the key handler
      also reads so the sheet cannot drift from behaviour, and trap focus like the desk drawer.
      Accept: `?` opens and `Esc` closes the sheet; it lists every binding the handler implements
      and nothing it does not; each row's key text comes from the same source as the handler; the
      sheet is reachable and dismissable by keyboard alone with focus returning to where it left.
      — `46418df`
- [x] **10. Source politeness guard ahead of the P2 sources.** SPEC §7 requires, for every source,
      exponential backoff (1s → 8s, 3 tries), a hard 10s timeout and a circuit break of 15 minutes
      after 3 consecutive errors. `src/lib/openalex.ts` has only the timeout and a serial request
      queue, so the first arXiv/Crossref client would be written against a client with no backoff
      and no breaker — the reason §7 lists a second source before those entries unblock. Add one
      small guard module beside the catalog client holding the attempt schedule and the breaker
      state machine, with time injected so it is testable, and use it to wrap the OpenAlex request
      instead of the bare `fetch`. No new source, no dependency, no ranking, RPC contract or
      PostHog change. Accept: attempt delays double from 1s and are capped at 8s across three
      attempts; three consecutive failures open the breaker so a call inside 15 minutes fails
      without a fetch, and a single success resets the streak; an upstream failure still falls back
      to the frozen seed edition; the guard is unit-tested with injected clock and fake request.
      — `aca77a9`
- [x] **12. Map source concepts onto the beats.** SPEC §17.2 keeps the fixed nine beats only on the
      condition that source concepts are mapped onto them, but `detectTopics` reads title and
      abstract keywords alone and files every miss under `Education`, while OpenAlex already ships
      concept metadata the mapper throws away — so a quantum-mechanics paper with no beat keyword
      spends an education slot, earns education affinity and counts as education in the §8.4 topic
      mix. Add a pure `conceptTopics` helper in `src/lib/topic-beats.ts` mapping OpenAlex concept
      names onto the nine beats, and let `detectTopics` fall back to it before the `Education`
      fallback. Keyword matches keep precedence, `matchedTopics` stays as is, and no source,
      dependency, RPC contract or PostHog payload changes. Accept: text with no beat keyword but
      concepts naming "Quantum mechanics" files under `Physics`; a keyword beat plus a conflicting
      concept keeps the keyword beat; text and concepts matching nothing still reports `Education`;
      the helper and the fallback order are unit-tested.
      — `39596ac`

- [x] **14. Impression retention sweep.** SPEC §6 sets retention at 90 days for impressions and
      forever for reactions, but the only TTL in the repository is `sweepFeedSessions` — impressions
      are deleted only by the one-off `reader_state` migration, so a row per armed slide accumulates
      without bound and the 14-day seen-filter keeps walking rows nobody may read again. Add a pure
      `impressionCutoff` helper beside `feedSessionTtlMs` returning the 90-day boundary, and delete
      impressions older than it in the same sweep the feed request already runs, leaving reactions
      untouched. No ranking, RPC contract, schema or PostHog change. Accept: an impression shown 91
      days before the injected clock is gone after a sweep while one shown 89 days before survives;
      reactions of any age survive; two sweeps in a row delete nothing the second time; the cutoff
      helper is unit-tested.
      — `f284725`

- [x] **18. Serve the feed from the stored catalog pool.** SPEC §16 names this as the remaining P1
      work: "persist the OpenAlex catalog in `papers` instead of refetching per page". `savePapers`
      already writes the pool, but `resolveCatalog` in `src/features/papers/application.ts` still
      calls OpenAlex on every `feed.next` and never reads the rows back — so ten swipes are ten
      upstream requests, against §7's cached-response rule, §15's politeness rule and §11's warm p95
      budget, and the 24-hour refresh in §6 has nothing to refresh. Add a repository read of `papers`
      rows fetched within the 24-hour TTL, export a pure `poolCutoff` boundary beside
      `impressionCutoff` in `src/db/reader-state-repository.ts`, and let `resolveCatalog` rank the
      stored pool when it holds at least a page times three (`10 × 3`) papers for the requested beat,
      fetching and storing only otherwise; the frozen seed edition stays the fallback when the pool
      is empty and upstream fails. No ranking, RPC contract, schema or PostHog change. Accept: two
      `feed.next` calls inside the TTL window make one upstream request while a pool fetched two days
      before the injected clock makes a fresh one; a pool with fewer than 30 papers for the requested
      beat still refreshes; an empty pool plus a failing upstream still serves the offline edition;
      the TTL boundary helper is unit-tested.
      — `cb77936`

- [x] **23. Serve the saved-collection BibTeX.** SPEC §14 and the P2 line "saved-collection
      export (BibTeX)" are only half-built: `formatBibtex` and `getSavedBibtex` sit in
      `src/features/papers/application.ts`, but nothing calls `getSavedBibtex` — no route, no
      control — so a reader cannot obtain the `.bib` for the clippings they saved and the P2
      feature is unreachable from the app. Add one `GET /api/saved.bib` HTTP route beside
      `HealthRoute` in `src/routes/api/$.ts` that resolves the request's `ReaderId` from the cookie
      with the same `readerIdFromCookieHeader` the RPC middleware uses, runs `getSavedBibtex`, and
      answers as an attachment named `academitok-saved.bib`; add a `LinkButton`
      export control in the `/saved` header beside "Back to the edition", rendered only when the
      morgue file holds clippings. No new dependency, no route file, no RPC contract, ranking or
      PostHog change — `formatBibtex` stays as it is.
      Accept: `GET /api/saved.bib` answers with exactly the `getSavedBibtex` body and an attachment
      filename; a three-paper saved set parses as three `@article` entries with stable keys; the
      route is exported and merged into `AllRoutes`, and a request without the cookie resolves to
      the singleton reader; an empty saved set answers an empty body, never a 500; `/saved` shows
      the export control when clippings exist and hides it when the morgue file is empty; a test
      asserts the route registration, the attachment headers and the body from the real handler.
      — `1ea7eaf`

- [x] **27. Near-duplicate title collapse in the catalog.** SPEC §7's ingestion flow requires papers to
      be upserted "by DOI, dedupe by normalised title (Jaccard > 0.9)" and §13 lists "title
      near-duplicate collapse" as an ingestion test, but `dedupeByTitle` in `src/lib/openalex.ts` keys on
      `paper.title.toLowerCase()` — exact identity only — so a DOI-less preprint and its published
      version, or the same work re-served with a changed subtitle, capitalisation or punctuation, both
      land in the pool, take two of the ten page slots and pay twice into the ≤2-per-topic cap that §8.1
      sets as a zero duplicate rate. Replace the exact-key filter with one pure exported
      `collapseTitleDuplicates` helper (normalise a title to lowercase alphanumeric tokens, compare the
      two token sets by Jaccard similarity, drop a paper whose title matches an already-kept title above
      0.9) and call it where `dedupeByTitle` is called today, keeping input order and the first paper of
      each group. No new source, dependency, ranking term, RPC contract or PostHog payload change, and
      the frozen seed edition stays as it is.
      Accept: titles differing only in case and punctuation collapse to the first; two titles sharing
      more than nine tenths of their tokens collapse; unrelated titles in the same beat all survive in
      input order; titles at or below the 0.9 boundary are both kept, so one-token titles never collapse
      accidentally; the helper is unit-tested on those cases.
      — `d480596`

---

## P3 — optional

- [x] **7. Reading-time completion in the dwell event.** SPEC §16 P3 lists reading-time analytics;
      dwell is measured and `readMinutes` is shown, but the analytics event carries no estimate, so
      nobody can tell a 90-second abstract read from a 2-second bounce. Add a pure ratio helper
      (measured dwell over estimated read time, clamped to 1) and send `read_minutes` plus
      `completion` on the existing `dwell` feed-health event. Measurement only: no ranking,
      persistence or contract change beyond threading `readMinutes` to the analytics call. Accept: a
      2-minute clipping dwelled 60 s reports 0.5, an over-read reports 1, a missing or zero estimate
      reports null, and PostHog staying unconfigured changes nothing.
      — `6f3beaf`

- [x] **8. Archival-drift readout on the desk.** SPEC §4 lists `stats` on `/desk` and SPEC §17.3
      keeps citation count as a quality signal only "if we measure whether the feed feels archival" —
      `medianYear` is computed for PostHog (task 5) but no reader can see it, so the decision has no
      visible input. Show the loaded edition's archival drift in the desk drawer: median publication
      year plus how many papers predate the newest paper on the page by more than ten years. Compute
      both from one pure `archivalDrift` helper next to `medianYear`, render with the existing
      `StatCard`/`Grid` primitives. Display only: no ranking, RPC contract or PostHog payload change.
      Accept: years 2010/2016/2024 report median 2016 and 1 of 3 older than a decade (threshold taken
      from 2024, the newest on the page); a page with no years renders an em dash, never `NaN`; the
      helper is unit-tested; the ranked page for a fixed seed is unchanged.
      — `cf473fa`

- [x] **9. Shareable edition as plain text.** SPEC §16 P3 lists shareable "editions", but a deck
      page only exists inside the app, so a reader cannot hand one to a colleague. Add a pure
      `formatEdition` helper beside `formatCitation` that renders the loaded page as a broadsheet
      notice: one masthead line naming the edition and folio, then one line per clipping in page
      order with kicker, headline, first author and year, and the DOI or source URL. Add a copy
      control that writes it to the clipboard and announces success in the permalink's live-region
      pattern. No new route, no persistence, no network. Accept: a 3-paper page yields exactly one
      header line and three clipping lines in page order, each carrying its source URL; an empty
      page yields an empty string and the control stays disabled; a failed clipboard write is
      reported, never silent; the helper is unit-tested.
      — `ad6ca64`

- [x] **11. Beat-mapping coverage on `feed.next`.** SPEC §17.2 keeps the fixed nine beats on the
      condition that source papers are mapped onto them, but `detectTopics` in
      `src/lib/openalex.ts` files every paper whose title and abstract carry no beat keyword under
      `Education`, so an unmapped paper spends an education slot in the ≤2-per-topic cap, earns
      education affinity and counts as an education paper in the §8.4 topic mix — nobody can tell a
      real education paper from a fallback, and the open decision has no number to revisit it with.
      Move the beat keyword table and the keyword match into one pure exported `matchedTopics`
      helper that returns the beats that actually matched, keep `detectTopics` as that helper plus
      today's `Education` fallback, and report `unmatched_beat_count` on the existing `feed.next`
      feed-health event beside `median_year`. Measurement only: ranking output must not change.
      Accept: a page whose three papers match no beat, one beat and no beat reports 2; a page where
      every paper matches a beat reports 0; an empty page reports 0, never `NaN`; `detectTopics`
      still returns `["Education"]` for unmatched text; the helper is unit-tested; the ranked page
      for a fixed seed is identical before and after.
      — `d7e214f`

- [x] **13. Citation-age skew on `feed.next`.** SPEC §17.3 keeps citation count as a quality
      signal on the condition that we measure the archival bias it introduces; `feed.next` reports
      `median_year` (how old the page feels) but nothing reports the half of the decision the
      damping is meant to offset — whether the page's citations sit on its old clippings. Add a pure
      `citationAgeSkew` helper beside `medianYear` in `src/lib/feed-analytics.ts` that splits a page
      on its median year and returns the median citation count either side, and report both on the
      existing `feed.next` feed-health event. Measurement only: no ranking, RPC contract or
      persistence change, and the log10/3 damping stays as it is.
      Accept: years 2010/2016/2024 with citations 400/50/10 report 400 for the older clippings and
      30 for the newer ones (a clipping dated exactly the median year counts as newer); a page with
      no years reports null for both, never `NaN`; a one-paper page reports null older and its own
      citations as newer; the helper is unit-tested; the ranked page for a fixed seed
      is identical before and after.
      — `ed2ea39`

- [x] **15. Citation-age skew on the desk.** SPEC §17.3 keeps citation count as a quality signal only
      on the condition that we measure the archival bias it introduces, and the desk is where that
      decision is meant to be revisited. `archivalDrift` (task 8) is rendered there, but
      `citationAgeSkew` (task 13) stays in PostHog, so a reader sees how old the page feels and never
      which side of the page its citations sit on — the half `log10`/3 damping exists to offset. Render
      the older and newer median citation counts from the same loaded snapshot in the desk's Archival
      drift block, using the existing `StatCard`/`Grid` primitives. Display only: no helper, ranking,
      RPC contract or PostHog payload change.
      Accept: years 2010/2016/2024 with citations 400/50/10 render 400 and 30; an empty side or an
      unloaded snapshot renders an em dash, never `NaN`; no ranking output changes.
      — `667e0a0`

- [x] **16. Topic entropy on `feed.next`.** SPEC §8.4 lists Shannon topic entropy at ≥ 1.6 nats per
      50 impressions and open decision 2 keeps the fixed nine beats only until someone can tell
      whether those beats are too coarse — `feed.next` reports `median_year`,
      `unmatched_beat_count` and both citation medians, but nothing reports how evenly a page spreads
      across beats, so a page of ten near-identical topics looks the same as a well-mixed one. Add a
      pure `topicEntropy` helper beside `medianYear` in `src/lib/feed-analytics.ts` returning the
      Shannon entropy in nats of the page's primary beat per clipping, and report `topic_entropy` on
      the existing `feed.next` feed-health event beside `median_year` (ten clippings per page, so
      five consecutive page events are the §8.4 per-50-impressions window). Measurement only: no
      ranking, RPC contract, persistence or desk change, and the ≤2-per-topic cap stays as it is.
      Accept: three clippings on three distinct beats report ln 3 ≈ 1.099; ten clippings all on one
      beat report 0; an empty page reports 0, never `NaN`; the helper is unit-tested; the ranked page
      for a fixed seed is identical before and after.
      — `06d08de`

- [x] **17. Topic mix on the desk.** SPEC §8.4 asks for Shannon topic entropy at ≥ 1.6 nats per 50
      impressions and open decision 2 keeps the fixed nine beats only until someone can tell whether
      those beats are too coarse. `topicEntropy` (task 16) reports it to PostHog but no reader can see
      it, so the decision has no visible input on the same desk that already shows archival drift
      (task 8) and citation-age skew (task 15). Render the loaded page's entropy in nats plus how many
      distinct beats it spreads across, in the desk drawer, reusing `topicEntropy` and the existing
      `StatCard`/`Grid` primitives. Display only: no helper, ranking, RPC contract, persistence or
      PostHog payload change.
      Accept: a page with three clippings on three beats renders 1.10 nats and 3 beats; ten clippings
      all on one beat renders 0 and 1 beat; an unloaded snapshot renders an em dash, never `NaN`; the
      ranked page for a fixed seed is unchanged.
      — `4a5f8d9`

- [x] **19. Gazette shell metadata.** SPEC §16 P3 lists a native shell; the smallest honest slice
      is what the shell claims about the app, and `public/manifest.json` still carries the TanStack
      sample identity (`"name": "Create TanStack App Sample"`, black `theme_color`, sample-logo
      icons) that no head ever links — a reader adding the deck to a home screen gets somebody
      else's name and a gutter that fights the paper ground. Replace the manifest with the gazette
      identity (`short_name`/`name` naming AcademiTok, `start_url: "/"`, `display: "standalone"`,
      `background_color` = `--color-paper-deep`, `theme_color` = `--color-ink`), link it from the
      root route head beside a matching `theme-color` meta, and delete the sample icon entries and
      their two unused logo files until a gazette mark exists (shortcut: no install artwork yet,
      add icons when the mark is drawn). No dependency, no route, no design-system change.
      Accept: the manifest parses, carries the AcademiTok name, `start_url: "/"`,
      `display: "standalone"` and no TanStack sample text; the root head links `/manifest.json`
      with a `theme-color` equal to the manifest's; `logo192.png`/`logo512.png` are gone and nothing
      references them; a test asserts name, start URL, display, the two colours and the head link
      from the real files.
      — `6460591`

- [x] **21. Installed-shell safe areas.** SPEC §16 P3 lists a native shell and task 19 gave the
      manifest the gazette identity with `display: "standalone"`, but the root viewport meta is
      `width=device-width, initial-scale=1` with no `viewport-fit=cover`, and no component reads
      `env(safe-area-inset-*)` — so in the installed window the masthead strip slides under the
      status bar and the rail and folio under the home indicator, while the same page in a browser
      tab looks correct. The deck is deliberately edge-to-edge (§5.1), so the insets belong in the
      design-system components (`FeedDeck` and `PaperSlide`'s masthead/footer strip and rail), not
      in route or feature code. Add `viewport-fit=cover` to the viewport meta and pad those edges
      by the four insets, leaving the paper ground, the type measure and the one-clipping-per-
      viewport snap untouched. No dependency, route, ranking, RPC contract or PostHog change.
      Accept: the root head's viewport meta carries `viewport-fit=cover`; the deck and the clipping
      strip read `env(safe-area-inset-top|right|bottom|left)`; with zero insets (a browser tab) the
      deck still shows exactly one clipping with the masthead strip fully inside the viewport; a
      test asserts the meta from `rootHead()` and the inset usage from the real component files.
      — `a27f7ab`

- [x] **22. Gazette mark as the tab and install icon.** SPEC §16 P3 lists a native shell; tasks 19
      and 21 gave it the AcademiTok manifest and the safe-area insets, and task 19 left the icons
      out with the note "add icons when the mark is drawn". Nothing has been drawn, so the shell is
      nameless in the places a reader actually sees it: `rootHead()` links no icon, so the tab falls
      back to `/favicon.ico` — the TanStack sample mark still sitting in `public/` beside the two
      unreferenced sample logos (`tanstack-circle-logo.png`, `tanstack-word-logo-white.svg`) — and
      the manifest has no `icons`, so an installed deck shows a generic glyph. Draw the mark once
      as a hand-written SVG on the paper tokens (ink ground, paper serif `A`, one vermilion
      hairline), serve it from `/mark.svg` as the favicon and the single manifest icon
      (`"sizes": "any"`, `image/svg+xml`), link it from `rootHead()`, and delete the three sample
      assets. No dependency, route, design-system component, ranking, RPC contract or PostHog
      change.
      Accept: `public/mark.svg` exists and parses as SVG using only `--color-ink`/`--color-paper`/
      `--color-stamp` values; `public/manifest.json` lists that one icon with `image/svg+xml`;
      `rootHead()` links `/mark.svg`; `favicon.ico`, `tanstack-circle-logo.png` and
      `tanstack-word-logo-white.svg` are gone and nothing in `src/` references them; a test asserts
      the manifest icon and the head link from the real files, that `public/mark.svg` exists, and
      that the three sample assets do not; the shell-metadata test stops asserting `icons` is
      undefined.
      — `240bc03`

- [x] **24. Name the offline edition.** SPEC §7 promises the frozen seed file is served "with a
      visible 'offline edition' notice. Never an empty screen", and §16 P3's native shell makes
      the promise load-bearing: in an installed deck with no network the reader is handed the seed
      clippings dressed as the live edition. `resolveCatalog` in
      `src/features/papers/application.ts` swaps in `curatedPapers` on an upstream failure and
      returns the same shape either way, and neither `FeedSnapshot` nor `PaperSlide` has anywhere
      to say where a page came from. Have `resolveCatalog` report its own origin (`"pool"` for the
      stored-page branch, `"live"` for a fresh fetch, `"seed"` for the frozen fallback), add one
      `origin` field to `FeedSnapshot` — leave `FeedPage` alone so `saved.list` keeps its shape —
      carry it through `getPaperFeedSnapshot` and the next-page append in
      `src/routes/-index/atoms.tsx`, and let `PaperSlide` print `Offline Edition · No. 042` in the
      masthead strip that already prints `Evening Edition · No. 042` when the origin is `seed`. No
      new component, no design-language, ranking, PostHog or dependency change, no change to
      `FeedPage` or `saved.list`, and the one-clipping-per-viewport snap is untouched.
      Accept: an empty pool with a failing upstream reports `origin: "seed"` and the strip reads
      `Offline Edition`; a warm pool reports `"pool"` and a successful fetch `"live"`, both with the
      strip still reading `Evening Edition`; a page appended by `loadNextPaperPage` keeps the first
      page's origin; the origin and strip assertions run from the real `getPaperFeedSnapshot`
      (stubbed fetch, temp PGlite dir) and from `renderToStaticMarkup` of the component.
      — `6bbdb0d`

- [x] **25. Median dwell readout on the desk.** SPEC §8.4 sets median dwell at ≥ 8s and §16 P3
      lists reading-time analytics, but the number is unread: `dwell` carries a per-clip `dwell_ms`
      to PostHog (task 7) and `ReaderState.impressions` already holds `dwellMs`, while the desk
      drawer shows archival drift (task 8), citation skew (task 15) and topic mix (task 17) and
      never how long the reader actually stays. `FeedStats` in `src/api/paper-schema.ts` carries
      five page counts and no dwell figure. Add a pure `medianDwell` helper beside `median` in
      `src/lib/feed-analytics.ts` over the dwells with a recorded value, report it as
      `medianDwellMs` on `FeedStats` from the reader's last 50 impressions (the §8.4 window task 16
      already uses), and render it in the desk's stats block with the existing `StatCard`/`Grid`
      primitives in seconds beside its 8s target. Display only: no ranking, RPC procedure,
      persistence or PostHog payload change, and the one-clipping-per-viewport snap is untouched.
      Accept: dwells of 4s/6s/20s report 6000 ms and the desk renders `6.0 s`; an even sample
      averages the middle pair; a reader with no recorded dwell reports null and the desk renders an
      em dash, never `NaN` or `0`; the helper is unit-tested and reaches `getPaperFeedSnapshot` from
      the real `ReaderState.impressions`; the ranked page for a fixed seed is identical before and
      after.
      — `0cde77a`

- [x] **26. Median reading completion on the desk.** SPEC §16 P3 lists reading-time analytics and
      task 7 already computes a per-clip `completion` ratio (measured dwell over estimated read
      time, clamped to 1) for the PostHog `dwell` event, but nothing aggregates it: the desk shows
      median dwell beside its 8 s target (task 25) and never whether the clippings are read to the
      end, so a page of 4-second bounces and a page of abstracts read twice over look identical.
      Add a pure `medianCompletion` helper beside `medianDwell` in `src/lib/feed-analytics.ts` over
      values produced by the existing `readingCompletion` (drop clippings whose estimate is missing
      or zero, then take the median of the rest), report it as `medianCompletion` on `FeedStats`
      from the reader's last 50 dwell reactions joined to their paper's `readMinutes` in the loaded
      catalog, and render it in the desk's Reading pace block with the existing `StatCard`/`Grid`
      primitives as a percentage beside the 100% target. A clipping whose paper is not in the
      loaded catalog is dropped rather than counted as zero. Display only: no ranking, RPC
      procedure, persistence or PostHog payload change, and the one-clipping-per-viewport snap is
      untouched.
      Accept: a 2-minute clipping dwelled 60 s and a 4-minute clipping dwelled 120 s both report
      0.5 and the desk renders `50%`; an over-read reports 1 and a clipping with no estimate is
      dropped from the median, never counted as 0; a reader with no recorded completion reports null
      and the desk renders an em dash, never `NaN` or `0%`; the helper is unit-tested and reaches
      `getPaperFeedSnapshot` from real `ReaderState` dwell reactions; the ranked page for a fixed
      seed is identical before and after.
      — `37c6cf5`

- [x] **28. Hide rate and open-source rate on the desk.** SPEC §8.4 sets hide rate at ≤ 3% and
      open-source rate at ≥ 12%, and the rail records both as `hide` and `open-site` reactions the
      desk never counts: it shows archival drift (task 8), citation skew (task 15), topic mix
      (task 17), median dwell (task 25) and median completion (task 26), while the two numbers the
      feed is judged on exist only as per-event PostHog properties with no rate over the reader's
      window, so nobody can tell a page of clippings read and opened from a page of clippings
      dismissed. Add one pure `reactionRates` helper beside `medianDwell` in
      `src/lib/feed-analytics.ts` over the reaction kinds and the §8.4 window of the reader's last
      50 `view` reactions: hide rate and open-site rate, each `null` when the window holds no view.
      Report both as `hideRate`/`openSourceRate` on `FeedStats`, and render them in the desk's
      Reading pace block with the existing `StatCard`/`Grid` primitives as percentages beside
      their 3% and 12% targets. Display only: no ranking, RPC procedure, persistence or PostHog
      payload change, and the one-clipping-per-viewport snap is untouched.
      Accept: a 50-view window with 1 hide and 6 open-site reactions reports 0.02 and 0.12
      and the desk renders `2.0%` and `12%`; a reader with no view reactions reports null for both
      and the desk renders an em dash, never `NaN` or `0%`; the helper is unit-tested and its
      counts reach `getPaperFeedSnapshot` from the real `ReaderState` view/hide/open-site
      reactions; the ranked page for a fixed seed is identical before and after.
      — `3c48da4`

- [x] **29. Saves per 100 impressions on the desk.** SPEC §8.4 sets saves at ≥ 1.0 per 100
      impressions and the rail records a save as a `bookmark` reaction, but the desk's Reading pace
      block shows median dwell (task 25), median completion (task 26), hide rate and open-source
      rate (task 28) and never the number the feed is judged on for keeping value — so a window of
      clippings read and kept looks the same as a window of clippings read and discarded. Add one
      pure `savesPerHundred` helper beside `reactionRates` in `src/lib/feed-analytics.ts` over the
      same §8.4 window of the reader's last 50 `view` reactions, counting the `bookmark` reactions
      in that window and returning `null` when the window holds no view. Report it as
      `savesPerHundred` on `FeedStats`, and render it in the desk's Reading pace block with the
      existing `StatCard`/`Grid` primitives beside its 1.0 target. Display only: no ranking, RPC
      procedure, persistence or PostHog payload change, and the one-clipping-per-viewport snap is
      untouched.
      Accept: a 50-view window with 2 `bookmark` reactions reports 4 and the desk renders `4.0`; a
      window of views with no bookmark reports 0 and renders `0.0`, never an em dash; a reader with
      no view reactions reports null and the desk renders an em dash, never `NaN`; the helper is
      unit-tested and its counts reach `getPaperFeedSnapshot` from the real `ReaderState`
      view/bookmark reactions; the ranked page for a fixed seed is identical before and after.
      — `75ee75a`

- [x] **30. Undo a hide from the notice line.** SPEC §5.2 promises `h` hides with "undo via
      toast (5s)" and §10 promises a failed reaction is "never a silent divergence", but no notice
      surface exists anywhere in `src/` — `reactToPaperAtom` filters a hidden paper straight out of
      the deck and `app.tsx` jumps to the next clipping, so a mistyped `h` permanently drops the
      paper from the feed and writes a −5 topic-affinity signal with no way back, and `s` files a
      clipping with no confirmation at all. Add one `Notice` component to the design-system
      components (fixed above the bottom safe-area inset, paper ground, hairline rule, mono caps
      label, optional single action, `role="status"`) and register it in `registry.ts`; render it
      from `app.tsx` with a 5s lifetime: hiding shows `Clipped out` with an `Undo` action that
      restores the clipping at its previous index and toggles the `hide` reaction back off, saving
      shows `Filed in clippings` with no action. Wire the removal through one pure exported helper
      (`removeItemAt` returning the item and its index, plus `restoreItem` putting it back) so the
      restore is testable without a browser. No new dependency, no route, no ranking, RPC contract,
      schema or PostHog change, and the one-clipping-per-viewport snap is untouched.
      Accept: `h` removes the clipping, shows `Clipped out` and restores it at its previous index
      when `Undo` is activated by pointer or keyboard, with the `hide` reaction inactive
      afterwards; the notice disappears after 5s of inaction and the clipping stays removed; `s`
      shows `Filed in clippings` with no action; `Esc` dismisses the notice without moving deck
      focus; `removeItemAt`/`restoreItem` round-trip a three-item page and are unit-tested, and a
      test renders the notice from the real component for the label, the status role and the
      optional action.
      — `c77c005`

- [x] **31. Topic entropy over the §8.4 impression window on the desk.** SPEC §8.4 sets Shannon
      topic entropy at ≥ 1.6 nats per 50 impressions and open decision 2 keeps the fixed nine beats
      only until someone can tell whether those beats are too coarse — but the desk's Topic mix
      block (task 17) renders `topicEntropy` over the loaded page's ten clippings, the wrong window
      for a floor defined per 50 impressions, so a well-mixed page is judged against a target it
      was never measured on. Add `windowTopicEntropy` to `FeedStats` as the entropy of the reader's
      last 50 impressions (the §8.4 window `medianDwell` already uses), computed in
      `getPaperFeedSnapshot` by reusing the existing `topicEntropy` over the primary beat of each
      impression's paper from the loaded catalog, and render it in the desk's Topic mix block with
      the existing `StatCard`/`Grid` primitives beside its 1.6 nats floor. An impression whose
      paper is not in the loaded catalog is dropped rather than counted as a beat. Display only: no
      new helper, no ranking, RPC procedure, persistence or PostHog payload change, and the
      one-clipping-per-viewport snap is untouched.
      Accept: a window of three impressions on three distinct beats reports ln 3 ≈ 1.10 and a
      fifty-impression window on one beat reports 0; an impression older than the window's fifty
      does not move the figure; a reader with no impressions, or whose impression papers are absent
      from the loaded catalog, reports null and the desk renders an em dash, never `NaN` or `0`; the
      figure reaches `getPaperFeedSnapshot` from real `ReaderState.impressions`; the ranked page for
      a fixed seed is identical before and after.
      — `beeb177`

- [x] **32. Archival drift over the §8.4 impression window on the desk.** SPEC §17.3 keeps citation
      count as a quality signal on the condition that we "measure whether the feed feels archival",
      and task 31 has just shown the desk reading a window-scoped metric off the wrong window: the
      Archival drift block renders `archivalDrift` over the loaded page's ten clippings, so the
      question §17.3 actually asks — does the feed this reader receives feel archival — is answered
      one page at a time and never over what the reader has read. `getPaperFeedSnapshot` already
      builds `windowPapers` (the last 50 `view` reactions joined to the loaded catalog) for
      `windowTopicEntropy`. Reuse it to report `windowMedianYear` on `FeedStats` through the existing
      `medianYear` helper, and render it in the desk's Archival drift block with the existing
      `StatCard`/`Grid` primitives beside the page figure, its helper naming the 50-impression
      window. An impression whose paper is not in the loaded catalog is dropped rather than counted
      as a year. Display only: no new helper, no ranking, RPC procedure, persistence or PostHog
      payload change, and the one-clipping-per-viewport snap is untouched.
      Accept: a window of three impressions on 2019/2022/2024 reports 2022 and the desk renders it
      beside the loaded page's median year; an even-sized window averages the two middle years; an
      impression older than the window's fifty does not move the figure; a reader with no
      impressions, or whose impression papers are absent from the loaded catalog, reports null and
      the desk renders an em dash, never `NaN`; the figure reaches `getPaperFeedSnapshot` from real
      `ReaderState` view reactions; the ranked page for a fixed seed is identical before and after.
      — `80327d9`

- [x] **33. Duplicate rate over the §8.4 impression window on the desk.** SPEC §8.4 sets duplicate
      rate per page at exactly 0 and AGENTS.md calls rotation a bug, but nothing measures it: the
      desk shows the other six feed-health numbers while `reactionWindow` in
      `src/lib/feed-analytics.ts` counts views, hides, opens and saves from the reaction kinds alone
      and never looks at which papers they name, so a session that is served the same clipping twice
      (a stale cursor, a pool refetch, a session-dedupe miss) looks identical to a clean one. Add one
      pure `duplicateRate` helper beside `savesPerHundred` over the paper ids of the reader's last 50
      `view` reactions, the §8.4 window, returning the share of views whose paper already appeared
      earlier in that window and `null` when the window holds no view. Report it as
      `windowDuplicateRate` on `FeedStats` from the view reactions' `paperId`s in
      `getPaperFeedSnapshot` — collected from the reactions themselves, not from `windowPapers`, so a
      repeat of a paper missing from the loaded catalog still counts — and render it in the desk's
      Topic mix block with the existing `StatCard`/`Grid` primitives as a percentage beside its 0%
      target. Display only: no ranking, RPC procedure, persistence or PostHog payload change, and the
      one-clipping-per-viewport snap is untouched.
      Accept: a 50-view window whose 48 distinct papers carry 2 repeats reports 0.04 and the desk
      renders `4.0%`; a window of 50 distinct papers reports 0 and renders `0.0%`, never an em dash;
      a repeat older than the window's fifty does not move the figure; a reader with no view
      reactions reports null and the desk renders an em dash, never `NaN`; the helper is unit-tested
      and its count reaches `getPaperFeedSnapshot` from real `ReaderState` view reactions; the ranked
      page for a fixed seed is identical before and after.
      — `ab9e1f9`

- [x] **34. Cold-feed failure rate on `feed.next`.** SPEC §8.4 sets cold-feed failure at < 0.5% and
      it is the last row of the metric table nothing reports: `trackFeedPageEvent` in
      `src/lib/feed-analytics.ts` sends `item_count`, `duplicate_count`, `median_year`,
      `unmatched_beat_count`, `topic_entropy` and both citation medians, but not where the page came
      from — task 24 added `origin` to `FeedSnapshot` and `PaperSlide` prints it, while the analytics
      event still cannot tell a served pool page from the frozen seed edition, so the share of pages
      the reader never really received has no numerator. Add `origin` to the existing `feed.next`
      payload from `snapshot.origin` (`"pool"`, `"live"` or `"seed"`), so the per-page share of
      `seed` is the §8.4 rate. Measurement only: no ranking, RPC contract, schema, desk or widget
      change, and the frozen seed edition stays as it is.
      Accept: a snapshot with `origin: "seed"` sends `origin: "seed"`, and pool and live snapshots
      send their own origin; the field is sent on every page, including an empty one; the ranked page
      for a fixed seed is identical before and after; the payload is asserted from a real
      `trackFeedPageEvent` call with the PostHog client mocked, and PostHog staying unconfigured
      changes nothing.
      — `606cdc9`

- [x] **35. An edition link the reader can hand to somebody.** SPEC §16 P3 lists shareable
      "editions" and the desk's `CopyBlock` ("Share this edition", `app.tsx`) already copies
      `formatEdition`'s plain text, but text is not a link: whoever receives it cannot open the same
      ten clippings, and `feed.next` has no way to serve a named page — `getPaperFeedSnapshot`
      always ranks, so a shared list would come back as a different order on a different reader.
      Make the notice copyable _and_ openable: add a pure `formatEditionLink(papers, baseUrl)` in
      `src/features/papers/citation.ts` returning `<baseUrl>/?edition=<ids>`, ids in page order,
      empty string for an empty page; add `edition: Schema.optional(Schema.Array(Schema.String))`
      to `FeedRequest` (≤ 10 ids, `paper-schema.ts`); in `getPaperFeedSnapshot` serve a pinned page
      when the field is present — the catalog items named by the ids, in the given order, missing
      ids dropped, `nextCursor: null`, no ranking, diversity, seen-filter or session write — and
      leave every other request path untouched; read the param through `validateSearch` on `/`
      so the loader passes it into the request; and append the link to the copied text in the desk
      `CopyBlock` so the plain notice and the link travel together. No new route, no persistence
      column, no RPC procedure, no PostHog payload and no change to the ranked page for a fixed
      seed.
      Accept: `formatEditionLink` of a three-paper page renders `/?edition=<first>,<second>,<third>`
      in page order and an empty page renders `""`; a `feed.next` request with those ids returns
      exactly those papers in that order with a null cursor and works the same for a reader who has
      never seen them; an unknown id is dropped instead of failing the page, and eleven ids are
      rejected by the schema; opening `/?edition=…` for a fixed set renders the same first clipping
      as the page it was copied from; a request without `edition` ranks exactly as before, so the
      fixed-seed page is identical; the helper is unit-tested and `bun run validate` is green.
      — `4bf1b6a`

- [x] **36. A name and a description for every surface.** SPEC §16 P3's native shell and the P2
      permalink exist so a clipping can leave the deck, but no surface answers "what is this link":
      `rootHead()` in `src/routes/__root.tsx` carries one static `AcademiTok Gazette` title and no
      `description`, `src/routes/index.tsx` and `src/routes/saved.tsx` set no `head` at all, and
      `src/routes/paper/$id.tsx` sets a title only — so the deck, the morgue and a shared clipping
      all present as the same untitled gazette in the tab, in the installed window's title bar, and
      in the preview a colleague sees when the permalink is pasted into a chat. Add one pure
      `pageHead({ title, description })` helper beside `rootHead` returning the title plus
      `description`/`og:title`/`og:description` entries clamped to 160 characters on a word boundary,
      and hang it on the three surfaces: the deck (`AcademiTok — the reading deck`), the morgue
      (`Clippings · AcademiTok`) and the permalink (the paper's title and its abstract excerpt).
      Leave the root's manifest, icon, theme-colour and viewport entries untouched; no image, route,
      component, ranking, RPC contract or PostHog change.
      Accept: the helper returns a title and a long description as exactly one `title`, one
      `description`, one `og:title` and one `og:description` entry, each text clamped to 160
      characters on a word boundary; a description already inside the limit passes through unchanged
      and a missing one is omitted rather than rendered empty; the deck and morgue route options each
      carry their own title and a description, both differing from the root's; the permalink's head
      carries the paper title and its abstract excerpt; no surface falls back to the bare
      `AcademiTok Gazette` title; the helper is unit-tested and the three route heads are asserted
      from the route modules with router and server modules mocked the way `__root.test.tsx` already
      mocks them.
      — `aa4516e`

- [x] **37. A filing count on the permalink.** SPEC §16 P3 lists "multi-reader with collaborative
      signals": task 20 gave every visitor their own `reader_id`, but nothing ever reads the
      `reactions` rows across readers — the `/paper/$id` permalink prints one clipping's metadata
      and citations as if the reader were alone in the morgue, so the one collaborative fact the
      split rows can already answer (how many readers filed this clipping) is thrown away and
      multi-reader buys nothing a reader can see. Add a `savedByReaders(paperId)` read to
      `ReaderStateRepository` counting distinct `reader_id` rows in `reactions` where `paper_id`
      matches, `kind = 'bookmark'` and `active = true` — deliberately not reader-scoped — implement
      it for both the PGlite and Postgres storages, wrap it in an exported `getPaperAudience(id)` in
      `src/features/papers/application.ts`, resolve it beside the paper through a second
      `createServerFn` in the permalink route's existing `loader`, and render it as one more fact in
      `PaperPage`'s `<dl>` (`Filed by` → `3 readers`). Display only: no ranking, `ReaderState`, RPC
      procedure, schema, contract or PostHog change, no new dependency, no new component, and the
      one-clipping-per-viewport snap is untouched.
      Accept: two readers filing the same paper report 2 and the permalink renders `Filed by` with
      `2 readers`; an undone save (`active = false`) is not counted, so a reader who files and
      undoes leaves the count at 0 and the fact is omitted rather than printed as `0 readers`; the
      count is visible to a reader who never filed it, so it is not reader-scoped; an unknown
      permalink id still returns the not-found notice; the count is asserted from a real repository
      written under two `ReaderId` values, and the omitted/rendered fact from
      `renderToStaticMarkup` of the real `PaperPage`.
      — `7ff938c`

- [x] **38. A way out of a shared edition.** SPEC §16 P3 lists shareable "editions" and task 35 made
      `/?edition=<ids>` reopen a pinned page, but that page is a dead end: the pinned branch of
      `getPaperFeedSnapshot` in `src/features/papers/application.ts` serves `nextCursor: null`, the
      deck's `navigate` clamps to the last item and `onVisible` only prefetches when a cursor exists,
      so a reader who follows a colleague's link reads ten clippings and then cannot page, cannot
      re-rank and cannot get back to the edition their own reading earned — the only exit is editing
      the URL by hand, which no control offers. Have the pinned branch report `pinned: true` on
      `FeedSnapshot` (`false` on every ranked path), carry it through `getPaperFeedSnapshot`, the
      next-page append in `src/routes/-index/atoms.tsx` and `loadNextPaperPage`, and let `PaperSlide`
      print a `Your edition` link to `/` in the masthead strip that already prints
      `Evening Edition · No. 042` when the page is pinned — the plain link drops the search param, so
      the loader ranks as usual. No new route, no new component, no ranking, RPC procedure,
      persistence, PostHog payload or `FeedPage`/`saved.list` change, no dependency, and the
      one-clipping-per-viewport snap is untouched.
      Accept: a snapshot built from a request carrying `edition` reports `pinned: true` while the
      ranked and seed paths report `false`; the pinned page's strip renders a `Your edition` link
      whose `href` is `/`, and a ranked page's strip renders no such link; a page appended by
      `loadNextPaperPage` keeps the first page's `pinned` flag; the flag and the strip assertion run
      from the real `getPaperFeedSnapshot` (stubbed catalog, temp PGlite dir) and from
      `renderToStaticMarkup` of the real `PaperSlide`.
      — `120c862`

- [x] **39. Which path filed the beat, counted three ways.** SPEC §17.2 keeps the fixed nine beats
      only until someone can tell whether they cover what the sources actually serve, and
      `unmatched_beat_count` (task 11) was meant to answer that — but it filters on
      `matchedTopics(paper.title, paper.abstract)` alone, so since task 12 taught `detectTopics` to
      fall back to OpenAlex concepts before `Education`, a clipping filed under a real beat by its
      concepts is counted as a fallback: the number now reads "keyword table missed it", its
      docstring still claims those papers are `Education`-filed, and open decision 2 still has no
      way to separate a paper the concept map rescued from a paper the taxonomy genuinely dropped.
      Add one pure exported `beatSourceCounts` helper beside `unmatchedBeatCount` in
      `src/lib/feed-analytics.ts` classifying each page clipping by the path `detectTopics` took
      from the fields `Paper` already carries: `keyword` when `matchedTopics` names a beat,
      `concept` when it names none and the stored primary beat is not `Education`, `education`
      otherwise. Keep `unmatchedBeatCount` and `unmatched_beat_count` as they are (their value is
      `concept + education`, now stated in the docstring) and report `concept_beat_count` and
      `education_beat_count` on the existing `feed.next` feed-health event beside it. Measurement
      only: no ranking, RPC contract, schema, ingestion, desk or dependency change.
      Accept: a page of three clippings — one whose text names Physics, one with no keyword match
      whose stored primary beat is Physics, one with no keyword match whose stored primary beat is
      `Education` — reports keyword 1, concept 1 and education 1, and the three counts sum to the
      page size; a page whose clippings all name their beat in text reports concept 0 and
      education 0; an empty page reports 0 for both, never `NaN`; a clipping with no keyword match
      and no stored topic at all counts as education, never keyword, so the three counts still sum
      to the page size; the helper is unit-tested, the payload is asserted from a real
      `trackFeedPageEvent` call with the PostHog client mocked, and the ranked page for a fixed seed
      is identical before and after.
      — `a28507d`

- [x] **40. Who else keeps your clippings, counted on the morgue.** SPEC §16 P3 lists
      "multi-reader with collaborative signals" and task 37 gave the permalink the one such fact it
      has ("Filed by N readers"), but `/saved` — the only page that shows a reader their whole
      morgue file — still reads as if they were alone: `getSavedPapers` hands back the reader's own
      saved set and `PaperSlide`'s compact variant prints site, citations, read time and access and
      nothing collaborative, while the split `reader_id` rows can already answer how many _other_
      readers filed each of those clippings. Add a batched `filedByOthers(paperIds, readerId)` read
      to `ReaderStateRepository` (distinct `reader_id` rows in `reactions` where `paper_id` is in
      the given ids, `kind = 'bookmark'`, `active = true` and `reader_id ≠ readerId`), implement it
      for both the PGlite and Postgres storages, and wrap it in an exported `getSavedAudience()` in
      `src/features/papers/application.ts` that takes the reader's saved ids from `savedPaperIds`
      and returns a `Record<paperId, number>`. Resolve it in `/saved`'s existing `loader` through a
      second `createServerFn` inside the same `withRequestReader` wrapper, hand the record down as
      loader data beside the dehydrated atoms the way the permalink hands down `savedByReaders`, add
      an optional count to `PaperSlide`'s compact variant, which prints `Also kept by 2 readers`
      after its existing facts and omits the clause when the count is 0. Display only: no new
      component, no ranking, `FeedPage`/`saved.list` shape, RPC contract, schema, PostHog or
      dependency change, and the one-clipping-per-viewport snap is untouched.
      Accept: a paper filed by two other readers and by the current reader reports 2, so the count
      never includes the reader's own filing; a paper only the current reader filed reports 0 and
      the row prints no clause rather than `0 readers`; an undone save by another reader
      (`active = false`) is not counted; a saved set nobody else filed yields an empty record and
      every row omits the clause; the counts are asserted from a real repository written under
      three `ReaderId` values, and the rendered and omitted clause from `renderToStaticMarkup` of
      the real compact `PaperSlide`.
      — `a912220`

- [x] **41. Which path filed the beats, on the desk.** SPEC §17.2 keeps the fixed nine beats only
      until someone can tell whether they cover what the sources serve, and task 39 now classifies
      every page clipping as `keyword`, `concept` or `education` in `beatSourceCounts` and sends the
      split to PostHog — but the desk's Topic mix block (tasks 17, 31) renders entropy, beats on the
      page, the 50-impression window and the duplicate rate and never the split, so a reader can see
      how evenly a page spreads across beats and not how much of it the keyword table actually
      caught versus the concept map or the `Education` fallback: open decision 2's question stays
      unreadable on the one surface built for revisiting decisions. Render the loaded page's three
      counts in that block with the existing `StatCard`/`Grid` primitives, reusing `beatSourceCounts`
      over the same `pagePapers` the block already reads. Display only: no new helper, ranking, RPC
      procedure, persistence or PostHog payload change, and the one-clipping-per-viewport snap is
      untouched.
      Accept: a loaded page of three clippings — one whose text names Physics, one with no keyword
      match whose stored beat is Physics, one whose stored beat is `Education` — renders 1, 1 and 1;
      a page whose clippings all name their beat in text renders keyword 10 with the concept and
      education cards reading `0`, never an em dash; an unloaded snapshot renders an em dash on all
      three, never `NaN` or `0`; the three counts sum to the block's `drift.total` on every page;
      the counts are asserted through `beatSourceCounts` over the papers of a real
      `getPaperFeedSnapshot` (stubbed catalog, temp PGlite dir); the ranked page for a fixed seed is
      identical before and after.
      — `7a5f960`

- [x] **42. Citation-age skew over the §8.4 impression window on the desk.** SPEC §17.3 keeps
      citation count as a quality signal only on the condition that we "measure whether the feed
      feels archival", and tasks 31–32 moved the desk's archival numbers onto the §8.4 window after
      showing the page-scoped ones answer the wrong question — but the two `Citations, older half`
      and `Citations, newer half` cards still come from `citationAgeSkew(pagePapers)` in
      `src/routes/-index/app.tsx`, so whether the clippings this reader has been served sit on
      their old papers is answered one page at a time, and the half of decision 3 that the
      `log10`/3 damping exists to offset stays unreadable beside the window's median year.
      `getPaperFeedSnapshot` already builds `windowPapers` (the last 50 `view` reactions joined to
      the loaded catalog) for `windowMedianYear` and `windowTopicEntropy`, and `citationAgeSkew` in
      `src/lib/feed-analytics.ts` already splits whatever it is handed on that set's median year.
      Reuse it to report `windowOlderCitations`/`windowNewerCitations` on `FeedStats`, and render
      them in the desk's Archival drift block beside the page pair with the existing
      `StatCard`/`Grid` primitives, their helpers naming the 50-impression window. An impression
      whose paper is not in the loaded catalog is dropped rather than counted as zero citations.
      Display only: no new helper, no ranking, RPC procedure, persistence or PostHog payload
      change, and the one-clipping-per-viewport snap is untouched.
      Accept: a window of three clippings dated 2010/2016/2024 with 400/50/10 citations reports 400
      for the older half and 30 for the newer, and a clipping dated exactly the window's median year
      counts as newer; an impression older than the window's fifty does not move either figure; a
      window of one clipping reports null older and its own citations as newer; a reader with no
      impressions, or whose impression papers are absent from the loaded catalog, reports null for
      both and the desk renders an em dash, never `NaN`; the figures reach `getPaperFeedSnapshot`
      from real `ReaderState` view reactions; the ranked page for a fixed seed is identical before
      and after.
      — `e3d2f75`

- [x] **43. Page reading load on `feed.next`.** SPEC §16 P3 lists reading-time analytics: the
      per-clip ratio lands on the `dwell` event (task 7) and the desk aggregates dwell and
      completion into medians (tasks 25, 26), but `trackFeedPageEvent` in
      `src/lib/feed-analytics.ts` sends `item_count`, `duplicate_count`, `median_year`,
      `unmatched_beat_count`, `topic_entropy`, both citation medians, `origin` and the three
      beat-source counts, and never how much reading the page asks for — a page of ten forty-minute
      survey reviews and a page of ten three-minute letters both read `item_count: 10`, so the
      §8.4 `Median dwell ≥ 8s` floor is compared across pages of incomparable length and the
      reading-time half of the decision has no denominator. Add one pure exported
      `pageReadMinutes` helper beside `medianDwell` in `src/lib/feed-analytics.ts` summing the
      clippings' `readMinutes`, and report it as `page_read_minutes` on the existing `feed.next`
      feed-health event beside `topic_entropy`. Measurement only: no ranking, RPC contract, schema,
      desk, widget or dependency change.
      Accept: clippings of 2, 4 and 6 minutes report 12; a clipping with a zero or missing estimate
      contributes nothing rather than `NaN`; a page whose clippings all lack an estimate reports
      null, never `0`, and an empty page reports null; the field is sent on every page, including
      an empty one; the helper is unit-tested, the payload is asserted from a real
      `trackFeedPageEvent` call with the PostHog client mocked, and PostHog staying unconfigured
      changes nothing; the ranked page for a fixed seed is identical before and after.
      — `a4ed11e`

- [x] **44. Reading load the dwell is measured against, on the desk.** SPEC §16 P3 lists
      reading-time analytics and SPEC §8.4 sets median dwell at ≥ 8s; task 43 added
      `page_read_minutes` to PostHog precisely because "the §8.4 `Median dwell ≥ 8s` floor is
      compared across pages of incomparable length and the reading-time half of the decision has
      no denominator" — but that denominator now lives only in PostHog, while the desk's Reading
      pace block renders median dwell (task 25), median completion (task 26), hide rate and
      open-source rate (task 28) and saves per 100 impressions (task 29) and never how long the
      clippings behind those dwells ask to be read, so 8 s still reads as a floor on a page of
      letters and a page of reviews alike. Add a pure `medianReadMinutes` helper beside
      `medianDwell` in `src/lib/feed-analytics.ts` over the clippings' `readMinutes`, dropping
      clippings whose estimate is missing or zero, report it as `windowMedianReadMinutes` on
      `FeedStats` from the same `windowPapers` (the last 50 `view` reactions joined to the loaded
      catalog) that `windowMedianYear` and `windowTopicEntropy` already use, and render it in the
      desk's Reading pace block beside median dwell with the existing `StatCard`/`Grid`
      primitives in minutes, its helper naming the 50-impression window. An impression whose
      paper is not in the loaded catalog is dropped rather than counted as zero minutes. Display
      only: no ranking, RPC procedure, persistence or PostHog payload change, and the
      one-clipping-per-viewport snap is untouched.
      Accept: clippings of 2, 4 and 6 minutes report 4 and the desk renders `4.0 min`; an
      even-sized window averages the middle pair; a clipping with a zero or missing estimate is
      dropped from the median, never counted as 0; an impression older than the window's fifty
      does not move the figure; a reader with no impressions, or whose impression papers carry no
      estimate, reports null and the desk renders an em dash, never `NaN` or `0.0 min`; the
      helper is unit-tested and the figure reaches `getPaperFeedSnapshot` from real
      `ReaderState` view reactions; the ranked page for a fixed seed is identical before and
      after.
      — `3b2e8c7`

- [x] **45. A home-screen deck iOS will actually install as one.** SPEC §16 P3 lists a native
      shell; tasks 19, 21 and 22 gave it the gazette manifest, the safe-area insets and the mark,
      but every one of those rides on the web manifest, and Safari does not read
      `display: "standalone"` from it — a reader who adds the deck to an iPhone home screen gets
      the page inside Safari's chrome with a screenshot for an icon and a Safari-generated name,
      and the `viewport-fit=cover` viewport meta plus the `env(safe-area-inset-*)` padding task 21
      added never come into play, because the page is never painted under the status bar they
      pad against. Only the `apple-mobile-web-app-*` metas opt an iOS home-screen app into
      standalone mode. Add three entries to `rootHead()` in `src/routes/__root.tsx`:
      `apple-mobile-web-app-capable` = `yes`, `apple-mobile-web-app-status-bar-style` =
      `black-translucent` (the value that lets the paper reach beneath the status bar the deck's
      top inset already clears), and `apple-mobile-web-app-title` = the manifest's `short_name`.
      Leave the manifest, the icon link, `theme-color`, the viewport meta and every
      safe-area padding untouched; no dependency, route, component, ranking, RPC contract or
      PostHog change.
      Accept: `rootHead()` carries exactly one meta entry for each of the three names with those
      values; `apple-mobile-web-app-title` equals `short_name` read from the real
      `public/manifest.json`; the `theme-color`, `viewport-fit=cover` viewport meta, `/mark.svg`
      icon link and `/manifest.json` link are unchanged and `display: "standalone"` still parses
      from the manifest; a test asserts all three metas from the real `rootHead()` and the title
      against the manifest file; no `apple-touch-icon` is invented, since the mark is SVG and iOS
      cannot use it (shortcut: iOS falls back to a screenshot for the home-screen icon, add a PNG
      when the mark is redrawn).
      — `236e986`

- [x] **46. Who else keeps the clipping, on the clipping.** SPEC §16 P3 lists "multi-reader with
      collaborative signals": task 37 gave the permalink `Filed by N readers` and task 40 gave the
      morgue's rows `Also kept by N readers`, but the deck — the surface every reader actually
      reads — still sets one clipping as if they were the only person in the morgue, and
      `PaperSlide`'s deck variant prints site, citations, read time and access and never the one
      collaborative fact the split `reader_id` rows already answer, so multi-reader buys the reader
      nothing where they spend their time. Reuse the batched `filedByOthers(paperIds, readerId)`
      read task 40 added (it already excludes the reader), call it once in
      `getPaperFeedSnapshot` over the page's paper ids by yielding the existing `ReaderId` service
      the way `getSavedAudience` does, report the result on `FeedSnapshot` as
      `alsoKeptBy: Record<string, number>` (an empty record, never null; leave `FeedPage` and
      `saved.list` alone), merge the two records in `appendPaperPage` so an appended page keeps the
      first page's counts, and let `PaperSlide`'s deck variant print
      `Also kept by 2 readers` under the `venue · year · site · citations · read time` line,
      omitting the clause when the count is 0 or absent. Display only: no ranking, RPC procedure,
      persistence, PostHog payload or dependency change, no new component, and the
      one-clipping-per-viewport snap is untouched.
      Accept: a page whose clipping is filed by two other readers reports 2 and the deck renders
      `Also kept by 2 readers`; a clipping nobody filed, or that only the reading reader filed,
      renders no clause rather than `0 readers`; an undone save by another reader
      (`active = false`) is not counted; a page appended by `appendPaperPage` keeps the first
      page's counts and adds the appended page's; the counts are asserted from the real
      `getPaperFeedSnapshot` over a real repository written under two `ReaderId` values (temp
      PGlite dir, stubbed catalog) and the rendered and omitted clause from
      `renderToStaticMarkup` of the real deck-variant `PaperSlide`; the ranked page for a fixed
      seed is identical before and after.
      — `2b99a5f`

- [x] **47. Reading time per beat on the desk.** SPEC §17.2 keeps the fixed nine beats only until
      someone can tell whether they cover what the sources serve, and open decision 2 says to
      revisit the taxonomy on evidence — but every behavioural figure the desk shows is averaged
      across all beats at once: `windowTopicEntropy` (task 31) counts clippings per beat, the beat
      source split (task 41) counts the ingestion path per clipping, and median dwell (task 25),
      reading load (task 44) and completion (task 26) are all read over the window as one corpus,
      so a window evenly mixed by count but where one beat is read to the end and another is
      abandoned in three seconds scores exactly like a window of equal attention, and the beats
      have no evidence for or against their grain. Add one pure exported `dwellEntropy` helper
      beside `topicEntropy` in `src/lib/feed-analytics.ts` over `{ topics, dwellMs }` pairs — the
      Shannon entropy in nats of each primary beat's share of the recorded dwell, weighting beats
      by reading time instead of clipping count, dropping pairs whose dwell is missing or not
      positive and returning 0 for an empty set or a single beat, never `NaN`. Report it as
      `windowDwellEntropy` on `FeedStats` from the `dwell` reactions in the §8.4 window joined to
      the loaded catalog the way `medianCompletion` joins them — a dwell reaction whose paper is
      not loaded is dropped rather than counted as a beat — and render it in the desk's Topic mix
      block with the existing `StatCard`/`Grid` primitives beside the count-weighted window
      figure, its helper naming the 50-impression window. Display only: no ranking, RPC
      procedure, persistence or PostHog payload change, and the one-clipping-per-viewport snap is
      untouched.
      Accept: three dwell reactions of 1 s each on three distinct beats report ln 3 ≈ 1.10, and
      the same three beats dwelled 10 s, 1 s and 1 s report ≈ 0.57 so the desk separates an evenly
      mixed window from an evenly served one; every dwell on one beat reports 0, never an em dash;
      a dwell reaction with a missing or zero `dwellMs`, or whose paper is absent from the loaded
      catalog, is dropped rather than counted as a beat; a reader with no dwell reactions reports
      null and the desk renders an em dash, never `NaN`; the helper is unit-tested and the figure
      reaches `getPaperFeedSnapshot` from real `ReaderState` dwell reactions; the ranked page for a
      fixed seed is identical before and after.
      — `1ae6b04`

- [x] **48. A way from the morgue row to its clipping.** SPEC §4 and §16 P2 pair `/saved` with
      `/paper/$id` ("permalink + cite"), and tasks 36, 37 and 40 have since made the permalink the
      only surface that prints the whole abstract, the copyable citation and `Filed by N readers`
      — but the morgue row cannot reach it: `PaperSlide`'s compact variant prints the headline as
      a bare `<h2>`, its facts line offers only `Source` (external) and `Remove`, and the deck
      variant's rail `Link` button is the only route to `/paper/$id` anywhere in `src/`. A saved
      clipping truncated to two lines of abstract is therefore a dead end unless the reader
      re-finds that paper in the deck. Make the compact headline an anchor to
      `/paper/<encoded id>`, mirroring the deck rail button's `encodeURIComponent`, keeping the
      existing compact headline classes and the focus ring and changing no colour beyond ink;
      `Source`, `Remove`, the facts line and the deck variant stay as they are. No new component,
      no design-language, ranking, RPC contract, schema, persistence, PostHog or dependency
      change, and the one-clipping-per-viewport snap is untouched.
      Accept: a morgue row renders exactly one link to `/paper/<encoded id>` whose text is the
      headline; a DOI id (`10.1000/a b`) is percent-encoded, so the href carries neither a raw
      space nor a raw slash; the link sits inside the row's `article` and the row still
      renders `Source` and `Remove` beside it; the deck variant's rail `Link` is unchanged; the
      href and its text are asserted from `renderToStaticMarkup` of the real compact `PaperSlide`,
      and the row from the real `SavedPage`.
      — `06a2561`

- [x] **49. A home-screen icon iOS will actually draw.** SPEC §16 P3 lists a native shell and
      tasks 19, 21, 22 and 45 gave it the gazette manifest, the safe-area insets, `/mark.svg` as
      the favicon and manifest icon, and the three `apple-mobile-web-app-*` metas that opt an
      iPhone home-screen app into standalone mode — so iOS now installs the deck as an app, and
      `rootHead()` says in a committed `shortcut:` comment what it then does for the icon: "the
      mark is SVG and iOS cannot use it, so iOS falls back to a screenshot for the home-screen
      icon". A reader who adds the deck to their home screen therefore gets a squircle of whatever
      clipping happened to be on screen — headline, stamp and rail — while the manifest, the
      favicon and the tab all carry the drawn mark, and the one thing this section of the spec
      asks for is the one asset missing. Rasterise the existing mark once into
      `public/apple-touch-icon.png` at 180×180 with its own geometry and colours (ink ground
      `oklch(0.18 0.012 60)`, paper serif `A`, one vermilion hairline `oklch(0.52 0.19 28)`),
      full-bleed with no transparent pixels since iOS rounds the corners itself, link it from
      `rootHead()` as `rel="apple-touch-icon"` with `href="/apple-touch-icon.png"` and
      `sizes="180x180"`, and delete the shortcut comment the asset retires. The PNG is committed
      as a static asset: no build step, no runtime rasteriser, no dependency. Leave `/mark.svg` as
      the `rel="icon"` favicon and the manifest's single `image/svg+xml` icon, and leave `theme-color`,
      the `viewport-fit=cover` viewport meta, the `/manifest.json` link and all three
      `apple-mobile-web-app-*` metas exactly as they are; no route, component, design-language,
      ranking, RPC contract, schema, persistence or PostHog change.
      Accept: `public/apple-touch-icon.png` exists, starts with the PNG signature, and its `IHDR`
      chunk reports 180×180 and 8-bit RGB or RGBA; it carries no fully transparent pixel, so the
      ink ground reaches every edge; `rootHead()` carries exactly one `rel="apple-touch-icon"` link
      with `href` `/apple-touch-icon.png` and `sizes` `180x180`; the `/mark.svg` icon link, the
      `/manifest.json` link, the manifest's single SVG icon, `theme-color`, the
      `viewport-fit=cover` viewport meta and the three apple metas are unchanged; the shortcut
      comment in `src/routes/__root.tsx` is gone and nothing in `src/` still claims iOS falls back
      to a screenshot; the link is asserted from the real `rootHead()` and the signature, dimensions
      and opaque ground from `readFileSync` of the real file, beside the shell-metadata assertions
      `__root.test.tsx` already makes; `bun run validate` is green.
      — `df14bd3`

- [x] **50. The beat the grain is actually too coarse for.** SPEC §17.2 keeps the fixed nine
      beats only until someone can tell whether they cover what the sources serve, and task 47
      gave the Topic mix block `windowDwellEntropy` — one number that says _whether_ the reader's
      attention is spread across beats and never _which_ beat takes it, so a window where one beat
      absorbs most of the reading and a window read evenly across nine produce the same figure for
      a reader deciding whether to split a beat: open decision 2's actual candidate stays invisible.
      Add one pure exported `topDwellBeat` helper beside `dwellEntropy` in
      `src/lib/feed-analytics.ts` over the same `{ topics, dwellMs }` pairs, returning the primary
      beat holding the largest share of the recorded dwell as `{ topic, share }` with `share` in
      0–1, dropping pairs whose dwell is missing or not positive exactly as `dwellEntropy` does,
      breaking ties by first appearance in the window so a fixed window cannot flip, and returning
      `null` when no pair records a positive dwell. Report it as `windowTopDwellBeat` on
      `FeedStats` (`Schema.NullOr(Schema.Struct({ topic: Topic, share: Schema.Number }))`) from the
      `windowDwells` set `getPaperFeedSnapshot` already builds for `windowDwellEntropy`, and render
      it in the desk's Topic mix block with the existing `StatCard`/`Grid` primitives beside the
      dwell entropy card, its helper naming the 50-impression window and the share against it.
      Display only: no ranking, RPC procedure, persistence or PostHog payload change, and the
      one-clipping-per-viewport snap is untouched.
      Accept: dwell reactions of 10 s on Physics and 1 s each on Biology report
      `{ topic: "Physics", share: 0.83 }` and the desk renders `Physics` beside `83% of recorded
      dwell`; three reactions of 1 s each on three distinct beats report a share near `0.33` for
      the first beat in the window, never `NaN`; a dwell reaction with a missing or zero `dwellMs`,
      or whose paper is absent from the loaded catalog, is dropped rather than counted as a beat; a
      reader with no dwell reactions reports null and the desk renders an em dash, never `NaN` or
      `0%`; the helper is unit-tested and the figure reaches `getPaperFeedSnapshot` from real
      `ReaderState` dwell reactions; the ranked page for a fixed seed is identical before and after.
      — `81e5ab6`

- [x] **51. The term decision 3 worries about, named in `Why this`.** SPEC §17.3 keeps citation
      count as a quality signal only on the condition that we "measure whether the feed feels
      archival", and §8.3 requires every item's `rationale` to be "derived from the actual scoring
      terms that fired" — but `rankPapers` in `src/features/papers/recommendation.ts` adds
      `citationBoost(paper.citations)` to the score and leaves it out of the `rationaleForPaper`
      term list, so the archival signal worth up to 7.2 — the largest single non-personalised term,
      several times any affinity term — can decide a clipping's place in the deck and never appear
      under `Why this`: `recommendation.test.ts` even asserts that a fresh reader sees a
      500-citation paper explained as `"Climate"` alone, and the desk's Archival drift block
      (tasks 32, 42) can report the years and the citations of what was served but never that
      citations had a hand in choosing it, so decision 3's "keep, measure, revisit" has no reading
      on the surface the ranker explains itself on. Add the same `citationBoost(paper.citations)`
      value to that term list, explained as `Cited <n> times` from the count the clipping's facts
      line already prints, so a clipping whose citation boost is one of the two strongest positive
      terms names it in its `Why this` stamp instead of being explained by affinity alone.
      Explainability only: `score`, the ranked order, diversity, exploration, cursor, contracts,
      desk, ingestion, persistence and PostHog payload stay as they are, and the
      one-clipping-per-viewport snap is untouched. Existing expectations that change because the
      line now fires are updated, not deleted.
      Accept: a cold-start paper carrying 500 citations reports `Cited 500 times` as its first
      rationale line instead of its bare beat, and the deck renders it under `Why this`; a paper
      with zero citations never gains the line, so a cold-start page of uncited papers still
      explains each by its beat; a paper whose citation boost is weaker than two already-firing
      terms keeps the same two `rationale` lines as before; every candidate's `score` and the
      served page for a fixed seed are identical before and after, asserted from a real
      `buildFeedItems` call over the same fixtures; the label carries the same count the facts
      line prints; `bun run validate` is green.
      — `869bc83`

- [x] **52. The beat the keyword table cannot name, on the desk.** SPEC §17.2 keeps the fixed nine
      beats only until someone can tell whether they cover what the sources serve, and open
      decision 2 says to revisit the taxonomy on evidence — task 41 put the page's keyword /
      concept / education split on the desk, but that split is a page total: it says how many
      clippings the keyword table missed and never which beat those clippings are filed under, so a
      page where one beat is reached only through the concept map and a page where one clipping in
      every beat fell back to `Education` render the same three numbers, and the beat a split would
      actually help — the one whose keyword table is too thin to name anything — stays invisible.
      Add one pure exported `conceptOnlyBeats` helper beside `beatSourceCounts` in
      `src/lib/feed-analytics.ts` over the same `Pick<Paper, "title" | "abstract" | "topics">`
      shape, returning the primary beats whose clippings on the page all arrived without a keyword
      match (the `concept` and `education` paths of `beatSourceCounts`), in first-appearance order
      and without duplicates, and `[]` for a page with no clippings. Render it in the desk's Topic
      mix block with the existing `StatCard`/`Grid` primitives beside the `Filed by concept` and
      `Education fallback` cards, joining the beats with `,` and reading an em dash when the list
      is empty. Display only: no new `FeedStats` field, ranking, RPC procedure, persistence or
      PostHog payload change, and the one-clipping-per-viewport snap is untouched.
      Accept: a loaded page of three clippings — one whose text names Physics, one stored under
      Physics with no keyword match, one stored under `Education` with no keyword match — reports
      `["Education"]` and the desk renders `Education`, never `Physics`; a page whose clippings all
      name their beat in text reports `[]` and the desk renders an em dash, never a blank or `NaN`;
      two concept-filed Biology clippings report `Biology` once, not twice, and a page filing
      Biology then Climate without keyword matches reports them in that page order; an unloaded
      snapshot renders an em dash; the beats are asserted through `conceptOnlyBeats` over the
      papers of a real `getPaperFeedSnapshot` (stubbed catalog, temp PGlite dir); the ranked page
      for a fixed seed is identical before and after.
      — `5c63c2a`

- [x] **53. The beat the reader gives up on.** SPEC §16 P3 lists reading-time analytics and §8.4
      sets median dwell at ≥ 8 s, and tasks 44, 47 and 50 gave the desk's Reading pace block the
      window's reading load, its dwell entropy and the beat that takes the dwell — but every one
      of those measures _time spent_, never _whether the clipping was finished_: `medianCompletion`
      (task 26) is the one completion figure on the desk and it averages the whole 50-impression
      window as a single corpus, so a window where one beat is read to the end and another is
      abandoned at 5% scores exactly like a window abandoned at 5% everywhere, and the dwell
      entropy of task 47 separates beats by seconds but cannot separate a beat read slowly from a
      beat given up on. Add one pure exported `lowestCompletionBeat` helper beside `topDwellBeat`
      in `src/lib/feed-analytics.ts` over `{ topics, dwellMs, readMinutes }` pairs, grouping by
      primary beat, scoring each reaction through the existing `readingCompletion` and each beat's
      median through the existing `medianCompletion`, dropping reactions whose dwell is missing or
      not positive exactly as `dwellEntropy` drops them and those whose `readMinutes` is missing or
      not positive exactly as `readingCompletion` declines them, and returning the beat with the
      lowest median as `{ topic, completion }` with `completion` in 0–1, ties broken by first
      appearance in the window so a fixed window cannot flip, and `null` when no beat has a
      completion. Report it as `windowLowestCompletionBeat` on `FeedStats`
      (`Schema.NullOr(Schema.Struct({ topic: Topic, completion: Schema.Number }))`) from a
      `windowCompletions` set `getPaperFeedSnapshot` builds beside `windowDwells` — the same
      window joined to the loaded catalog, carrying each paper's `readMinutes` — and render it in
      the desk's Reading pace block beside the `Median completion` card with the existing
      `StatCard`/`Grid` primitives, the beat as the value and its completion as the helper. An
      impression whose paper is not in the loaded catalog is dropped rather than counted as an
      unfinished clipping. Display only: no ranking, RPC procedure, persistence or PostHog payload
      change, and the one-clipping-per-viewport snap is untouched.
      Accept: dwell reactions of 20 s on a 5-minute Physics clipping and 100 s on a 5-minute
      Biology clipping report `{ topic: "Physics", completion: 0.07 }` and the desk renders
      `Physics` beside `7% completed`; two Physics dwells of 3 s and 60 s on 1-minute clippings and
      one Biology dwell of 6 s on a 1-minute clipping report `Biology` at `0.10`, never `Physics`
      at its single worst `0.05`, so the beat's median is what is named; a reaction with a missing
      or zero `dwellMs`, a paper carrying no `readMinutes`, or a paper absent from the loaded
      catalog is dropped rather than counted as an unfinished clipping; a reader with no dwell
      reactions reports null and the desk renders an em dash, never `NaN` or `0%`; the helper is
      unit-tested and the figure reaches `getPaperFeedSnapshot` from real `ReaderState` dwell
      reactions; the ranked page for a fixed seed is identical before and after.
      — `bdfec8b`

- [x] **54. A BibTeX entry for the clipping in front of you.** SPEC §16 P2 pairs the permalink with a
      "copyable citation" and §14 keeps BibTeX generation in the server layer, and task 23 gave
      `/saved` a `GET /api/saved.bib` attachment — but the reader who wants to cite the one clipping
      they are reading has no such export: `/paper/$id` copies `formatCitation`'s plain text and
      nothing else, so citing a single paper means saving it first and taking the whole morgue file,
      and the generator that already renders one `@article` per paper is never asked for one paper.
      Add one exported `getPaperBibtex(id)` in `src/features/papers/application.ts` returning
      `formatBibtex([paper])` for the paper `getPaperById` resolves and an empty string when the id
      is unknown; add a `GET /api/paper.bib?id=<id>` HTTP route beside `/api/saved.bib` in
      `src/routes/api/$.ts` answering `application/x-bibtex; charset=utf-8` with an attachment named
      `academitok-clipping.bib`, and 404 with an empty body for a missing or unknown id; and render
      it in `PaperPage`'s sidebar as a `LinkButton` (`Export BibTeX`, `target="_self"`, `download`
      the same name) under the existing `Cite this` `CopyBlock`, taking the href as a new
      `bibtexHref` prop the permalink route builds as
      `/api/paper.bib?id=${encodeURIComponent(paper.id)}`. Additive only: no new component,
      dependency, ranking, RPC procedure, schema, persistence, desk, PostHog or design-language
      change, `formatBibtex`, `formatCitation` and `/api/saved.bib` stay as they are, and the
      one-clipping-per-viewport snap is untouched.
      Accept: `GET /api/paper.bib?id=<id>` for a seeded clipping answers 200 with exactly
      `formatBibtex([paper])` as its body, `application/x-bibtex; charset=utf-8` as its content type
      and `attachment; filename="academitok-clipping.bib"` as its disposition; a missing or unknown
      id answers 404 with an empty body, never a 500 and never a page of HTML; the entry for a
      clipping the reader never saved equals the entry for one they did, so the export is not
      reader-scoped; the permalink renders exactly one `Export BibTeX` link whose href is
      `/api/paper.bib?id=<percent-encoded id>`, so a DOI id `10.1000/a b` carries neither a raw
      space nor a raw slash, beside the existing `Copy citation` control; the route is asserted from
      a real handler call over a temp PGlite dir with the catalog stubbed the way `$.test.ts`
      already does it, and the href from `renderToStaticMarkup` of the real `PaperPage`; the ranked
      page for a fixed seed is identical before and after; `bun run validate` is green.
      — `01cfeec`

- [x] **55. Who else opened the source, on the permalink.** SPEC §16 P3 lists "multi-reader with
      collaborative signals" and §8.4 judges the deck on an open-source rate of ≥ 12%, but the rail
      records an `open-site` reaction that no surface counts: task 37 gave the permalink the one
      cross-reader fact the split rows could answer (`Filed by`, from `savedByReaders`) and tasks 40
      and 46 spread it to the morgue and the deck rail, while every `open-site` row a reader's click
      writes sits in `reactions` unread across readers — so a permalink shows a clipping that a dozen
      colleagues opened the source of exactly like one nobody ever left the deck for, and the
      signal the feed is judged on is invisible on the one page built to be handed around. Add an
      `openedByReaders(paperId)` read to `ReaderStateRepository` counting distinct `reader_id` rows
      in `reactions` where `paper_id` matches, `kind = 'open-site'` and `active = true` —
      deliberately not reader-scoped — implement it for both the PGlite and Postgres storages by
      reading the same `{ readerId, active }` rows through the existing `activeFilers` count that
      `savedByReaders` already uses, so a reader who opens the source twice counts once, wrap it in
      an exported `getPaperOpenedBy(id)` in `src/features/papers/application.ts`, resolve it beside
      the paper and its filing count through a third `createServerFn` in the permalink route's
      existing `loader`, and render it as one more fact in `PaperPage`'s `<dl>` below `Filed by`
      (`Opened by` → `3 readers`), omitted rather than printed as `0 readers` when nobody has.
      Display only: no ranking, `ReaderState`, RPC procedure, schema, contract or PostHog change, no
      new dependency, no new component, `savedByReaders`/`filedByOthers` stay as they are, and the
      one-clipping-per-viewport snap is untouched.
      Accept: two readers opening the same clipping report 2 and the permalink renders `Opened by`
      with `2 readers`; one reader opening it twice reports 1, so the count is by reader and not by
      click; the count is visible to a reader who never opened it, so it is not reader-scoped; a
      clipping nobody opened reports 0 and the fact is omitted rather than printed as `0 readers`;
      an unknown permalink id still returns the not-found notice; the count is asserted from a real
      repository written under two `ReaderId` values, and the rendered and omitted fact from
      `renderToStaticMarkup` of the real `PaperPage`; `bun run validate` is green.
      — `1483754`

- [x] **56. The share of the page nobody asked for, on the desk.** SPEC §8.1.3 reserves 15% of every
      page (1–2 slots) for exploration and says those impressions are logged "so the metric can be
      read separately", §8.2 makes a skipped onboarding "everything is exploration for the first 20
      impressions", and `AGENTS.md` states the ~15% reserve as a non-negotiable — but nothing reads
      it: `getPaperFeedSnapshot` reports the loaded page's count as `exploration` (`page.items
      .filter((item) => item.exploration).length`), `trackFeedPageEvent` forwards it to PostHog as
      `exploration_count`, and the desk's Topic mix block renders entropy, beats on the page, the
      50-impression window, dwell entropy, the top dwell beat, the duplicate rate and the beat-source
      split and never the one figure that says whether the reserve is actually being kept — so a
      page that is 0% unasked clippings and a page that is half unasked clippings are the same
      drawer, and the cold-start promise is asserted only in `recommendation.test.ts`. Add one pure
      exported `explorationShare(explored, total)` beside `duplicateRate` in
      `src/lib/feed-analytics.ts` returning `explored / total`, and `null` when `total` is 0 so an
      empty page never prints `NaN`. Render it in the desk's Topic mix block with the existing
      `StatCard`/`Grid` primitives beside the entropy card, as a percentage of the loaded page with
      its helper naming the 15% reserve, reading an em dash when the snapshot is unloaded or its
      share is null. Display only: no `FeedStats` field, ranking, RPC procedure, schema, persistence
      or PostHog payload change, no new component or dependency, and the one-clipping-per-viewport
      snap is untouched.
      Accept: a loaded page of 10 clippings with 2 exploration items renders `20%`, and a page of 5
      with 1 renders `20%`, so the share is of the page the reader got and not a fixed ten; the
      whole-exploration page a skipped reader receives under 20 views renders `100%`; an exploration
      count of 0 renders `0%` while an unloaded snapshot and a snapshot with no items render an em
      dash, never `NaN`; `explorationShare` of `(0, 0)` is null and of `(3, 10)` is `0.3`; the share
      is asserted from a real `getPaperFeedSnapshot` (stubbed catalog, temp PGlite dir), whose
      cold-start page for a skipped reader reports an `exploration` count equal to its item count;
      the helper is unit-tested and the ranked page for a fixed seed is identical before and after.

      — `4937126`

- [x] **57. Who else liked the clipping, on the permalink.** SPEC §16 P3 lists "multi-reader with
      collaborative signals", and tasks 37 and 55 gave the permalink the two cross-reader facts the
      split `reader_id` rows can answer — `Filed by` from `savedByReaders` (`kind = 'bookmark'`) and
      `Opened by` from `openedByReaders` (`kind = 'open-site'`) — but the rail's heart, the one
      reaction a reader is most likely to press, is never counted across readers: the three reads in
      `ReaderStateRepository` cover bookmark and open-site only, so a permalink shows a clipping a
      dozen colleagues liked exactly like one nobody ever did, and the only collaborative signal the
      deck's own rail produces stays invisible on the page built to be handed around. Add a
      `likedByReaders(paperId)` read to `ReaderStateRepository` counting distinct `reader_id` rows
      in `reactions` where `paper_id` matches, `kind = 'like'` and `active = true` — deliberately
      not reader-scoped — implement it for both the PGlite and Postgres storages by reading the
      same `{ readerId, active }` rows through the existing `activeFilers` count that
      `savedByReaders` already uses, so a reader who likes twice counts once and an undone like
      drops out, wrap it in an exported `getPaperLikedBy(id)` in
      `src/features/papers/application.ts`, resolve it beside the paper and its two counts through
      a fourth `createServerFn` in the permalink route's existing `loader`, and render it as one
      more fact in `PaperPage`'s `<dl>` below `Opened by` (`Liked by` → `3 readers`), omitted
      rather than printed as `0 readers` when nobody has. Display only: no ranking, `ReaderState`,
      RPC procedure, schema, contract or PostHog change, no new dependency, no new component,
      `savedByReaders`/`filedByOthers`/`openedByReaders` stay as they are, and the
      one-clipping-per-viewport snap is untouched.
      Accept: two readers liking the same clipping report 2 and the permalink renders `Liked by`
      with `2 readers`; one reader liking it twice reports 1, so the count is by reader and not by
      press, and an undone like (`active = false`) leaves it at 0, so the fact is omitted rather
      than printed as `0 readers`; the count is visible to a reader who never liked it, so it is
      not reader-scoped; an unknown permalink id still returns the not-found notice; the count is
      asserted from a real repository written under two `ReaderId` values, and the rendered and
      omitted fact from `renderToStaticMarkup` of the real `PaperPage`; the ranked page for a fixed
      seed is identical before and after; `bun run validate` is green.
      — `ad5007b`

- [x] **58. How many beats one clipping needs, on `feed.next` and the desk.** SPEC §17.2 keeps
      the fixed nine beats only until someone can tell whether they cover what the sources serve,
      and open decision 2 says to revisit the taxonomy on evidence — tasks 39, 41 and 52 counted
      the path each clipping took (`keyword`, `concept`, `education`) and `topicEntropy` measures
      how evenly a page spreads across beats, but nothing says whether a single clipping can be
      named by one beat at all: `detectTopics` returns up to three beats and `Paper.topics` stores
      them, so all fifteen seed clippings carry two or three beats and the figure a split of the
      taxonomy would need — how much of the page the grain cannot name as one thing — is invisible
      on the one surface built to revisit it. Add one pure exported `multiBeatCount` helper beside
      `conceptOnlyBeats` in `src/lib/feed-analytics.ts` over the same `Pick<Paper, "topics">`
      shape, returning how many page clippings name more than one beat, with an empty topic list
      counted as not split, and report it as `multi_beat_count` on the existing `feed.next`
      feed-health event beside `concept_beat_count`. Render it in the desk's Topic mix block with
      the existing `StatCard`/`Grid` primitives beside the `Beats on the page` card, its helper
      giving the count against the loaded page's clipping total, reading an em dash when the
      snapshot is unloaded. Measurement and display only: no `FeedStats` field, no ranking, RPC
      procedure, schema, ingestion, persistence or dependency change beyond that one event field,
      and the one-clipping-per-viewport snap is untouched.
      Accept: a loaded page of three clippings — one filed under `Physics` alone, one under
      `Health` and `Psychology`, one under `Education` alone — reports 1 and the desk renders `1`;
      a page whose clippings all name a single beat reports 0 and the desk renders `0`, never an
      em dash; a clipping naming three beats counts once, so the figure is per clipping and not
      per beat; a clipping with an empty `topics` list counts as not split, so it never inflates
      the count; an empty page reports 0, never `NaN`, and an unloaded snapshot renders an em
      dash; the helper is unit-tested, the payload is asserted from a real
      `trackFeedPageEvent` call with the PostHog client mocked, and the count is asserted through
      the helper over the papers of a real `getPaperFeedSnapshot` (stubbed catalog, temp PGlite
      dir); the ranked page for a fixed seed is identical before and after.
      — `21d85dc`

- [x] **60. The share of editions the reader never really received, on the desk.** SPEC §8.4's
      table ends with `Cold-feed failure rate` at `< 0.5%`, and task 34 added `origin` to the
      `feed.next` payload so the per-page share of `seed` is that rate — but the desk shows the
      other six rows (tasks 25, 28, 29, 31, 33) and never how much of what this reader opened was
      the frozen seed edition, so the last row of the table is the only one with no visible input,
      and the §16 P3 native shell makes it load-bearing: an installed deck with no network is
      handed seed clippings page after page and nothing on the desk says the whole session was
      offline. Feed requests are never persisted, so the tally has to live where pages are loaded:
      add one session atom in `src/routes/-index/atoms.tsx` holding the origins of the pages this
      session loaded, kept to the most recent 200 by one pure exported `recordEdition(origins,
      origin)` beside `reactionRates` in `src/lib/feed-analytics.ts`, and one pure exported
      `coldFeedRate(origins)` returning the share of `"seed"` origins, `null` when no page has been
      loaded. Record the origin on every snapshot write path (`loadPaperFeedAtom`,
      `loadNextPaperPageAtom`, `saveReaderProfileAtom`, `onboardReaderAtom`), and render the share
      in the desk's Reading pace block beside `Saves per 100 impressions` with the existing
      `StatCard`/`Grid` primitives as a percentage beside its 0.5% ceiling, its helper naming the
      session window. Display only: no `FeedStats` field, no ranking, RPC procedure, persistence,
      schema, `feed.next` payload or dependency change, and the one-clipping-per-viewport snap is
      untouched.
      Accept: a session of 200 loaded pages of which 2 were seed reports 0.01 and the desk renders
      `1.0%`; a session that loaded only seed pages reports 1 and renders `100%`, and a session
      whose pages all came from the pool or a live fetch reports 0 and renders `0.0%`, never an em
      dash; a session that loaded no page reports null and the desk renders an em dash, never `NaN`
      or `0%`; an origin older than the last 200 loaded pages does not move the figure; both
      helpers are unit-tested, and the recording sites are asserted from the real atom module;
      the ranked page for a fixed seed is identical before and after.
      — `924742f`

- [x] **61. Who else gave up on the clipping, on the permalink.** SPEC §16 P3 lists "multi-reader
      with collaborative signals" and §15 says opaque judgement is not acceptable — opaque feeds
      least of all — but tasks 37, 55 and 57 gave the permalink the three cross-reader facts the
      split `reader_id` rows can answer (`Filed by` from `savedByReaders` on `bookmark`, `Opened by`
      from `openedByReaders` on `open-site`, `Liked by` from `likedByReaders` on `like`) and left
      the one reaction that records a judgement _against_ the clipping uncounted: `hide` rows are
      written by the deck's hide and its undo (task 30) and read by nobody across readers, so a
      clipping a dozen colleagues hid reads on the permalink exactly like one nobody ever skipped,
      and the reader deciding whether to spend ten minutes on it is shown the praise and not the
      abstentions. Add a `hiddenByReaders(paperId)` read to `ReaderStateRepository` counting
      distinct `reader_id` rows in `reactions` where `paper_id` matches, `kind = 'hide'` and
      `active = true` — deliberately not reader-scoped — implement it for both the PGlite and
      Postgres storages by reading the same `{ readerId, active }` rows through the existing
      `activeFilers` count that `savedByReaders` already uses, so an undone hide drops out, wrap it
      in an exported `getPaperHiddenBy(id)` in `src/features/papers/application.ts`, resolve it
      beside the paper and its three counts through a fifth `createServerFn` in the permalink
      route's existing `loader`, and render it as one more fact in `PaperPage`'s `<dl>` below
      `Liked by` (`Hidden by` → `3 readers`), omitted rather than printed as `0 readers` when
      nobody has. Display only: no ranking, `ReaderState`, RPC procedure, schema, contract or
      PostHog change, no new dependency, no new component,
      `savedByReaders`/`filedByOthers`/`openedByReaders`/`likedByReaders` stay as they are, and the
      one-clipping-per-viewport snap is untouched.
      Accept: two readers hiding the same clipping report 2 and the permalink renders `Hidden by`
      with `2 readers`; one reader hiding it twice reports 1, so the count is by reader and not by
      press, and an undone hide (`active = false`) leaves it at 0, so the fact is omitted rather
      than printed as `0 readers`; the count is visible to a reader who never hid it, so it is not
      reader-scoped; a clipping nobody hid reports 0 and the fact is omitted; an unknown permalink
      id still returns the not-found notice; the count is asserted from a real repository written
      under two `ReaderId` values, and the rendered and omitted fact from
      `renderToStaticMarkup` of the real `PaperPage`; the ranked page for a fixed seed is identical
      before and after; `bun run validate` is green.
      — `1b32c1d`

- [x] **62. A word when a reaction never reaches the desk.** SPEC §10 promises reactions are
      reported "never a silent divergence", and task 30 gave the deck a `Notice` for the successful
      path — but every reaction write is fired and forgotten: `reactToPaperAtom`,
      `removeSavedPaperAtom` and `restoreHiddenPaperAtom` in `src/routes/-index/atoms.tsx` `yield*`
      the RPC and leave the failure in the atom result, while `app.tsx` calls them through
      `useAtomSet` and never reads the outcome, so a like, save, hide or undo the server refuses
      leaves the deck unchanged with no stamp, no notice and no reason — and a refused hide is the
      worst of them, because `hideClipping` has already shown `Clipped out` with an `Undo` that will
      also fail. Add one pure exported `reactionFailureNotice(kind)` beside
      `trackPaperReactionEvent` in `src/lib/feed-analytics.ts` returning a label per reaction kind
      (`like` → `Could not record the like`, `bookmark` → `Could not file the clipping`, `hide` →
      `Could not hide the clipping`, `open-site` → `Could not record the opening`), one session atom
      `reactionFailureAtom` in `atoms.tsx` set from those three write atoms through `Effect.catch`
      so a failed write leaves the snapshot untouched and records the failed kind instead of
      vanishing, and render it in `app.tsx` through the existing `Notice` with a 5 s lifetime and no
      action, ahead of the success notice so a refused hide is never dressed as a `Clipped out` it
      cannot undo. No new component, dependency, route, ranking, RPC contract, schema, persistence
      or PostHog change, and the one-clipping-per-viewport snap is untouched.
      Accept: a refused like shows `Could not record the like` and the clipping's `liked` state
      stays false; a refused save shows `Could not file the clipping` and the morgue gains no row;
      a refused hide shows `Could not hide the clipping` in place of `Clipped out`, leaves the
      clipping in the deck at its index and offers no `Undo`; a successful reaction sets no failure
      notice; the notice clears after 5 s of inaction; the label helper is unit-tested per kind and
      the notice renders `role="status"` with the label from the real `Notice` component; the three
      write atoms are asserted to set the failure atom from the real atom module; `bun run validate`
      is green.
      — `36d52cf`

- [x] **63. Who else liked the clipping, on the clipping.** SPEC §16 P3 lists "multi-reader with
      collaborative signals", and tasks 57 and 61 gave the permalink `Liked by N readers` and
      `Hidden by N readers` from the single-paper `likedByReaders`/`hiddenByReaders` reads while
      task 46 put the batched `Also kept by N readers` on the deck itself — but the deck counts
      only the bookmark: `filedByOthers` is the one batched, reader-scoped read
      `getPaperFeedSnapshot` calls, so a clipping a dozen colleagues pressed the rail's heart on is
      set exactly like one nobody ever liked, and the reaction the deck's rail is built around
      (SPEC §5.2) is the only cross-reader signal the deck produces that no clipping prints. Add a
      `likedByOthers(paperIds, readerId)` read beside `filedByOthers` in `ReaderStateRepository`
      mirroring it exactly (`kind = 'like'`, excluding the reading reader, counted through the
      existing `otherFilers(rows)` so a reader who likes twice counts once and an undone like drops
      out), implement it for both the PGlite and Postgres storages by reading the same
      `{ paperId, readerId, active }` rows `filedByOthers` selects, call it once beside the
      existing `filedByOthers` call in `getPaperFeedSnapshot` over the page's paper ids, report the
      result on `FeedSnapshot` as `alsoLikedBy: Record<string, number>` (an empty record, never
      null; leave `FeedPage` and `saved.list` alone), merge the two records in `appendPaperPage` so
      an appended page keeps the first page's counts and adds the appended page's, and let
      `PaperSlide`'s deck variant print `Also liked by 2 readers` directly below the `Also kept by`
      clause in the same label style, omitting the clause when the count is 0 or absent. Display
      only: no ranking, `ReaderState`, RPC procedure, desk, PostHog payload, dependency or new
      component change, `likedByReaders`/`filedByOthers`/`savedByReaders`/`openedByReaders`/
      `hiddenByReaders` stay as they are, and the one-clipping-per-viewport snap is untouched.
      Accept: a page whose clipping is liked by two other readers reports 2 and the deck renders
      `Also liked by 2 readers`; a clipping nobody liked, or that only the reading reader liked,
      renders no clause rather than `0 readers`; an undone like by another reader (`active = false`)
      is not counted; a page appended by `appendPaperPage` keeps the first page's counts and adds
      the appended page's; the counts are asserted from the real `getPaperFeedSnapshot` over a real
      repository written under two `ReaderId` values (temp PGlite dir, stubbed catalog) and the
      rendered and omitted clause from `renderToStaticMarkup` of the real deck-variant `PaperSlide`;
      the ranked page for a fixed seed is identical before and after.
      — `8174b57`

- [x] **64. A reading time measured against the clipping, not a clamp.** SPEC §16 P3 lists
      reading-time analytics, and tasks 7, 26, 43, 44, 47 and 53 built completion, median reading
      load, page reading load, reading time per beat and the lowest-completion beat on top of one
      private estimator in `src/lib/openalex.ts`: `Math.max(4, Math.min(18, Math.round(words / 180)
      || 6))`. That formula cannot report a measured value. A real OpenAlex abstract runs 150–250
      words, so the round is 1 and the floor hands back `4`; anything under ninety words rounds to 0,
      hits the `|| 6` fallback and hands back `6`; only text past 720 words leaves either value. Every
      live clipping therefore prints the same `4 min`, `readingCompletion` demands 240 s of dwell on
      a five-line dek to register 100%, and the desk's reading-time numbers all divide by a constant
      the clipping never earned — while the frozen seed edition carries hand-written `6`–`12` minute
      values for 33–54 word abstracts, so pool and seed print two scales that came from neither
      measurement. Measure the served text instead: export one pure `estimateReadMinutes` reading at
      200 words per minute, rounded up, floor 1, ceiling 10, with no `|| 6` fallback; recompute the
      fifteen seed clippings' `readMinutes` from their own abstracts with that helper so the whole
      feed speaks one scale; and let the three surfaces that print the number name what it measures —
      `min abstract` on the deck rail fact line and the morgue row, `Abstract read time` on the
      permalink fact. `readingCompletion` and its clamp stay, and the field keeps its name and type.
      No ranking weight, RPC contract, schema, persistence, PostHog payload, dependency, route or new
      component change, and the one-clipping-per-viewport snap is untouched.
      Accept: a 40-word text estimates 1 min, a 200-word text 1 min, 900 words 5 min and 4,000 words
      clamp to 10, and empty text 1 min (never 0, never the old 4 or 6); a 1-minute clipping dwelled
      30 s reports completion 0.5 where the old floor reported 0.125; every entry in
      `curatedPapers` carries a `readMinutes` equal to `estimateReadMinutes` of its own abstract, so
      no hand-written value survives; the deck, morgue row and permalink render `min abstract` and
      `Abstract read time` with the clipping's own number; the ranked page for a fixed seed is
      identical before and after; `bun run validate` is green.
      — `2babb9f`

---

## Blocked — needs a product decision

- **Additional sources (arXiv, bioRxiv, Crossref).** Each adds a fetch client, a schema
  drift surface and rate-limit etiquette. Pick which one lands first, or none.
- **LLM dek behind a flag.** Costs money per page view and adds a provider dependency;
  SPEC keeps it out of P0. Needs a written cost ceiling before it becomes a task.
- **Account deletion and export.** Task 66 can only promise deletion on request. A reader
  deleting their own account, reactions and impressions from the desk touches the account
  tables, the reader tables and the drawer; decide whether that is built or stays a mailbox,
  and whether an export goes with it. Free to start only after 66 and 67.

## Done (P1, for the record)

Reaction/impression tables · batched impression transport · tf-idf content affinity ·
MMR diversity with topic/author caps · author and venue affinity · onboarding picks ·
`WHY THIS` from real scoring terms · PostHog feed-health events · packaging identity ·
todo template retired.

## Done outside the queue (for the record)

After task 64 work stopped passing through this file. On `main`: magic-link accounts over the
cookie reader · the swipe-pager onboarding and its welcome card · launch hardening (container,
CI, Postgres, VPS kit, environment preflight, `/api/ready`, staging smoke) · venue and tag
labels · the trending edition · the 24-topic OpenAlex taxonomy, endless topic streams and the
X-staged ranker · one control system on every screen. Gate A also landed: teaser abstracts
turned away, decks filtered by topics and tags, likes and saves behind an account, the deck
gestures. Task text above is a record of what was asked at the time — where it says nine beats,
SPEC §17.2 now says 24 topics.

## Found during wave 1 (not yet tasks)

- **Surviving advisory (task 70).** `@effect/platform` 0.94.5, GHSA-chp3-j5qr-2vfr, moderate,
  held by `smithers-orchestrator` 0.12.3 whose Effect 3 packages peer on `^0.94`. It leaves
  with an orchestrator upgrade; it is tooling and never ships.
- **A head test that is red and never runs.** `src/routes/page-heads.test.tsx` expects a
  permalink description of at most 160 characters; `permalinkHead` in `src/routes/paper/$id.tsx`
  emits the whole abstract. `bun run test:coverage` does not run `src/routes/*.test.tsx`, so
  nothing noticed. Clamp again or drop the assertion, and put the file in the gate.
- **Headers inside an RPC message join the request's own.** Task 65 keys the request ceiling on
  the HTTP request for that reason; `RpcReaderId` still reads `cookie` from the merged headers.
  Check what a cookie appended through the message body can do.
- **Browser analytics cannot be built into the image.** `VITE_POSTHOG_KEY`, `VITE_POSTHOG_HOST`
  and `VITE_SENTRY_DSN` are read at build time and the `Dockerfile` builder stage takes no
  `ARG` for them, so the documented image ships without PostHog or Sentry in the browser.
- **Sentry session replay is on whenever a DSN is set** (`src/lib/client-init.ts`); `/privacy`
  says so. Decide whether launch wants replay.
- **Client reading of a refused call.** `RateLimited.retryAfterSeconds` reaches the client and
  nothing reads it; a refusal shows as the ordinary failure notice.
- **WebKit page-hide transport warning.** The local HTTPS device audit passed its saved-page,
  filter-footer, scrolling and keyboard-sized viewport assertions, but WebKit reported RPC
  access-control errors when the unchanged page-hide impression flush ran during document
  navigation. Keep this transport issue separate from the layout fix; do not claim a clean
  end-to-end WebKit console. One rapid-resize run also emitted a non-finite animation warning,
  not reproduced in subsequent runs or the cross-browser component tests.
