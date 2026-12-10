#!/usr/bin/env bun

/**
 * End-to-end staging smoke test.
 *
 * Verifies HTTP liveness/readiness, removed debug endpoints, the document's
 * `Content-Security-Policy`, SSR + hydration and paging under that policy
 * with no violation, onboarding, the account gate on likes, the `/saved`
 * morgue, BibTeX exports, and `/paper/$id` permalinks against a live running
 * server.
 *
 * Usage:
 * BASE_URL=http://127.0.0.1:3109 bun run smoke:staging
 */

import { type APIRequestContext, chromium, request } from "playwright"

const baseUrl = (process.env.BASE_URL ?? "http://127.0.0.1:3000").replace(
  /\/+$/,
  "",
)

/**
 * Asserts a boolean condition with a clear error message.
 * @param condition - Condition that must hold.
 * @param message - Diagnostic message on failure.
 */
function assert(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Smoke test assertion failed: ${message}`)
  }
}

/**
 * Verifies API health, database readiness, and removed Sentry test routes.
 */
async function checkApiContracts(): Promise<void> {
  const health = await fetch(`${baseUrl}/api/health`)
  assert(health.status === 200, `GET /api/health returned ${health.status}`)
  assert(
    (await health.text()) === "OK",
    "GET /api/health body was not OK",
  )

  const ready = await fetch(`${baseUrl}/api/ready`)
  assert(ready.status === 200, `GET /api/ready returned ${ready.status}`)
  assert((await ready.text()) === "OK", "GET /api/ready body was not OK")

  const sentryGet = await fetch(`${baseUrl}/api/sentry-test`)
  assert(
    sentryGet.status === 404,
    `GET /api/sentry-test returned ${sentryGet.status}, expected 404`,
  )

  const sentryPost = await fetch(`${baseUrl}/api/sentry-test`, {
    method: "POST",
  })
  assert(
    sentryPost.status === 404,
    `POST /api/sentry-test returned ${sentryPost.status}, expected 404`,
  )

  console.log(
    "  ✓ API health, DB readiness (/api/ready), and 404 /api/sentry-test",
  )
}

/**
 * Loads the front page once and reads the policy it was answered with.
 * @param api - HTTP client that keeps repeated headers apart.
 * @returns The document's one policy by directive, the script nonce it names
 * and the body.
 */
async function readDocumentPolicy(
  api: APIRequestContext,
): Promise<
  {
    readonly directives: ReadonlyMap<string, ReadonlyArray<string>>
    readonly nonce: string
    readonly body: string
  }
> {
  const response = await api.get(`${baseUrl}/`, {
    headers: { accept: "text/html" },
  })
  assert(response.status() === 200, `GET / returned ${response.status()}`)

  const policies = response
    .headersArray()
    .filter(({ name }) => name.toLowerCase() === "content-security-policy")
    // A proxy may fold two headers into one comma-separated line.
    .flatMap(({ value }) => value.split(","))
  assert(
    policies.length === 1,
    `GET / carried ${policies.length} Content-Security-Policy headers, expected exactly one`,
  )

  const directives = new Map(
    (policies[0] ?? "")
      .split(";")
      .map((directive) => directive.trim().split(/\s+/))
      .map(([name = "", ...sources]) => [name, sources]),
  )
  const nonce = directives
    .get("script-src")
    ?.map((source) => /^'nonce-([A-Za-z0-9+/_-]+={0,2})'$/.exec(source)?.[1])
    .find((value) => value !== undefined)
  assert(nonce !== undefined, "script-src named no nonce")

  return { directives, nonce, body: await response.text() }
}

/**
 * Verifies the document policy: one header, scripts named by a per-response
 * nonce and never by `'unsafe-inline'` or `'unsafe-eval'`, connections to
 * named hosts only, and the four directives the proxy used to send.
 */
async function checkDocumentPolicy(): Promise<void> {
  const api = await request.newContext()

  try {
    const { body, directives, nonce } = await readDocumentPolicy(api)
    const sources = (name: string) => (directives.get(name) ?? []).join(" ")

    for (
      const [name, expected] of [
        ["default-src", "'self'"],
        ["frame-ancestors", "'none'"],
        ["base-uri", "'none'"],
        ["form-action", "'self'"],
        ["object-src", "'none'"],
      ] as const
    ) {
      assert(
        sources(name) === expected,
        `${name} was "${sources(name)}", expected "${expected}"`,
      )
    }

    const scripts = directives.get("script-src") ?? []
    assert(
      !scripts.includes("'unsafe-inline'")
        && !scripts.includes("'unsafe-eval'"),
      `script-src admits unsafe scripts: "${sources("script-src")}"`,
    )
    assert(
      body.includes(`<script nonce="${nonce}"`),
      "No inline script in the document carries the policy's nonce",
    )

    const [own, ...hosts] = directives.get("connect-src") ?? []
    assert(
      own === "'self'"
        && hosts.every((host) => /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(host)),
      `connect-src must be 'self' plus named hosts, was "${
        sources("connect-src")
      }"`,
    )

    const reload = await readDocumentPolicy(api)
    assert(reload.nonce !== nonce, "Two page loads shared one script nonce")

    console.log(
      `  ✓ One Content-Security-Policy, scripts by per-response nonce, connect-src ${
        sources("connect-src")
      }`,
    )
  } finally {
    await api.dispose()
  }
}

