import type { FeedItem } from "@/api/paper-schema"
import { curatedPapers } from "@/data/papers"
import { OnboardingPicks } from "@/routes/-index/app"
import "@/styles.css"
import { expect, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page, userEvent } from "vitest/browser"

const candidates: ReadonlyArray<FeedItem> = curatedPapers.slice(0, 15).map(
  (paper) => ({
    paper,
    score: 0,
    accessible: true,
    liked: false,
    bookmarked: false,
    hidden: false,
    exploration: false,
    again: false,
  }),
)

test("onboarding keeps all candidates in one scrollable list and unlocks Print edition at any 5 keeps", async () => {
  const onSubmit = vi.fn()
  await render(
    <OnboardingPicks candidates={candidates} onSubmit={onSubmit} />,
  )
  await page.getByRole("button", { name: "Continue" }).click()

  const printButton = page.getByRole("button", { name: "Print edition" })
  await expect.element(printButton).toBeDisabled()

  // Skipping early papers never blocks progress: keeping any 5 across the list unlocks Print edition.
  await page
    .getByRole("button", { name: `Skip ${candidates[0]!.paper.title}` })
    .click()
  await page
    .getByRole("button", { name: `Skip ${candidates[1]!.paper.title}` })
    .click()

  for (const candidate of candidates.slice(2, 6)) {
    await page
      .getByRole("button", { name: `Keep ${candidate.paper.title}` })
      .click()
  }
  await expect.element(printButton).toBeDisabled()

  await page
    .getByRole("button", { name: `Keep ${candidates[6]!.paper.title}` })
    .click()
  await expect.element(printButton).toBeEnabled()

  await printButton.click()

  expect(onSubmit).toHaveBeenCalledWith({
    keptPaperIds: candidates.slice(2, 7).map((item) => item.paper.id),
    rejectedPaperIds: [
      ...candidates.slice(0, 2),
      ...candidates.slice(7),
    ]
      .map((item) => item.paper.id),
    skipped: false,
  })
})

test("onboarding opens on the introduction and Escape hands over to the picks", async () => {
  await render(
    <OnboardingPicks candidates={candidates} onSubmit={vi.fn()} />,
  )

  const intro = page.getByRole("dialog", { name: "Welcome to AcademiTok" })
  await expect.element(intro).toBeVisible()
  await expect
    .element(page.getByRole("button", { name: "Continue" }))
    .toHaveFocus()

  await userEvent.keyboard("{Escape}")

  await expect.element(intro).not.toBeInTheDocument()
  const keep = page.getByRole("button", {
    name: `Keep ${candidates[0]!.paper.title}`,
  })
  await keep.click()
  await expect.element(keep).toHaveAttribute("aria-pressed", "true")
})

test("onboarding works across iPhone 5 (320x568), mobile, desktop, and 4K TV (3840x2160)", async () => {
  const viewports: ReadonlyArray<readonly [number, number]> = [
    [320, 568],
    [390, 844],
    [1280, 800],
    [3840, 2160],
  ]

  try {
    await render(
      <OnboardingPicks candidates={candidates} onSubmit={vi.fn()} />,
    )

    for (const [width, height] of viewports) {
      await page.viewport(width, height)

      // The introduction fits whole, its one action in reach, on every screen.
      const introBox = page
        .getByRole("dialog", { name: "Welcome to AcademiTok" })
        .element()
        .getBoundingClientRect()
      const continueBox = page
        .getByRole("button", { name: "Continue" })
        .element()
        .getBoundingClientRect()
      expect(introBox.top).toBeGreaterThanOrEqual(0)
      expect(introBox.right).toBeLessThanOrEqual(width + 1)
      expect(continueBox.bottom).toBeLessThanOrEqual(height + 1)
      expect(continueBox.height).toBeGreaterThanOrEqual(44)

      const list = document.querySelector("[aria-label=\"Candidate papers\"]")
      if (!(list instanceof HTMLElement)) {
        throw new Error("Scrollable candidate list was not rendered")
      }
      const printButton = page
        .getByRole("button", { name: "Print edition" })
        .element()
      const skipAllButton = page
        .getByRole("button", { name: "Skip this" })
        .element()
      const firstKeep = page
        .getByRole("button", { name: `Keep ${candidates[0]!.paper.title}` })
        .element()
      const firstSkip = page
        .getByRole("button", { name: `Skip ${candidates[0]!.paper.title}` })
        .element()
      const secondKeep = page
        .getByRole("button", { name: `Keep ${candidates[1]!.paper.title}` })
        .element()
      const firstCard = firstKeep.closest("article")
      if (!(firstCard instanceof HTMLElement)) {
        throw new Error("Pick card article was not rendered")
      }

      // Footer stays pinned inside the viewport with zero horizontal overflow.
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        width + 1,
      )
      expect(printButton.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        height + 1,
      )
      expect(skipAllButton.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        height + 1,
      )

      // List is contained and scrollable when all 15 picks exceed its height.
      expect(list.clientHeight).toBeGreaterThan(100)
      if (height <= 1080) {
        expect(list.scrollHeight).toBeGreaterThan(list.clientHeight)
      }

      // Interior padding + 44px Apple HIG targets + aligned buttons.
      const cardBox = firstCard.getBoundingClientRect()
      const keep1Box = firstKeep.getBoundingClientRect()
      const skip1Box = firstSkip.getBoundingClientRect()
      const keep2Box = secondKeep.getBoundingClientRect()
      const heading = firstCard.querySelector("h3")
      if (!(heading instanceof HTMLElement)) {
        throw new Error("Pick heading was not rendered")
      }
      expect(heading.getBoundingClientRect().left - cardBox.left)
        .toBeGreaterThanOrEqual(12)
      expect(cardBox.right - skip1Box.right).toBeGreaterThanOrEqual(12)
      expect(keep1Box.height).toBeGreaterThanOrEqual(44)
      expect(skip1Box.height).toBeGreaterThanOrEqual(44)
      expect(keep1Box.x).toBeCloseTo(keep2Box.x, 0)
      expect(keep1Box.width).toBeCloseTo(skip1Box.width, 0)
    }
  } finally {
    await page.viewport(1280, 720)
  }
})
