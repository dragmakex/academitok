import { EmptyState } from "@/design-system/components/EmptyState"
import { Masthead } from "@/design-system/components/Masthead"
import { Page } from "@/design-system/components/Page"
import { PageHeader } from "@/design-system/components/PageHeader"
import { PaperPage } from "@/design-system/components/PaperPage"
import { PaperSlide } from "@/design-system/components/PaperSlide"
import { Stack } from "@/design-system/primitives/Stack"
import "@/styles.css"
import { expect, onTestFinished, test } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

const viewports: ReadonlyArray<readonly [number, number]> = [
  [320, 568],
  [568, 320],
  [375, 667],
  [667, 375],
  [390, 844],
  [768, 1024],
  [1440, 900],
]

const identifier = "LongScientificIdentifierWithoutWordBreaks".repeat(4)
const noop = () => {}

/**
 * Asserts paper text stays within its page even when a source supplies unbroken metadata.
 * @param width - Viewport width in CSS pixels.
 */
function expectReadableWidth(width: number) {
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width + 1)
  for (
    const element of document.querySelectorAll<HTMLElement>(
      "article, article h1, article h2, article dd, article p",
    )
  ) {
    if (element.getClientRects().length === 0) {
      continue
    }
    const box = element.getBoundingClientRect()
    expect(box.left, element.tagName).toBeGreaterThanOrEqual(-1)
    expect(box.right, element.tagName).toBeLessThanOrEqual(width + 1)
    expect(element.scrollWidth, element.tagName).toBeLessThanOrEqual(
      element.clientWidth + 1,
    )
  }
}

test("paper details keep long titles, authors and citation metadata inside the page", async () => {
  onTestFinished(() => page.viewport(1280, 720))
  await render(
    <Page header={<Masthead back={{ href: "/", label: "Front page" }} />}>
      <PaperPage
        title={identifier}
        authors={[identifier]}
        venue={identifier}
        year={2026}
        abstract={`An abstract with an unbroken source identifier: ${identifier}`}
        accessLabel="Open access"
        bibtexHref="/api/paper.bib?id=responsive"
        citation={`Researcher (2026). ${identifier}. https://example.com/${identifier}`}
        citations={123}
        externalUrl="https://example.com/paper"
        hiddenByReaders={0}
        likedByReaders={1}
        openedByReaders={2}
        readMinutes={1}
        savedByReaders={3}
        siteLabel="OpenAlex"
        tags={[identifier]}
        topics={["Political Science"]}
      />
    </Page>,
  )
  for (const [width, height] of viewports) {
    await page.viewport(width, height)
    expectReadableWidth(width)
  }
})

test("saved rows wrap unbroken titles and metadata on small phones", async () => {
  onTestFinished(() => page.viewport(1280, 720))
  await render(
    <Page>
      <PaperSlide
        variant="compact"
        id="responsive-paper"
        title={identifier}
        authors={identifier}
        venue={identifier}
        year={2026}
        abstract={`An abstract: ${identifier}`}
        accessLabel="Open access"
        siteLabel="OpenAlex"
        citations={10}
        readMinutes={1}
        topics={["Political Science"]}
        tags={[identifier]}
        externalUrl="https://example.com/paper"
        onUnsave={noop}
      />
    </Page>,
  )
  for (const [width, height] of viewports) {
    await page.viewport(width, height)
    expectReadableWidth(width)
  }
})

test("bare saved headings remain readable with doubled text on an SE-sized phone", async () => {
  onTestFinished(() => {
    document.documentElement.style.removeProperty("font-size")
    return page.viewport(1280, 720)
  })
  await page.viewport(320, 568)
  document.documentElement.style.fontSize = "200%"
  await render(
    <Page header={<Masthead back={{ href: "/", label: "Front page" }} />}>
      <Stack gap="l">
        <PageHeader title="Saved papers" />
        <EmptyState title="No papers saved yet" />
      </Stack>
    </Page>,
  )
  await expect
    .element(page.getByRole("heading", { name: "Saved papers", exact: true }))
    .toBeVisible()
  await expect
    .element(
      page.getByRole("heading", { name: "No papers saved yet", exact: true }),
    )
    .toBeVisible()
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(321)
})
