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

test("on a phone the desk opener is part of the nameplate band", async () => {
  await page.viewport(390, 844)
  onTestFinished(() => page.viewport(1280, 720))
  const onToggle = vi.fn()
  await render(
    <FeedDeck menu={{ open: false, onToggle }}>
      <article>
        Current paper
      </article>
    </FeedDeck>,
  )

  const opener = page.getByRole("button", { name: "Open filters" })
  await opener.click()
  expect(onToggle).toHaveBeenCalledOnce()

  const header = document.querySelector("header")
  const band = header?.getBoundingClientRect()
  const button = opener.element().getBoundingClientRect()
  const wordmark = header?.querySelector("a")?.getBoundingClientRect()
  if (band === undefined || wordmark === undefined) {
    throw new Error("missing nameplate")
  }

  // Inside the band: never over the rule or the sheet below it.
  expect(button.top).toBeGreaterThanOrEqual(band.top)
  expect(button.bottom).toBeLessThanOrEqual(band.bottom)
  // Beside the wordmark, not on top of it, and the wordmark stays centred.
  expect(button.right).toBeLessThanOrEqual(wordmark.left)
  expect(Math.abs((wordmark.left + wordmark.right) / 2 - 195)).toBeLessThan(1)
})