/**
 * Drives the full reader journey in headless Chromium against the live server.
 */
async function checkBrowserJourney(): Promise<void> {
  const browser = await chromium.launch({ headless: true })
  const pageErrors: Array<string> = []
  const policyViolations: Array<string> = []
  const violationMark = "policy-violation:"

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      permissions: ["clipboard-read", "clipboard-write"],
    })
    // Sharing opens the platform's sheet where there is one and copies the
    // permalink where there is none; the journey takes the path every machine
    // has.
    await context.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "share", { value: undefined })
    })
    // The browser's own wording for a violation differs by engine and
    // version; the event does not, so the page reports it under one mark.
    await context.addInitScript((mark) => {
      document.addEventListener("securitypolicyviolation", (event) => {
        console.error(
          `${mark} ${event.effectiveDirective} blocked ${
            event.blockedURI || "inline"
          }`,
        )
      })
    }, violationMark)
    const page = await context.newPage()
    page.on("pageerror", (error) => {
      pageErrors.push(error.message)
    })
    page.on("console", (message) => {
      if (message.text().startsWith(violationMark)) {
        policyViolations.push(message.text())
      }
    })

    const homeResponse = await page.goto(`${baseUrl}/`, {
      waitUntil: "networkidle",
    })
    assert(
      homeResponse !== null && homeResponse.status() === 200,
      `GET / returned ${homeResponse?.status() ?? "null"}`,
    )

    const cookies = await context.cookies(baseUrl)
    const readerCookie = cookies.find((cookie) =>
      cookie.name === "academitok_reader_id"
    )
    assert(
      readerCookie !== undefined && readerCookie.httpOnly,
      "academitok_reader_id HttpOnly cookie was not minted on GET /",
    )

    const skipButton = page.getByRole("button", { name: "Skip this" })
    if (await skipButton.isVisible({ timeout: 5_000 }).catch(() => false)) {
      // The introduction dialog opens over the picks; it goes first.
      await page.getByRole("button", { name: "Continue" }).click()
      await skipButton.click()
      await skipButton.waitFor({ state: "hidden", timeout: 10_000 })
    }

    const firstArticle = page.locator("article").first()
    await firstArticle.waitFor({ state: "visible", timeout: 15_000 })
    const headline = await firstArticle.locator("h2").first().innerText()
    assert(headline.trim().length > 0, "First clipping headline was empty")

    // Likes and saves need an account (SPEC §5.8): the heart answers an
    // anonymous reader with the sign-in sheet, which only hydrated React opens.
    await firstArticle.getByRole("button", { name: "Like paper" }).click()
    const signIn = page.getByRole("dialog", { name: "Sign in" })
    await signIn.waitFor({ state: "visible", timeout: 10_000 })
    await signIn.getByRole("button", { name: "Close", exact: true }).click()
    await signIn.waitFor({ state: "hidden", timeout: 10_000 })

    await firstArticle.getByRole("button", { name: "Share paper" }).click()
    await page.getByText("Link copied").waitFor({
      state: "visible",
      timeout: 10_000,
    })
    const paperHref = new URL(
      await page.evaluate(() => navigator.clipboard.readText()),
    )
      .pathname
    assert(
      paperHref.startsWith("/paper/"),
      `Sharing a clipping copied "${paperHref}", not its permalink`,
    )

    const deck = page.getByRole("region", { name: "Academic paper feed" })
    await deck.focus()
    await page.keyboard.press("ArrowDown")
    await deck
      .locator("[aria-live]")
      .filter({ hasText: /, 2 of \d+$/ })
      .waitFor({ state: "attached", timeout: 10_000 })
    console.log(
      `  ✓ Deck hydrated, asked for an account on like, shared and paged past "${headline.trim()}"`,
    )

    const savedResponse = await page.goto(`${baseUrl}/saved`, {
      waitUntil: "networkidle",
    })
    assert(
      savedResponse !== null && savedResponse.status() === 200,
      `GET /saved returned ${savedResponse?.status() ?? "null"}`,
    )

    await page.locator("h1").first().waitFor({
      state: "visible",
      timeout: 10_000,
    })
    console.log("  ✓ /saved rendered for a reader with no account")

    const savedBib = await page.evaluate(async () => {
      const response = await fetch("/api/saved.bib")
      return {
        status: response.status,
        contentType: response.headers.get("content-type"),
        body: await response.text(),
      }
    })
    assert(
      savedBib.status === 200,
      `/api/saved.bib returned ${savedBib.status}`,
    )
    assert(
      savedBib.contentType?.includes("application/x-bibtex") === true,
      `Unexpected /api/saved.bib content-type: ${savedBib.contentType}`,
    )
    assert(
      savedBib.body === "",
      "/api/saved.bib exported clippings for a reader who saved none",
    )
    console.log("  ✓ /api/saved.bib answered an empty BibTeX export")

    const paperResponse = await page.goto(`${baseUrl}${paperHref}`, {
      waitUntil: "networkidle",
    })
    assert(
      paperResponse !== null && paperResponse.status() === 200,
      `GET ${paperHref} returned ${paperResponse?.status() ?? "null"}`,
    )
    await page.locator("h1").first().waitFor({
      state: "visible",
      timeout: 10_000,
    })

    const paperId = decodeURIComponent(paperHref.slice("/paper/".length))
    const paperBib = await fetch(
      `${baseUrl}/api/paper.bib?id=${encodeURIComponent(paperId)}`,
    )
    assert(
      paperBib.status === 200,
      `/api/paper.bib returned ${paperBib.status}`,
    )
    assert(
      (await paperBib.text()).includes("@article{"),
      "/api/paper.bib did not return a BibTeX entry",
    )
    console.log(`  ✓ Permalink ${paperHref} and /api/paper.bib verified`)

    assert(
      pageErrors.length === 0,
      `Uncaught browser page errors: ${pageErrors.join("; ")}`,
    )
    assert(
      policyViolations.length === 0,
      `Content-Security-Policy violations: ${policyViolations.join("; ")}`,
    )
    console.log("  ✓ No Content-Security-Policy violation on any page")
  } finally {
    await browser.close()
  }
}

/**
 * Entry point for the staging smoke suite.
 */
async function main(): Promise<void> {
  console.log(`Running staging E2E smoke test against ${baseUrl}...`)
  await checkApiContracts()
  await checkDocumentPolicy()
  await checkBrowserJourney()
  console.log("✅ Staging E2E smoke test passed!")
}

await main()
