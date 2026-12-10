import { PaperSlide } from "@/design-system/components/PaperSlide"
import { MotionProvider } from "@/design-system/foundation/MotionProvider"
import "@/styles.css"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

const actions = {
  onLike: vi.fn(),
  onDoubleTap: vi.fn(),
  onBookmark: vi.fn(),
  onShare: vi.fn(),
  onHide: vi.fn(),
  onOpenSite: vi.fn(),
  onPrevious: vi.fn(),
  onNext: vi.fn(),
  onTag: vi.fn(),
}

test("compact clipping renders a list row with an unsave action", async () => {
  const onUnsave = vi.fn()
  await render(
    <PaperSlide
      variant="compact"
      id="paper-2"
      title="Saved Clipping"
      authors="Ada Lovelace"
      venue="Journal of Kept Papers"
      year={2026}
      abstract="A kept abstract supplied by the metadata source."
      accessLabel="Open access"
      siteLabel="OpenAlex"
      citations={9}
      readMinutes={3}
      topics={["AI"]}
      tags={[]}
      externalUrl="https://example.com/saved"
      onUnsave={onUnsave}
    />,
  )

  await expect
    .element(page.getByRole("heading", { name: "Saved Clipping" }))
    .toBeVisible()
  await expect
    .element(page.getByText(/Journal of Kept Papers/))
    .toBeVisible()

  await page
    .getByRole("button", { name: "Remove Saved Clipping from saved" })
    .click()
  expect(onUnsave).toHaveBeenCalledOnce()
})

test("a compact clipping's headline is the one link, and it goes to the source", () => {
  const html = renderToStaticMarkup(
    <PaperSlide
      variant="compact"
      id="10.1000/a b"
      title="Saved Clipping"
      authors="Ada Lovelace"
      venue="Journal of Kept Papers"
      year={2026}
      abstract="A kept abstract supplied by the metadata source."
      accessLabel="Open access"
      siteLabel="OpenAlex"
      citations={9}
      readMinutes={3}
      topics={["AI"]}
      tags={[]}
      externalUrl="https://example.com/saved"
      onUnsave={() => {}}
    />,
  )

  expect(html).toContain("href=\"https://example.com/saved\"")
  expect(html).toContain("rel=\"noopener noreferrer\"")
  expect(html).toContain("3 min abstract")
  expect(html).toContain(">Saved Clipping</a>")
  expect(html.match(/<a /g)).toHaveLength(1)
  expect(html).not.toContain("/paper/")
  expect(html).not.toContain("Source")
  expect(html).toContain(">Remove</button>")
})

test("a saved row prints its venue by name and its tags", () => {
  const html = renderToStaticMarkup(
    <PaperSlide
      variant="compact"
      id="paper-3"
      title="Trending Clipping"
      authors="Ada Lovelace"
      venue="Nature"
      year={2026}
      abstract="A trending abstract supplied by the metadata source."
      accessLabel="Open access"
      siteLabel="OpenAlex"
      citations={900}
      readMinutes={3}
      topics={["AI"]}
      tags={["reasoning", "verification"]}
      externalUrl="https://doi.org/10.1000/trending"
      onUnsave={() => {}}
    />,
  )

  expect(html).toContain("Nature · 2026")
  expect(html).not.toContain("Established journal")
  expect(html).toContain(">reasoning</span>")
  expect(html).toContain(">verification</span>")
  // The shelf prints tags; only the deck narrows by them.
  expect(html).not.toContain("Show papers tagged")
})

