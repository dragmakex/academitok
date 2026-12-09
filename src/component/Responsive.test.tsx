import { Topic } from "@/api/paper-schema"
import { Button } from "@/design-system/components/Button"
import { Card } from "@/design-system/components/Card"
import { ChoiceGroup } from "@/design-system/components/ChoiceGroup"
import { EdgeDrawer } from "@/design-system/components/EdgeDrawer"
import { FeedDeck } from "@/design-system/components/FeedDeck"
import { IconButton } from "@/design-system/components/IconButton"
import { LinkButton } from "@/design-system/components/LinkButton"
import { Masthead } from "@/design-system/components/Masthead"
import { Page } from "@/design-system/components/Page"
import { PaperPage } from "@/design-system/components/PaperPage"
import { PaperSlide } from "@/design-system/components/PaperSlide"
import { TextField } from "@/design-system/components/TextField"
import { Stack } from "@/design-system/primitives/Stack"
// Real tokens and utilities: every assertion here measures layout.
import "@/styles.css"
import { Library } from "lucide-react"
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
 * (headlines, the wordmark) and the slide's whole-sheet link are prose.
 * @param width - Viewport width.
 */
const expectStandardScreen = (width: number) => {
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1)
  const floor = touchFloor()
  const found = [...document.querySelectorAll<HTMLElement>("button, a")]
    .filter((element) =>
      element.tagName === "BUTTON"
      || getComputedStyle(element).display === "inline-flex"
    )
  expect(found.length).toBeGreaterThan(0)
  for (const control of found) {
    const box = control.getBoundingClientRect()
    const name = control.getAttribute("aria-label") ?? control.textContent
    expect(box.height, `${name} height`).toBeGreaterThanOrEqual(floor)
    expect(box.width, `${name} width`).toBeGreaterThanOrEqual(floor)
  }
}

test("the deck keeps its rail, its abstract and 44pt controls on every screen", async () => {
  onTestFinished(() => page.viewport(1280, 720))
  await render(
    <FeedDeck
      menu={{ open: false, onToggle: noop }}
      trailing={
        <IconButton href="/saved" icon={Library} label="Saved clippings" />
      }
    >
      <PaperSlide
        id="paper-1"
        title="Global cancer statistics 2022: GLOBOCAN estimates of incidence and mortality worldwide for 36 cancers in 185 countries"
        byline="Freddie Bray, Mathieu Laversanne et al. · 2024"
        venue="CA: A Cancer Journal for Clinicians"
        establishedJournal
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
          onHide: noop,
          onLike: noop,
          onNext: noop,
          onOpenSite: noop,
          onPrevious: noop,
          onShare: noop,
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
        establishedJournal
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

test("the reading desk fits every choice without clipping a label", async () => {
  onTestFinished(() => page.viewport(1280, 720))
  await render(
    <EdgeDrawer open title="Reading desk" onOpenChange={noop}>
      <Stack gap="l">
        <Card>
          <Stack gap="m">
            <ChoiceGroup
              label="Topic"
              value="All"
              items={["All", ...Topic.literals].map((topic) => ({
                key: topic,
                label: topic,
              }))}
              onChange={noop}
            />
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
          </Stack>
        </Card>
        <Card>
          <Stack gap="m">
            <TextField label="Email" type="email" />
            <Button block>
              Send me a link
            </Button>
          </Stack>
        </Card>
      </Stack>
    </EdgeDrawer>,
  )

  for (const [width, height] of viewports) {
    await page.viewport(width, height)
    expectStandardScreen(width)

    const desk = page.getByRole("dialog", { name: "Reading desk" }).element()
    expect(desk.scrollWidth).toBeLessThanOrEqual(desk.clientWidth + 1)
    for (const choice of desk.querySelectorAll("[role=group] button")) {
      expect(choice.scrollWidth, choice.textContent ?? "")
        .toBeLessThanOrEqual(choice.clientWidth + 1)
    }
    expect(
      page
        .getByRole("textbox", { name: "Email" })
        .element()
        .getBoundingClientRect()
        .height,
    )
      .toBeGreaterThanOrEqual(touchFloor())
  }
})
