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
