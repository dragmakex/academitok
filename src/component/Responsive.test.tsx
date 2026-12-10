import { Topic } from "@/api/paper-schema"
import { ChoiceGroup } from "@/design-system/components/ChoiceGroup"
import { DeckNav } from "@/design-system/components/DeckNav"
import { Dialog } from "@/design-system/components/Dialog"
import { FeedDeck } from "@/design-system/components/FeedDeck"
import { IconButton } from "@/design-system/components/IconButton"
import { LinkButton } from "@/design-system/components/LinkButton"
import { Masthead } from "@/design-system/components/Masthead"
import { Page } from "@/design-system/components/Page"
import { PaperPage } from "@/design-system/components/PaperPage"
import { PaperSlide } from "@/design-system/components/PaperSlide"
import { PillGroup } from "@/design-system/components/PillGroup"
import { Stack } from "@/design-system/primitives/Stack"
// Real tokens and utilities: every assertion here measures layout.
import "@/styles.css"
import { BookMarked } from "lucide-react"
import { expect, onTestFinished, test } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

/** Phones both ways up, a tablet, laptops, a 1080p panel and a 4K TV. */
const viewports: ReadonlyArray<readonly [number, number]> = [
  [320, 568],
  [568, 320],
  [390, 844],
  [844, 390],
  [768, 1024],
  [1280, 800],
  [1920, 1080],
  [3840, 2160],
]

const noop = () => {}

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
        <IconButton href="/saved" icon={BookMarked} label="Saved clippings" />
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

test("the filter sheet fits every choice without clipping a label", async () => {
  onTestFinished(() => page.viewport(1280, 720))
  await render(
    <Dialog open title="Filters" closeLabel="Close" onClose={noop}>
      <Stack gap="l">
        <ChoiceGroup
          label="Order"
          layout="segmented"
          value="recommended"
          items={[
            { key: "recommended", label: "For you" },
            { key: "latest", label: "Latest" },
            { key: "citations", label: "Most cited" },
          ]}
          onChange={noop}
        />
        <PillGroup
          label="Topics"
          value={["AI", "Political Science"]}
          items={Topic.literals.map((topic) => ({ key: topic, label: topic }))}
          onChange={noop}
        />
      </Stack>
    </Dialog>,
  )

  for (const [width, height] of viewports) {
    await page.viewport(width, height)
    expectStandardScreen(width)

    const sheet = page.getByRole("dialog", { name: "Filters" }).element()
    expect(sheet.scrollWidth).toBeLessThanOrEqual(sheet.clientWidth + 1)
    for (const choice of sheet.querySelectorAll("[role=group] button")) {
      const label = choice.firstElementChild ?? choice
      expect(label.scrollWidth, choice.textContent ?? "")
        .toBeLessThanOrEqual(label.clientWidth + 1)
    }
  }
})
