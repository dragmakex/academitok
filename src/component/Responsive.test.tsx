import { Topic } from "@/api/paper-schema"
import { DeckNav } from "@/design-system/components/DeckNav"
import { FeedDeck } from "@/design-system/components/FeedDeck"
import { IconButton } from "@/design-system/components/IconButton"
import { LinkButton } from "@/design-system/components/LinkButton"
import { Masthead } from "@/design-system/components/Masthead"
import { Page } from "@/design-system/components/Page"
import { PaperPage } from "@/design-system/components/PaperPage"
import { PaperSlide } from "@/design-system/components/PaperSlide"
import { media } from "@/design-system/foundation/motion"
import { FilterSheet } from "@/routes/-index/filter-sheet"
// Real tokens and utilities: every assertion here measures layout.
import "@/styles.css"
import * as Array from "effect/Array"
import { BookMarked } from "lucide-react"
import { beforeEach, expect, onTestFinished, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

/** Phones both ways up, a tablet, laptops, a 1080p panel and a 4K TV. */
const viewports: ReadonlyArray<readonly [number, number]> = [
  [320, 568],
  [568, 320],
  [375, 667],
  [667, 375],
  [390, 844],
  [844, 390],
  [768, 1024],
  [1280, 800],
  [1920, 1080],
  [3840, 2160],
]

const noop = () => {}

const matchMedia = window.matchMedia.bind(window)
beforeEach(() => {
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    matchMedia(query === media.reduce ? "(min-width: 0px)" : query)
  )
  onTestFinished(() => {
    vi.restoreAllMocks()
  })
})

const abstract =
  "This article presents global cancer statistics by world region for the year 2022 based on updated estimates from the International Agency for Research on Cancer. There were close to 20 million new cases of cancer in the year 2022 alongside 9.7 million deaths from cancer. The estimates suggest that approximately one in five men or women develop cancer in a lifetime, whereas around one in nine men and one in 12 women die from it."

/**
 * Apple's 44pt floor at the current root size: above 1080p the root font
 * scales with the screen, so a 4K control must be 88px to read as 44pt.
 * @returns Minimum control edge in CSS pixels.
 */
const touchFloor = () =>
  2.75 * Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
  - 0.5

/**
 * Asserts the screen neither scrolls sideways nor prints a control below 44pt.
 * Controls are buttons and links drawn as controls; inline text links
 * (headlines, the wordmark) are prose. A pill draws shorter than 44pt and
 * reaches the floor with its invisible `::after` hit area, so that is measured.
 * @param width - Viewport width.
 */
const expectStandardScreen = (width: number) => {
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1)
  const floor = touchFloor()
  const found = [...document.querySelectorAll<HTMLElement>("button, a")]
    .filter((element) =>
      // Furniture a short screen drops (`short:hidden`) is not on screen.
      element.getClientRects().length > 0
      && (element.tagName === "BUTTON"
        || getComputedStyle(element).display === "inline-flex")
    )
  expect(found.length).toBeGreaterThan(0)
  for (const control of found) {
    const box = control.getBoundingClientRect()
    const hit = Number.parseFloat(getComputedStyle(control, "::after").height)
    const name = control.getAttribute("aria-label") ?? control.textContent
    expect(Math.max(box.height, Number.isNaN(hit) ? 0 : hit), `${name} height`)
      .toBeGreaterThanOrEqual(floor)
    expect(box.width, `${name} width`).toBeGreaterThanOrEqual(floor)
  }
}

test("the wide newspaper field stays darker than the reading paper", async () => {
  await page.viewport(1440, 900)
  await render(
    <FeedDeck>
      <p>
        Paper in focus
      </p>
    </FeedDeck>,
  )
  const field = page
    .getByRole("region", { name: "Academic paper feed" })
    .element()
  const readingColumn = field.querySelector("header")?.nextElementSibling
  if (!(readingColumn instanceof HTMLElement)) {
    throw new Error("The reading column must follow the masthead")
  }
  await expect.poll(() => getComputedStyle(field).backgroundColor).toBe(
    "rgb(200, 195, 186)",
  )
  await expect.poll(() => getComputedStyle(field).backgroundBlendMode).toBe(
    "multiply",
  )
  await expect
    .poll(() => getComputedStyle(readingColumn).backgroundColor)
    .toBe("rgb(255, 255, 255)")
  await page.viewport(390, 844)
  await expect.poll(() => getComputedStyle(field).backgroundColor).toBe(
    "rgb(255, 255, 255)",
  )
})

