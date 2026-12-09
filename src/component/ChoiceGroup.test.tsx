import { ChoiceGroup } from "@/design-system/components/ChoiceGroup"
import { expect, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

const orders = [
  { key: "recommended", label: "For you" },
  { key: "latest", label: "Latest" },
  { key: "citations", label: "Most cited", count: 3 },
] as const

test("exactly the chosen key is pressed, and only a new choice reports", async () => {
  const onChange = vi.fn()
  await render(
    <ChoiceGroup
      label="Order"
      layout="segmented"
      value="latest"
      items={orders}
      onChange={onChange}
    />,
  )

  const group = page.getByRole("group", { name: "Order" })
  await expect
    .element(group.getByRole("button", { name: "Latest" }))
    .toHaveAttribute("aria-pressed", "true")
  expect(
    group
      .getByRole("button")
      .elements()
      .filter((button) => button.getAttribute("aria-pressed") === "true"),
  )
    .toHaveLength(1)

  // Choosing what is already chosen must not reload an edition.
  await group.getByRole("button", { name: "Latest" }).click()
  expect(onChange).not.toHaveBeenCalled()

  await group.getByRole("button", { name: "Most cited 3" }).click()
  expect(onChange).toHaveBeenCalledExactlyOnceWith("citations")
})
