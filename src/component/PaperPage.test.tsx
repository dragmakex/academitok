import { PaperPage } from "@/design-system/components/PaperPage"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

test("renders the clipping and its record", async () => {
  await render(
    <PaperPage
      abstract="A full abstract supplied by the metadata source."
      accessLabel="Open access"
      authors={["Ada Lovelace"]}
      citations={12}
      externalUrl="https://example.com/notes"
      hiddenByReaders={2}
      likedByReaders={2}
      openedByReaders={2}
      readMinutes={6}
      savedByReaders={2}
      siteLabel="OpenAlex"
      tags={[]}
      title="Notes on the Analytical Engine"
      topics={["Computer Science"]}
      venue="Scientific Memoirs"
      year={1843}
    />,
  )

  await expect
    .element(
      page.getByRole("heading", { name: "Notes on the Analytical Engine" }),
    )
    .toBeVisible()
  await expect.element(page.getByText("Topics", { exact: true })).toBeVisible()
  await expect
    .element(page.getByText("Saved by", { exact: true }))
    .toBeVisible()
  await expect
    .element(page.getByRole("link", { name: "Read the paper" }))
    .toHaveAttribute("href", "https://example.com/notes")
})

const markupFor = (
  savedByReaders: number,
  openedByReaders = 0,
  likedByReaders = 0,
  hiddenByReaders = 0,
) =>
  renderToStaticMarkup(
    <PaperPage
      abstract="A full abstract supplied by the metadata source."
      accessLabel="Open access"
      authors={["Ada Lovelace"]}
      citations={12}
      externalUrl="https://example.com/notes"
      hiddenByReaders={hiddenByReaders}
      likedByReaders={likedByReaders}
      openedByReaders={openedByReaders}
      readMinutes={6}
      savedByReaders={savedByReaders}
      siteLabel="OpenAlex"
      tags={[]}
      title="Notes on the Analytical Engine"
      topics={["Computer Science"]}
      venue="Scientific Memoirs"
      year={1843}
    />,
  )

test("prints who filed the clipping", () => {
  const markup = markupFor(3)

  expect(markup).toContain("Saved by")
  expect(markup).toContain("3 readers")
})

test("omits the filing fact when nobody filed it", () => {
  expect(markupFor(0)).not.toContain("Saved by")
})

test("prints who opened the clipping's source", () => {
  const markup = markupFor(0, 3)

  expect(markup).toContain("Opened by")
  expect(markup).toContain("3 readers")
})

test("omits the open-source fact when nobody opened it", () => {
  expect(markupFor(0, 0)).not.toContain("Opened by")
})

test("prints who liked the clipping", () => {
  const markup = markupFor(0, 0, 3)

  expect(markup).toContain("Liked by")
  expect(markup).toContain("3 readers")
})

test("omits the like fact when nobody liked it", () => {
  expect(markupFor(0, 0, 0)).not.toContain("Liked by")
})

test("prints who hid the clipping", () => {
  const markup = markupFor(0, 0, 0, 3)

  expect(markup).toContain("Hidden by")
  expect(markup).toContain("3 readers")
})

test("omits the hide fact when nobody hid it", () => {
  expect(markupFor(0, 0, 0, 0)).not.toContain("Hidden by")
})

test("names the reading time as the abstract's", () => {
  const markup = markupFor(0)

  expect(markup).toContain("Abstract read time")
  expect(markup).toContain("6 min")
})
