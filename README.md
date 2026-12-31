# AcademiTok

Browse academic paper abstracts and source metadata in a full-screen feed. Swipe or use the keyboard to keep, hide, and open papers. Impressions, dwell time, reactions, and source opens shape the ranking.

AcademiTok does not host PDFs or full text. Source links open the publisher, DOI, or open-access page, where your existing access applies.

## Run the app locally

Install [Bun](https://bun.sh), Node.js, and Bash. Local development needs no environment file, database server, or API key.

Back up any custom Git hooks before you run `bun install`. It runs `scripts/install-git-hooks.sh`, which replaces `pre-commit`, `commit-msg`, and `pre-push` in `.git/hooks` without backups.

```bash
bun install
bun run dev
```

Open the local URL printed by Vite. The configured port is 3000.

1. On your first visit, select **Skip this**, or keep at least five papers and select **Print edition**.
2. Press **Down Arrow** or **J** to advance by one paper.
3. Press **H** to hide the current paper and show an **Undo** notice.
4. Press **?** to open the keyboard shortcut sheet.
5. Reload the page to confirm that your reader state persists.

A cookie identifies your browser. Selections, reactions, and ranking events persist in the database, not in the cookie. Without `DATABASE_URL`, local development uses PGlite at `data/pglite-reader-state`. Set `PGLITE_READER_STATE_DIR` to use another directory. Only one server can open a PGlite data directory at a time.

The catalog requests metadata from [OpenAlex](https://openalex.org), so a new catalog needs network access. Each local topic pool fetches another page when you approach its end. If OpenAlex is unavailable and the local pool is empty, the app serves the frozen edition in `src/data/papers.ts`. Swipe left, press **O**, or select **Read the paper** to open the original source.

To add settings, copy `.env.example` to `.env`. Clear the sample `DATABASE_URL` unless you intend to use PostgreSQL. The [environment template](./.env.example) documents local and production requirements. Set `OPENALEX_MAILTO` to identify catalog requests or `OPENALEX_API_KEY` to use a separate request budget. Analytics and error reporting settings are optional in development.

Anonymous readers can browse a limited number of papers. Likes and saved papers require an account. Sign-in uses an email magic link that can carry your reader state to another device. Without email settings in development, the server logs the email instead of sending it.

## Verify changes

Install the Playwright browsers used by component and visual tests:

```bash
bunx playwright install chromium firefox webkit
```

Run the full validation suite before handing off a change:

```bash
bun run validate
```

This runs type checks, linting, design-system checks, formatting and documentation checks, coverage tests, Chromium browser tests, a production build, and the bundle-size check. It can create coverage and build output.

Use narrower checks while you work:

```bash
bun run test:unit
bun run test:browser
bun run test:component
bun run test:visual
bun run typecheck
bun run lint
bun run build
```

Browser tests use Chromium. Component and visual tests use Chromium, Firefox, and WebKit. See the [testing guide](./docs/guides/testing.md) for targeted tests and visual verification.

## Development guides

The app uses TanStack Start, React, Effect, Drizzle, PGlite, Tailwind CSS, Vitest, and Playwright. Read [`AGENTS.md`](./AGENTS.md) and the relevant part of [`SPEC.md`](./SPEC.md) before changing feed behavior.

Read these guides before related changes:

- [Effect atoms](./docs/architecture/effect-native-atoms.md)
- [Feature architecture](./docs/architecture/effect-simple-made-easy-mapping.md)
- [Design-system rules](./docs/design-system/rules.md)
- [New features](./docs/guides/adding-new-features.md)
- [PGlite persistence](./docs/guides/database-pglite.md)
