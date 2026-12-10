import { FeedDeck } from "@/design-system/components/FeedDeck"
// Real tokens and utilities: the opener test measures layout.
import "@/styles.css"
import { expect, onTestFinished, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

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