test("the deck keeps its rail, its abstract and 44pt controls on every screen", async () => {
  onTestFinished(() => page.viewport(1280, 720))
  await render(
    <FeedDeck
      menu={{ open: false, onToggle: noop }}
      nav={
        <DeckNav
          sections={[
            { label: "Front page", href: "/", current: true },
            { label: "Trending", href: "/trending", current: false },
          ]}
          filters={[
            { key: "topic:AI", label: "AI", onRemove: noop },
            { key: "tag:llm", label: "large language models", onRemove: noop },
          ]}
          onOpenFilters={noop}
          onClearFilters={noop}
        />
      }
      trailing={
        <IconButton href="/saved" icon={BookMarked} label="Saved papers" />
      }
    >
      <PaperSlide
        id="paper-1"
        title="Global cancer statistics 2022: GLOBOCAN estimates of incidence and mortality worldwide for 36 cancers in 185 countries"
        byline="Freddie Bray, Mathieu Laversanne et al. · 2024"
        venue="CA: A Cancer Journal for Clinicians"
        abstract={abstract}
        citations={44967}
        readMinutes={2}
        topics={["Health"]}
        tags={["cancer incidence", "cancer mortality", "global statistics"]}
        liked={false}
        bookmarked
        externalUrl="https://example.com/paper"
        actions={{
          onBookmark: noop,
          onDoubleTap: () => false,
          onHide: noop,
          onLike: noop,
          onNext: noop,
          onOpenSite: noop,
          onPrevious: noop,
          onShare: noop,
          onTag: noop,
        }}
        position={1}
        total={10}
        skeleton={false}
      />
    </FeedDeck>,
  )

  for (const [width, height] of viewports) {
    await page.viewport(width, height)
    expectStandardScreen(width)

    const rail = page
      .getByRole("group", { name: "Paper navigation" })
      .element()
      .getBoundingClientRect()
    expect(rail.bottom, `rail at ${width}x${height}`)
      .toBeLessThanOrEqual(height + 1)

    // A phone on its side drops tags and the prompt before the abstract.
    const box = [...document.querySelectorAll<HTMLElement>("article p")]
      .find((paragraph) => paragraph.textContent === abstract)
    const text = box?.firstElementChild
    if (box === undefined || text === null || text === undefined) {
      throw new Error("abstract not rendered")
    }
    const line = Number.parseFloat(getComputedStyle(text).lineHeight)
    expect(box.clientHeight, `abstract at ${width}x${height}`)
      .toBeGreaterThanOrEqual(line)
  }
})

test("a printed page keeps its chrome and 44pt controls on every screen", async () => {
  onTestFinished(() => page.viewport(1280, 720))
  await render(
    <Page
      header={
        <Masthead
          back={{ href: "/", label: "Front page" }}
          left="The archive"
          right="1 filed"
          trailing={
            <LinkButton href="/api/saved.bib" variant="secondary">
              BibTeX
            </LinkButton>
          }
        />
      }
    >
      <PaperPage
        abstract={abstract}
        accessLabel="Open access"
        authors={["Freddie Bray", "Mathieu Laversanne", "Hyuna Sung"]}
        bibtexHref="/api/paper.bib?id=paper-1"
        citation="Bray, F. (2024). Global cancer statistics 2022."
        citations={44967}
        externalUrl="https://example.com/paper"
        hiddenByReaders={0}
        likedByReaders={2}
        openedByReaders={3}
        readMinutes={2}
        savedByReaders={1}
        siteLabel="OpenAlex"
        tags={["cancer incidence", "cancer mortality"]}
        title="Global cancer statistics 2022"
        topics={["Health"]}
        venue="CA: A Cancer Journal for Clinicians"
        year={2024}
      />
    </Page>,
  )

  for (const [width, height] of viewports) {
    await page.viewport(width, height)
    expectStandardScreen(width)
  }
})

const tags = [
  "Large language models and responsible artificial intelligence",
  "https://example.com/research/" + "interdisciplinary".repeat(8),
  ...Array.range(1, 10).map((index) => `Research methods ${index}`),
]

// A control must fit and receive a pointer, not merely exist in the DOM.
const expectHittable = (control: Element, width: number, height: number) => {
  const box = control.getBoundingClientRect()
  expect(box.left, control.textContent ?? "").toBeGreaterThanOrEqual(-1)
  expect(box.right, control.textContent ?? "").toBeLessThanOrEqual(width + 1)
  expect(box.top, control.textContent ?? "").toBeGreaterThanOrEqual(-1)
  expect(box.bottom, control.textContent ?? "").toBeLessThanOrEqual(height + 1)
  const target = document.elementFromPoint(
    box.left + box.width / 2,
    box.top + box.height / 2,
  )
  expect(target !== null && control.contains(target), control.textContent ?? "")
    .toBe(true)
}

