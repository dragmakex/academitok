import type { FeedItem } from "@/api/paper-schema"
import { curatedPapers } from "@/data/papers"
import { OnboardingPicks } from "@/routes/-index/app"
import "@/styles.css"
import * as EffectArray from "effect/Array"
import { expect, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

const candidates: ReadonlyArray<FeedItem> = curatedPapers.map((paper) => ({
  paper,
  score: 0,
  accessible: true,
  liked: false,
  bookmarked: false,
  hidden: false,
  exploration: false,
  again: false,
}))

test("onboarding collects five swipe pages and prints undecided papers as skips", async () => {
  const onSubmit = vi.fn()
  await render(
    <OnboardingPicks candidates={candidates} onSubmit={onSubmit} />,
  )

  // Fewer than three keeps leaves the first page: the algorithm needs a seed.
  await page
    .getByRole("button", { name: `Keep ${candidates[0]!.paper.title}` })
    .click()
  await expect
    .element(page.getByRole("button", { name: "Next" }).nth(0))
    .toBeDisabled()

  // Three keeps on page one unlock the walk; two more on page two reach five.
  await page
    .getByRole("button", { name: `Keep ${candidates[0]!.paper.title}` })
    .click()
  for (const candidate of candidates.slice(1, 5)) {
    await page
      .getByRole("button", { name: `Keep ${candidate.paper.title}` })
      .click()
  }
  await page
    .getByRole("button", { name: "Next" })
    .nth(0)
    .click()
  await page
    .getByRole("button", { name: "Next" })
    .nth(1)
    .click()
  await page
    .getByRole("button", { name: "Next" })
    .nth(2)
    .click()
  await page
    .getByRole("button", { name: "Next" })
    .nth(3)
    .click()

  // Print edition works without a magic link: the cookie already carries identity.
  await page.getByRole("button", { name: "Print edition" }).click()

  expect(onSubmit).toHaveBeenCalledWith({
    keptPaperIds: candidates.slice(0, 5).map((item) => item.paper.id),
    rejectedPaperIds: candidates.slice(5).map((item) => item.paper.id),
    skipped: false,
  })
})

test("onboarding keeps phone pages full-height and horizontally separated", async () => {
  await page.viewport(430, 902)
  try {
    await render(
      <OnboardingPicks candidates={candidates} onSubmit={vi.fn()} />,
    )

    const feed = page
      .getByRole("region", { name: "Academic paper feed" })
      .element()
    const state = feed.querySelector("section")
    const pager = state?.firstElementChild
    if (!(pager instanceof HTMLDivElement)) {
      throw new Error("Onboarding pager was not rendered")
    }
    const [first, second] = EffectArray.fromIterable(pager.children)
    if (!(first instanceof HTMLDivElement) || second === undefined) {
      throw new Error("Onboarding pages were not rendered")
    }
    const firstContent = first.firstElementChild
    if (!(firstContent instanceof HTMLElement)) {
      throw new Error("Onboarding page content was not rendered")
    }

    const firstBox = first.getBoundingClientRect()
    const secondBox = second.getBoundingClientRect()
    expect(secondBox.y).toBeCloseTo(firstBox.y)
    expect(secondBox.x).toBeCloseTo(firstBox.right)
    expect(firstContent.getBoundingClientRect().height).toBeCloseTo(
      first.clientHeight,
    )
    expect(pager.scrollTop).toBe(0)
    expect(
      page
        .getByRole("button", { name: "Next" })
        .nth(0)
        .element()
        .getBoundingClientRect()
        .bottom,
    )
      .toBeLessThanOrEqual(firstBox.bottom + 1)
  } finally {
    await page.viewport(1280, 720)
  }
})

test("onboarding pick boxes are padded and align 44px Keep/Skip stamps across screen sizes", async () => {
  await page.viewport(1280, 800)
  try {
    await render(
      <OnboardingPicks candidates={candidates} onSubmit={vi.fn()} />,
    )

    const firstKeep = page
      .getByRole("button", { name: `Keep ${candidates[0]!.paper.title}` })
      .element()
    const secondKeep = page
      .getByRole("button", { name: `Keep ${candidates[1]!.paper.title}` })
      .element()
    const firstSkip = page
      .getByRole("button", { name: `Skip ${candidates[0]!.paper.title}` })
      .element()
    const firstCard = firstKeep.closest("article")
    if (!(firstCard instanceof HTMLElement)) {
      throw new Error("Pick card article was not rendered")
    }

    const cardBox = firstCard.getBoundingClientRect()
    const keep1Box = firstKeep.getBoundingClientRect()
    const keep2Box = secondKeep.getBoundingClientRect()
    const skip1Box = firstSkip.getBoundingClientRect()

    // Interior padding keeps content well inside the frame on all sides.
    const heading = firstCard.querySelector("h3")
    if (!(heading instanceof HTMLElement)) {
      throw new Error("Pick heading was not rendered")
    }
    expect(heading.getBoundingClientRect().left - cardBox.left)
      .toBeGreaterThanOrEqual(16)
    expect(cardBox.right - skip1Box.right).toBeGreaterThanOrEqual(16)

    // Apple HIG 44px touch targets and razor-sharp vertical column alignment.
    expect(keep1Box.height).toBeGreaterThanOrEqual(44)
    expect(skip1Box.height).toBeGreaterThanOrEqual(44)
    expect(keep1Box.x).toBeCloseTo(keep2Box.x, 0)
    expect(keep1Box.width).toBeCloseTo(skip1Box.width, 0)

    // Mobile stacks 50/50 full-width buttons aligned across cards.
    await page.viewport(390, 844)
    const mKeep1 = firstKeep.getBoundingClientRect()
    const mSkip1 = firstSkip.getBoundingClientRect()
    const mCard = firstCard.getBoundingClientRect()
    expect(mKeep1.height).toBeGreaterThanOrEqual(44)
    expect(mKeep1.y).toBeCloseTo(mSkip1.y, 0)
    expect(mKeep1.width).toBeCloseTo(mSkip1.width, 0)
    expect(mKeep1.left - mCard.left).toBeGreaterThanOrEqual(14)
    expect(mCard.right - mSkip1.right).toBeGreaterThanOrEqual(14)
  } finally {
    await page.viewport(1280, 720)
  }
})
