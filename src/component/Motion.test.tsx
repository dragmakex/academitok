import { Dialog } from "@/design-system/components/Dialog"
import { EdgeDrawer } from "@/design-system/components/EdgeDrawer"
import { FeedDeck } from "@/design-system/components/FeedDeck"
import { PaperSlide } from "@/design-system/components/PaperSlide"
import { MotionProvider } from "@/design-system/foundation/MotionProvider"
import "@/styles.css"
import { useState } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

/**
 * A sheet whose opener stays mounted while its exit plays, as the real deck does.
 * @returns The opener and its sheet.
 */
function SheetHarness() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>
        Open sheet
      </button>
      <Dialog
        open={open}
        title="Test sheet"
        closeLabel="Close"
        onClose={() => setOpen(false)}
      >
        <input aria-label="Address" />
      </Dialog>
    </>
  )
}

/**
 * The actual nameplate opener and its independently mounted drawer.
 * @returns Drawer and its opener.
 */
function DeskHarness() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <EdgeDrawer
        open={open}
        title="Reading desk"
        onOpenChange={setOpen}
      >
        <button>
          Desk action
        </button>
      </EdgeDrawer>
      <FeedDeck
        menu={{ open, onToggle: () => setOpen((current) => !current) }}
      >
        <div />
      </FeedDeck>
    </>
  )
}

test("the nameplate drawer can reopen while its exit is playing", async () => {
  await render(<DeskHarness />)
  const opener = page.getByRole("button", {
    name: /^(?:Open|Close) the reading desk$/,
    includeHidden: true,
  })
  for (let cycle = 0; cycle < 4; cycle += 1) {
    await page.getByRole("button", { name: "Open the reading desk" }).click()
    await expect
      .element(page.getByRole("dialog", { name: "Reading desk" }))
      .toBeVisible()
    await expect.element(opener).toHaveAttribute("aria-expanded", "true")
    await page.getByRole("button", { name: "Close", exact: true }).click()
    await opener.click()
    await expect
      .element(page.getByRole("dialog", { name: "Reading desk" }))
      .toBeVisible()
    await expect.element(opener).toHaveAttribute("aria-expanded", "true")
    await page.getByRole("button", { name: "Close", exact: true }).click()
    await expect
      .poll(() => document.querySelector("[role='dialog']"))
      .toBeNull()
  }
})

const actions = {
  onLike: vi.fn(),
  onDoubleTap: vi.fn(() => true),
  onBookmark: vi.fn(),
  onShare: vi.fn(),
  onHide: vi.fn(),
  onOpenSite: vi.fn(),
  onPrevious: vi.fn(),
  onNext: vi.fn(),
  onTag: vi.fn(),
}

const clipping = (
  <PaperSlide
    id="motion-paper"
    title="A visible first clipping"
    byline="Ada Lovelace · 2026"
    abstract="The server prints this text before any animation engine is downloaded."
    venue="Research Letters"
    citations={3}
    readMinutes={1}
    topics={["Computer Science"]}
    tags={[]}
    externalUrl="https://example.com/paper"
    liked={false}
    bookmarked={false}
    position={1}
    total={1}
    skeleton={false}
    actions={actions}
  />
)

test("closing a sheet restores focus and removes its controls from accessibility while it exits", async () => {
  await render(<SheetHarness />)
  await page.getByRole("button", { name: "Open sheet" }).click()
  await expect
    .element(page.getByRole("dialog", { name: "Test sheet" }))
    .toBeVisible()
  await page.getByRole("button", { name: "Close", exact: true }).click()
  await expect
    .poll(() => page.getByRole("dialog", { name: "Test sheet" }).elements())
    .toHaveLength(0)
  await expect
    .element(page.getByRole("button", { name: "Open sheet" }))
    .toHaveFocus()
  await expect
    .poll(() => document.querySelector("[role=\"dialog\"]"))
    .toBeNull()
})

test("a sheet can reopen while its exit is still playing", async () => {
  await render(<SheetHarness />)
  await page.getByRole("button", { name: "Open sheet" }).click()
  await page.getByRole("button", { name: "Close", exact: true }).click()
  await page.getByRole("button", { name: "Open sheet" }).click()
  await expect
    .element(page.getByRole("dialog", { name: "Test sheet" }))
    .toBeVisible()
  await page.getByRole("textbox", { name: "Address" }).fill(
    "reader@example.com",
  )
  await expect
    .element(page.getByRole("textbox", { name: "Address" }))
    .toHaveValue("reader@example.com")
  await page.getByRole("button", { name: "Close", exact: true }).click()
  await expect
    .poll(() => document.querySelector("[role=\"dialog\"]"))
    .toBeNull()
})

test("unselected like and save controls print red and blue", async () => {
  await render(clipping)
  const like = page.getByRole("button", { name: "Like paper" }).element()
  const save = page.getByRole("button", { name: "Save paper" }).element()
  await expect.poll(() => getComputedStyle(like).color).toBe(
    "rgb(200, 16, 46)",
  )
  await expect.poll(() => getComputedStyle(save).color).toBe(
    "rgb(29, 78, 216)",
  )
})

test("the server prints the first clipping without hiding it behind hydration", () => {
  const html = renderToStaticMarkup(
    <FeedDeck>
      {clipping}
    </FeedDeck>,
  )
  expect(html).toContain("A visible first clipping")
  expect(html).toContain("The server prints this text")
  expect(html).not.toMatch(/opacity:\s*0(?:[;"\s]|$)/)
  expect(html).not.toMatch(/transform:[^;" ]*(?:translate|scale)/)
})

test("a double click prints a temporary heart only if the like was accepted", async () => {
  actions.onDoubleTap.mockReturnValue(true)
  const screen = await render(
    <MotionProvider>
      {clipping}
    </MotionProvider>,
  )
  const article = page.getByRole("article", {
    name: "A visible first clipping",
  })
  const element = article.element()
  element.dispatchEvent(
    new MouseEvent("dblclick", { bubbles: true, clientX: 120, clientY: 180 }),
  )
  await expect
    .poll(() => element.querySelectorAll("span.text-ink-red").length)
    .toBe(1)
  await expect
    .poll(() => element.querySelectorAll("span.text-ink-red").length)
    .toBe(0)
  actions.onDoubleTap.mockReturnValue(false)
  element.dispatchEvent(
    new MouseEvent("dblclick", { bubbles: true, clientX: 120, clientY: 180 }),
  )
  expect(element.querySelectorAll("span.text-ink-red")).toHaveLength(0)
  await screen.unmount()
})
