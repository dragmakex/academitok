import { SwipeCoach } from "@/design-system/components/SwipeCoach"
import "@/styles.css"
import { expect, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

/**
 * The veil the coach lays over the page.
 * @returns Its element.
 */
const veil = () => {
  const node = document.querySelector<HTMLElement>(
    "[aria-hidden=\"true\"][inert]",
  )
  if (node === null) {
    throw new Error("coach not rendered")
  }
  return node
}

test("the coach blurs the page and sweeps an arrow left, without a word", async () => {
  const onDone = vi.fn()
  await render(
    <>
      <button type="button">
        Under the veil
      </button>
      <SwipeCoach open onDone={onDone} />
    </>,
  )
  await expect
    .poll(() => veil().getAnimations({ subtree: true }).length)
    .toBeGreaterThan(0)

  const coach = veil()
  expect(coach.textContent).toBe("")
  expect(getComputedStyle(coach).backdropFilter).toContain("blur")
  // The fingertip sweeps: from the right of centre to the left of it.
  const sweeps = coach
    .getAnimations({ subtree: true })
    .filter((animation) => animation instanceof CSSAnimation)
  expect(sweeps.map((sweep) => sweep.animationName)).toEqual([
    "swipe",
    "swipe",
    "swipe",
  ])
  const fingertip = coach.querySelectorAll<HTMLElement>("svg").item(2)
  const at = (progress: number) => {
    for (const sweep of sweeps) {
      sweep.pause()
      sweep.currentTime = 350 + 1600 * progress
    }
    const box = fingertip.getBoundingClientRect()
    return box.left + box.width / 2
  }
  expect(at(0.15)).toBeGreaterThan(window.innerWidth / 2)
  expect(at(0.7)).toBeLessThan(window.innerWidth / 2)
  for (const sweep of sweeps) {
    sweep.play()
  }

  // It takes no press: what is under it is pressed, and the coach leaves.
  await page.getByRole("button", { name: "Under the veil" }).click()
  expect(onDone).toHaveBeenCalled()
})

test("the coach leaves by itself once the last sweep lifts", async () => {
  const onDone = vi.fn()
  await render(<SwipeCoach open onDone={onDone} />)
  await expect
    .poll(() => veil().getAnimations({ subtree: true }).length)
    .toBeGreaterThan(0)

  expect(onDone).not.toHaveBeenCalled()
  for (const sweep of veil().getAnimations({ subtree: true })) {
    if (sweep instanceof CSSAnimation) {
      sweep.finish()
    }
  }
  await expect.poll(() => onDone.mock.calls.length).toBeGreaterThan(0)
})

test("a closed coach prints nothing", async () => {
  await render(<SwipeCoach open={false} onDone={vi.fn()} />)
  expect(document.querySelector("[inert]")).toBeNull()
})