test("the deck slide is one paper, one screen, one way out", async () => {
  const html = renderToStaticMarkup(
    <PaperSlide
      id="paper-1"
      title="Transparent Scientific Discovery"
      byline="Ada Lovelace and Charles Babbage · 2026"
      venue="arXiv"
      abstract="A real abstract supplied by the metadata source."
      citations={42}
      readMinutes={6}
      topics={["AI"]}
      tags={[]}
      liked={false}
      bookmarked={true}
      externalUrl="https://example.com/paper"
      actions={actions}
      position={2}
      total={10}
      skeleton={false}
    />,
  )

  // Essentials only: topic, citation count, reading estimate, headline,
  // byline, abstract.
  expect(html).toContain("AI")
  expect(html).toContain("42 citations")
  expect(html).toContain("6 min read")
  expect(html).toContain("Transparent Scientific Discovery")
  expect(html).toContain("Ada Lovelace and Charles Babbage · 2026")
  expect(html).toContain("A real abstract supplied by the metadata source.")

  // "Read the paper", in the action bar, is the one way out; the sheet itself
  // is not a link, so a tap on the abstract never leaves the deck.
  expect(html).toContain("href=\"https://example.com/paper\"")
  expect(html).toContain("rel=\"noopener noreferrer\"")
  expect(html.match(/href="https:\/\//g)).toHaveLength(1)
  expect(html).toContain("aria-label=\"Read the paper\"")
  // A glyph in the bar, not a line of text under the abstract.
  expect(html).not.toContain("Read the paper →")
  expect(html).toContain(">arXiv</p>")

  // Every piece of furniture the redesign removed stays removed.
  for (
    const dropped of [
      "Why this",
      "Also in this edition",
      "Also kept by",
      "Also liked by",
      "Metadata only",
      "Evening edition",
      "The record",
      "OpenAlex",
      "Established journal",
      "Tags",
    ]
  ) {
    expect(html).not.toContain(dropped)
  }
})

test("the deck slide names its journal plainly and prints its tags as pills", () => {
  const html = renderToStaticMarkup(
    <PaperSlide
      id="paper-1"
      title="Transparent Scientific Discovery"
      byline="Ada Lovelace, Charles Babbage et al. · 2026"
      venue="Nature"
      abstract="A real abstract supplied by the metadata source."
      citations={42}
      readMinutes={6}
      topics={["AI"]}
      tags={["Health", "clinical triage"]}
      liked={false}
      bookmarked={false}
      externalUrl="https://doi.org/10.1000/paper"
      actions={actions}
      position={2}
      total={10}
      skeleton={false}
    />,
  )

  expect(html).toContain(">Nature</p>")
  expect(html).not.toContain("Established journal")
  expect(html).toContain("aria-label=\"Tags\"")
  expect(html).toContain("aria-label=\"Show papers tagged Health\"")
  expect(html).toContain(">clinical triage</span>")
  // Tags are buttons inside the sheet: still one way out.
  expect(html.match(/href="https:\/\//g)).toHaveLength(1)
})

test("a clipping without a source link offers no way out", () => {
  const html = renderToStaticMarkup(
    <PaperSlide
      id="paper-1"
      title="Transparent Scientific Discovery"
      byline="Ada Lovelace · 2026"
      venue="arXiv"
      abstract="A real abstract supplied by the metadata source."
      citations={42}
      readMinutes={6}
      topics={["AI"]}
      tags={[]}
      liked={false}
      bookmarked={false}
      externalUrl={undefined}
      actions={actions}
      position={2}
      total={10}
      skeleton={false}
    />,
  )

  expect(html).not.toContain("Read the paper")
  expect(html).not.toContain("href=")
})

test("the deck slide toggles like and save without leaving the page", async () => {
  await render(
    <PaperSlide
      id="paper-1"
      title="Transparent Scientific Discovery"
      byline="Ada Lovelace and Charles Babbage · 2026"
      venue="arXiv"
      abstract="A real abstract supplied by the metadata source."
      citations={42}
      readMinutes={6}
      topics={["AI"]}
      tags={[]}
      liked={false}
      bookmarked={true}
      externalUrl="https://example.com/paper"
      actions={actions}
      position={2}
      total={10}
      skeleton={false}
    />,
  )

  await expect
    .element(page.getByRole("heading", {
      name: "Transparent Scientific Discovery",
    }))
    .toBeVisible()
  await expect
    .element(page.getByRole("button", { name: "Like paper" }))
    .toHaveAttribute("aria-pressed", "false")
  await expect
    .element(page.getByRole("button", { name: "Remove saved paper" }))
    .toHaveAttribute("aria-pressed", "true")
  await expect
    .element(page.getByRole("link", { name: "Read the paper" }))
    .toHaveAttribute("rel", "noopener noreferrer")
})

test("the slide keeps sharing and navigation inside the reading column", async () => {
  await render(
    <PaperSlide
      id="paper-1"
      title="Transparent Scientific Discovery"
      byline="Ada Lovelace and Charles Babbage · 2026"
      venue="arXiv"
      abstract="A real abstract supplied by the metadata source."
      citations={42}
      readMinutes={6}
      topics={["AI"]}
      tags={[]}
      liked={false}
      bookmarked={false}
      externalUrl="https://example.com/paper"
      actions={actions}
      position={2}
      total={10}
      skeleton={false}
    />,
  )

  await page.getByRole("button", { name: "Share paper" }).click()
  expect(actions.onShare).toHaveBeenCalledOnce()

  await page.getByRole("button", { name: "Next paper" }).click()
  expect(actions.onNext).toHaveBeenCalledOnce()
  expect(document.querySelector("article footer")).toBeNull()
})

/**
 * Renders a deck slide with fresh handlers for one gesture test.
 * @returns The handlers the slide was given.
 */
const renderDeckSlide = async () => {
  const handlers = {
    ...actions,
    onDoubleTap: vi.fn(),
    onLike: vi.fn(),
    onOpenSite: vi.fn(),
    onTag: vi.fn(),
  }
  await render(
    <PaperSlide
      id="paper-1"
      title="Transparent Scientific Discovery"
      byline="Ada Lovelace · 2026"
      venue="Nature"
      abstract="A real abstract supplied by the metadata source."
      citations={42}
      readMinutes={6}
      topics={["AI"]}
      tags={["clinical triage"]}
      liked={false}
      bookmarked={false}
      externalUrl="https://example.com/paper"
      actions={handlers}
      position={1}
      total={10}
      skeleton={false}
    />,
  )
  return handlers
}

/**
 * Dispatches one finger's touch at a point on an element.
 * @param target - Element the finger lands on.
 * @param type - Touch phase.
 * @param x - Viewport x.
 * @param y - Viewport y.
 */
const touch = (
  target: Element,
  type: "touchstart" | "touchend",
  x: number,
  y: number,
) => {
  // Desktop WebKit/Firefox expose touch event data without a Touch constructor.
  // These handler tests need the payload, not a platform-specific constructor.
  const point = { identifier: 1, target, clientX: x, clientY: y }
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperties(event, {
    touches: { value: type === "touchstart" ? [point] : [] },
    changedTouches: { value: [point] },
  })
  target.dispatchEvent(event)
}

test("a double click on the sheet likes, a double click on a control does not", async () => {
  const handlers = await renderDeckSlide()

  await page
    .getByText("A real abstract supplied by the metadata source.")
    .dblClick()
  expect(handlers.onDoubleTap).toHaveBeenCalledOnce()

  await page.getByRole("button", { name: "Share paper" }).dblClick()
  expect(handlers.onDoubleTap).toHaveBeenCalledOnce()
})

test("a tag pressed on the sheet narrows the deck to it", async () => {
  const handlers = await renderDeckSlide()

  await page
    .getByRole("button", { name: "Show papers tagged clinical triage" })
    .click()
  expect(handlers.onTag).toHaveBeenCalledExactlyOnceWith("clinical triage")
})

test("a swipe to the left opens the source; a vertical drag does not", async () => {
  const opened = vi.spyOn(window, "open").mockReturnValue(null)
  const handlers = await renderDeckSlide()
  const sheet = page
    .getByText("A real abstract supplied by the metadata source.")
    .element()

  touch(sheet, "touchstart", 300, 300)
  touch(sheet, "touchend", 300, 120)
  expect(opened).not.toHaveBeenCalled()

  touch(sheet, "touchstart", 300, 300)
  touch(sheet, "touchend", 180, 290)
  expect(opened).toHaveBeenCalledExactlyOnceWith(
    "https://example.com/paper",
    "_blank",
    "noopener,noreferrer",
  )
  expect(handlers.onOpenSite).toHaveBeenCalledOnce()
  opened.mockRestore()
})

test("two quick taps on the sheet like; two slow taps do not", async () => {
  const handlers = await renderDeckSlide()
  const sheet = page
    .getByText("A real abstract supplied by the metadata source.")
    .element()

  touch(sheet, "touchstart", 200, 200)
  touch(sheet, "touchend", 200, 200)
  await new Promise((resolve) => setTimeout(resolve, 400))
  touch(sheet, "touchstart", 200, 200)
  touch(sheet, "touchend", 200, 200)
  expect(handlers.onDoubleTap).not.toHaveBeenCalled()

  touch(sheet, "touchstart", 200, 200)
  touch(sheet, "touchend", 202, 201)
  expect(handlers.onDoubleTap).toHaveBeenCalledOnce()
})

test("the first-visit hint says how to open the paper and takes no press", async () => {
  const slide = (openHint: boolean, externalUrl: string | undefined) => (
    <MotionProvider>
      <PaperSlide
        id="paper-1"
        title="Transparent Scientific Discovery"
        byline="Ada Lovelace · 2026"
        venue="Nature"
        abstract="A real abstract supplied by the metadata source."
        citations={42}
        readMinutes={6}
        topics={["AI"]}
        tags={["clinical triage"]}
        liked={false}
        bookmarked={false}
        externalUrl={externalUrl}
        actions={actions}
        position={1}
        total={10}
        skeleton={false}
        openHint={openHint}
      />
    </MotionProvider>
  )
  const screen = await render(slide(true, "https://example.com/paper"))
  const hint = page.getByRole("note")
  await expect.element(hint).toHaveTextContent("Swipe left to read the paper")
  // It lies over the sheet without taking a tap from what is under it.
  expect(getComputedStyle(hint.element()).pointerEvents).toBe("none")

  // Dismissed, it leaves; and a paper with no source to open never prints it.
  await screen.rerender(slide(false, "https://example.com/paper"))
  await expect.poll(() => page.getByRole("note").elements()).toHaveLength(0)
  await screen.rerender(slide(true, undefined))
  expect(page.getByRole("note").elements()).toHaveLength(0)
})
