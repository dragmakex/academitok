import { FeedDeck } from "@/design-system/components/FeedDeck"
import { Page } from "@/design-system/components/Page"
import { PaperSlide } from "@/design-system/components/PaperSlide"
import { appHeightProperty } from "@/design-system/foundation/useAppHeight"
// Real tokens and utilities: the opener test measures layout.
import "@/styles.css"
import { expect, onTestFinished, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

const noop = () => {}

const longAbstract =
  "This article presents global cancer statistics by world region for the year 2022 based on updated estimates from the International Agency for Research on Cancer (IARC). There were close to 20 million new cases of cancer in the year 2022 (including nonmelanoma skin cancers [NMSCs]) alongside 9.7 million deaths from cancer (including NMSC). The estimates suggest that approximately one in five men or women develop cancer in a lifetime, whereas around one in nine men and one in 12 women die from it. Lung cancer was the most frequently diagnosed cancer in 2022, responsible for almost 2.5 million new cases, or one in eight cancers worldwide (12.4% of all cancers globally), followed by cancers of the female breast (11.6%), colorectum (9.6%), prostate (7.3%), and stomach (4.9%)."

const slide = (
  <PaperSlide
    id="paper-fit"
    title="Global cancer statistics 2022: GLOBOCAN estimates of incidence and mortality worldwide for 36 cancers in 185 countries"
    byline="Freddie Bray, Mathieu Laversanne et al. · 2024"
    venue="CA A Cancer Journal for Clinicians"
    abstract={longAbstract}
    citations={45189}
    readMinutes={2}
    topics={["Health"]}
    tags={["cancer incidence", "cancer mortality", "global cancer statistics"]}
    liked={false}
    bookmarked={false}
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
)

/** The paper's own actions, by the name a reader hears; the last is a link. */
const paperActions = [
  "Like paper",
  "Save paper",
  "Share paper",
  "Hide paper",
  "Read the paper",
] as const

/**
 * Asserts that everything a slide prints ends above a bottom edge and inside
 * the screen's width: the five actions whole, the headline whole, at least
 * one abstract line, and the pager wherever the bar has room for it.
 * @param bottom - The lowest visible CSS pixel.
 * @param at - Screen name for failure messages.
 */
const expectSlideAbove = (bottom: number, at: string) => {
  const bar = page.getByRole("group", { name: "Paper actions" }).element()
  // Read from the DOM: below 22.4rem the pager is not printed, so it has no role to find.
  const controls = [
    ...bar.querySelectorAll<HTMLElement>("button, a"),
    ...document.querySelectorAll<HTMLElement>(
      "[aria-label=\"Paper navigation\"] button",
    ),
  ]
    .filter((control) => control.getClientRects().length > 0)
  expect(controls, `pager at ${at}`)
    .toHaveLength(window.innerWidth < 358.4 ? 5 : 7)
  expect(
    controls.slice(0, 5).map((control) => control.getAttribute("aria-label")),
    `actions at ${at}`,
  )
    .toEqual(paperActions)
  for (const control of controls) {
    const name = control.getAttribute("aria-label")
    const box = control.getBoundingClientRect()
    expect(box.top, `${name} top at ${at}`).toBeGreaterThanOrEqual(0)
    expect(box.bottom, `${name} bottom at ${at}`)
      .toBeLessThanOrEqual(bottom + 1)
    expect(box.left, `${name} left at ${at}`).toBeGreaterThanOrEqual(0)
    expect(box.right, `${name} right at ${at}`)
      .toBeLessThanOrEqual(window.innerWidth)
  }
  // No two controls of the bar overlap, however narrow the screen. The pager's
  // two chevrons sit flush, so half a pixel covers a root size that is not whole.
  for (const [index, control] of controls.entries()) {
    const next = controls[index + 1]
    if (next !== undefined) {
      expect(control.getBoundingClientRect().right, `bar spacing at ${at}`)
        .toBeLessThanOrEqual(next.getBoundingClientRect().left + 0.5)
    }
  }
  // The rule sits under the actions: they belong to the paper above it.
  const rail = bar.parentElement?.parentElement
  if (rail === null || rail === undefined) {
    throw new Error("rail not rendered")
  }
  expect(getComputedStyle(rail).borderTopWidth).toBe("0px")
  expect(Number.parseFloat(getComputedStyle(rail).borderBottomWidth))
    .toBeGreaterThan(0)
  const headline = page.getByRole("heading", { level: 2 }).element()
  expect(headline.getBoundingClientRect().bottom, `headline at ${at}`)
    .toBeLessThanOrEqual(bottom)
  const text = [...document.querySelectorAll<HTMLElement>("article p > span")]
    .find((span) => span.textContent === longAbstract)
  const box = text?.parentElement
  if (text === undefined || box === null || box === undefined) {
    throw new Error("abstract not rendered")
  }
  expect(box.clientHeight, `abstract at ${at}`)
    .toBeGreaterThanOrEqual(
      Number.parseFloat(getComputedStyle(text).lineHeight),
    )
}

test("every part of a slide is on screen on phones, tablets, laptops and TVs", async () => {
  onTestFinished(() => page.viewport(1280, 720))
  await render(
    <Page fullBleed>
      <FeedDeck menu={{ open: false, onToggle: noop }}>
        {slide}
      </FeedDeck>
    </Page>,
  )
  for (
    const [name, width, height] of [
      ["Galaxy Fold, folded", 280, 653],
      ["iPhone SE (1st)", 320, 568],
      ["small Android", 360, 640],
      ["iPhone SE", 375, 667],
      ["iPhone 17", 402, 874],
      ["iPhone 17 in Safari with both bars", 402, 720],
      ["iPhone 17 Pro Max", 440, 956],
      ["iPhone 17 on its side", 874, 402],
      ["iPad mini", 744, 1133],
      ["iPad", 820, 1180],
      ["iPad on its side", 1180, 820],
      ["iPad Pro 13", 1032, 1376],
      ["laptop", 1366, 768],
      ["desktop", 1920, 1080],
      ["4K TV", 3840, 2160],
    ] as const
  ) {
    await page.viewport(width, height)
    const at = `${name} ${width}x${height}`
    await expect
      .poll(() =>
        document.querySelector("main")?.getBoundingClientRect().height
      )
      .toBe(height)
    expect(document.documentElement.scrollWidth, `overflow at ${at}`)
      .toBeLessThanOrEqual(width)
    expectSlideAbove(height, at)
  }
})

test("the deck ends where the browser stops showing the page, not where the layout ends", async () => {
  onTestFinished(() => page.viewport(1280, 720))
  onTestFinished(() => {
    document.documentElement.style.removeProperty(appHeightProperty)
  })
  await page.viewport(402, 874)
  // No `Page`, so nothing publishes the height: the deck falls back to the layout's.
  await render(
    <FeedDeck menu={{ open: false, onToggle: noop }}>
      {slide}
    </FeedDeck>,
  )
  const deck = page
    .getByRole("region", { name: "Academic paper feed" })
    .element()
  expect(deck.getBoundingClientRect().height).toBe(874)

  // A toolbar floating over the bottom 84px, as the visual viewport reports it.
  document.documentElement.style.setProperty(appHeightProperty, "790px")
  await expect.poll(() => deck.getBoundingClientRect().height).toBe(790)
  expectSlideAbove(790, "iPhone 17 under a floating toolbar")
})

test("a page publishes the visible height and takes it back when it leaves", async () => {
  onTestFinished(() => page.viewport(1280, 720))
  await page.viewport(402, 874)
  const screen = await render(
    <Page fullBleed>
      <FeedDeck>
        <article>
          Current paper
        </article>
      </FeedDeck>
    </Page>,
  )
  const published = () =>
    document.documentElement.style.getPropertyValue(appHeightProperty)
  await expect.poll(published).toBe(`${window.visualViewport?.height}px`)
  await page.viewport(360, 640)
  await expect.poll(published).toBe("640px")
  await screen.unmount()
  expect(published()).toBe("")
})

test("only the nameplate and the paper are readable on the newspaper field", async () => {
  await render(
    <FeedDeck>
      <article>
        Current paper
      </article>
    </FeedDeck>,
  )
  const deck = document.querySelector(
    "section[aria-label=\"Academic paper feed\"]",
  )
  expect(deck?.textContent).toBe("AcademiTokCurrent paper")
  expect(deck?.querySelector("footer")).toBeNull()
})

test("an edition other than the front page is named once, under the nameplate", async () => {
  await render(
    <FeedDeck edition="Trending">
      <article>
        Current paper
      </article>
    </FeedDeck>,
  )
  const deck = document.querySelector(
    "section[aria-label=\"Academic paper feed\"]",
  )
  expect(deck?.querySelector("header")?.textContent).toBe(
    "AcademiTokTrending",
  )
  expect(deck?.textContent).toBe("AcademiTokTrendingCurrent paper")
})

test("the desk opener and the trailing control sit in the nameplate band at every width", async () => {
  onTestFinished(() => page.viewport(1280, 720))
  const onToggle = vi.fn()
  await render(
    <FeedDeck
      menu={{ open: false, onToggle }}
      trailing={
        <a href="/saved" aria-label="Saved papers">
          S
        </a>
      }
    >
      <article>
        Current paper
      </article>
    </FeedDeck>,
  )

  const opener = page.getByRole("button", { name: "Open the reading desk" })
  await opener.click()
  expect(onToggle).toHaveBeenCalledOnce()

  for (const [width, height] of [[390, 844], [1920, 1080]] as const) {
    await page.viewport(width, height)
    const header = document.querySelector("header")
    const band = header?.getBoundingClientRect()
    const button = opener.element().getBoundingClientRect()
    const wordmark = header?.querySelector("a")?.getBoundingClientRect()
    const trailing = page
      .getByRole("link", { name: "Saved papers" })
      .element()
      .getBoundingClientRect()
    if (header === null || band === undefined || wordmark === undefined) {
      throw new Error("missing nameplate")
    }
    expect(getComputedStyle(header).borderBottomWidth).toBe("0px")

    // Inside the band: nothing gets dropped into the sheet below it.
    expect(button.top).toBeGreaterThanOrEqual(band.top)
    expect(button.bottom).toBeLessThanOrEqual(band.bottom)
    // Either side of the wordmark, never on it, and the wordmark stays centred.
    expect(button.right).toBeLessThanOrEqual(wordmark.left)
    expect(trailing.left).toBeGreaterThanOrEqual(wordmark.right)
    expect(Math.abs((wordmark.left + wordmark.right) / 2 - width / 2))
      .toBeLessThan(1)
  }
})