for (const trending of [false, true]) {
  test(`the real ${trending ? "trending" : "recommended"} filter sheet pins hittable actions while every topic and tag scrolls into reach`, async () => {
    onTestFinished(() => page.viewport(1280, 720))
    const onApply = vi.fn()
    await render(
      <FilterSheet
        open
        query={{
          topics: ["AI"],
          tags,
          sort: trending ? "trending" : "recommended",
        }}
        trending={trending}
        onApply={onApply}
        onClose={noop}
      />,
    )

    for (const [width, height] of viewports) {
      await page.viewport(width, height)
      const sheet = page.getByRole("dialog", { name: "Filters" }).element()
      const clear = page.getByRole("button", { name: "Clear", exact: true })
      const show = page.getByRole("button", {
        name: "Show papers",
        exact: true,
      })
      const close = page.getByRole("button", { name: "Close", exact: true })
      // Wait for the sheet's actual geometry, never an animation duration.
      await expect
        .poll(() => show.element().getBoundingClientRect().bottom)
        .toBeLessThanOrEqual(height + 1)
      expectStandardScreen(width)
      expectHittable(clear.element(), width, height)
      expectHittable(show.element(), width, height)
      expectHittable(close.element(), width, height)
      expect(sheet.scrollWidth).toBeLessThanOrEqual(sheet.clientWidth + 1)
      expect(page.getByRole("group", { name: "Order", exact: true }).elements())
        .toHaveLength(trending ? 0 : 1)

      const topics = page
        .getByRole("group", { name: "Topics", exact: true })
        .element()
      expect(topics.querySelectorAll("button")).toHaveLength(
        Topic.literals.length,
      )
      const body = [...sheet.children].find((child) =>
        getComputedStyle(child).overflowY === "auto"
      )
      if (!(body instanceof HTMLElement)) {
        throw new Error("Missing scrolling sheet body")
      }
      expect(body.clientHeight).toBeGreaterThan(0)
      const footerTop = show.element().getBoundingClientRect().top
      for (
        const choice of sheet.querySelectorAll<HTMLElement>(
          "[role=group] button",
        )
      ) {
        choice.scrollIntoView({ block: "nearest", behavior: "instant" })
        const label = choice.firstElementChild ?? choice
        expect(label.scrollWidth, choice.textContent ?? "")
          .toBeLessThanOrEqual(label.clientWidth + 1)
        const box = choice.getBoundingClientRect()
        const visible = body.getBoundingClientRect()
        expect(box.top, choice.textContent ?? "").toBeGreaterThanOrEqual(
          visible.top - 1,
        )
        expect(box.bottom, choice.textContent ?? "").toBeLessThanOrEqual(
          visible.bottom + 1,
        )
        expectHittable(choice, width, height)
        expect(show.element().getBoundingClientRect().top).toBeCloseTo(
          footerTop,
          0,
        )
      }
      if (width <= 667) {
        expect(body.scrollTop).toBeGreaterThan(0)
      }
      await show.click()
      await clear.click()
      await show.click()
      expect(onApply).toHaveBeenLastCalledWith({
        topics: [],
        tags: [],
        sort: trending ? "trending" : "recommended",
      })
    }
  })
}

test("filter labels and pinned actions survive 200 percent reader text", async () => {
  const previous = document.documentElement.style.fontSize
  document.documentElement.style.fontSize = "200%"
  onTestFinished(() => {
    document.documentElement.style.fontSize = previous
    return page.viewport(1280, 720)
  })
  await render(
    <FilterSheet
      open
      query={{ topics: [], tags, sort: "recommended" }}
      trending={false}
      onApply={noop}
      onClose={noop}
    />,
  )
  for (const [width, height] of viewports) {
    await page.viewport(width, height)
    expectStandardScreen(width)
    for (const name of ["Clear", "Show papers", "Close"]) {
      expectHittable(
        page.getByRole("button", { name, exact: true }).element(),
        width,
        height,
      )
    }
    const sheet = page.getByRole("dialog", { name: "Filters" }).element()
    for (const label of sheet.querySelectorAll("[role=group] button > span")) {
      expect(label.scrollWidth, label.textContent ?? "").toBeLessThanOrEqual(
        label.clientWidth + 1,
      )
    }
  }
})
