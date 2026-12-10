import { Notice } from "@/design-system/components/Notice"
import { expect, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

test("announces the label and offers its single action", async () => {
  const onAction = vi.fn()
  await render(
    <Notice label="Hidden" action={{ label: "Undo", onAction }} />,
  )

  await expect
    .element(page.getByRole("status"))
    .toHaveTextContent("Hidden")

  await page.getByRole("button", { name: "Undo" }).click()
  expect(onAction).toHaveBeenCalledOnce()
})

test("renders no control when the notice carries no action", async () => {
  await render(<Notice label="Saved" />)

  await expect
    .element(page.getByRole("status"))
    .toHaveTextContent("Saved")
  expect(page.getByRole("button").elements()).toHaveLength(0)
})
