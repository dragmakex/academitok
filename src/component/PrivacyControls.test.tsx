import { PrivacyPage } from "@/routes/-privacy/privacy"
import "@/styles.css"
import { expect, test } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

test("prints only back while keeping the front-page destination accessible", async () => {
  await render(<PrivacyPage />)

  const back = page.getByRole("link", {
    name: "Back to front page",
    exact: true,
  })
  await expect.element(back).toBeVisible()
  await expect.element(back).toHaveAttribute("href", "/")
  expect(back.element().textContent).toBe("back")
})

test("renders the email action with the back link's quiet text-action style", async () => {
  await render(<PrivacyPage />)

  const email = page.getByRole("button", {
    name: "Write an e-mail",
    exact: true,
  })
  await expect.element(email).toBeVisible()
  const back = document.querySelector<HTMLAnchorElement>("header a[href='/']")
  if (back === null) {
    throw new Error("The shared back navigation did not render")
  }
  const properties = [
    "backgroundColor",
    "borderTopColor",
    "paddingRight",
    "textDecorationLine",
  ] as const
  const appearance = (element: Element) => {
    const style = getComputedStyle(element)
    return properties.map((property) => style[property])
  }
  await expect.poll(() => appearance(back)).toEqual([
    "rgba(0, 0, 0, 0)",
    "rgba(0, 0, 0, 0)",
    "0px",
    "underline",
  ])
  expect(appearance(email.element())).toEqual(appearance(back))
})
