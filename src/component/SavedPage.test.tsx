import { SavedPage } from "@/routes/-saved/saved"
import "@/styles.css"
import { expect, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

const store = vi.hoisted(() => ({
  saved: undefined as unknown,
  toggle: vi.fn(),
  react: vi.fn(),
}))

vi.mock("@effect/atom-react", () => ({
  useAtomValue: () => ({ _tag: "Success", value: store.saved }),
  useAtomSet: (atom: { readonly _tag: string }) =>
    atom._tag === "ReactToPaperAtom" ? store.react : store.toggle,
  useAtomRefresh: () => () => {},
}))

vi.mock("@/routes/-index/atoms", () => ({
  reactToPaperAtom: { _tag: "ReactToPaperAtom" },
  savedPageAtom: { _tag: "SavedPageAtom" },
  toggleSavedPaperAtom: { _tag: "ToggleSavedPaperAtom" },
}))

const clipping = {
  paper: {
    id: "paper-kept",
    title: "A Kept Paper",
    authors: ["Ada Lovelace"],
    venue: "Journal of Kept Papers",
    establishedJournal: false,
    year: 2026,
    summary: "A kept abstract supplied by the metadata source.",
    access: "open" as const,
    accessible: true,
    site: "OpenAlex",
    citations: 9,
    readMinutes: 3,
    topics: ["Computer Science" as const],
    tags: [],
    externalUrl: "https://example.com/kept",
  },
  exploration: false,
  again: false,
}

const savedPage = (items: ReadonlyArray<unknown>) => ({
  items,
  nextCursor: null,
  exploration: 0,
})

test("a saved row is its headline, and the headline opens the paper's own site", async () => {
  store.saved = savedPage([clipping])
  store.react.mockClear()
  await render(<SavedPage />)

  const headline = page.getByRole("link", {
    name: "A Kept Paper",
    exact: true,
  })
  await expect.element(headline).toBeVisible()
  await expect
    .element(headline)
    .toHaveAttribute("href", "https://example.com/kept")
  await expect.element(headline).toHaveAttribute("target", "_blank")
  await expect
    .element(headline)
    .toHaveAttribute("rel", "noopener noreferrer")
  // The row holds one link, the headline: no "Source" label, no page in between.
  const row = headline.element().closest("article")
  expect(row?.querySelectorAll("a")).toHaveLength(1)
  expect(page.getByText("Source", { exact: true }).elements()).toHaveLength(0)
  await expect
    .element(page.getByRole("button", { name: /Remove A Kept Paper/ }))
    .toBeVisible()

  // Opening it is a signal the ranker reads; the test keeps the tab where it is.
  headline.element().addEventListener("click", (event) => {
    event.preventDefault()
  })
  await headline.click()
  expect(store.react.mock.calls).toEqual([[{
    kind: "open-site",
    paperId: "paper-kept",
  }]])
})

test("the saved page has no export and no header furniture", async () => {
  store.saved = savedPage([clipping])
  await render(<SavedPage />)

  await expect
    .element(page.getByRole("heading", { name: "Saved papers", exact: true }))
    .toBeVisible()
  const heading = page
    .getByRole("heading", { name: "Saved papers", exact: true })
    .element()
  expect(heading.querySelectorAll("svg")).toHaveLength(1)
  expect(heading.querySelector(".sr-only")?.textContent).toBe("Saved papers")
  expect(heading.childElementCount).toBe(2)
  await expect
    .poll(() => {
      const icon = heading.querySelector("svg")
      return icon === null ? null : getComputedStyle(icon).color
    })
    .toBe("rgb(29, 78, 216)")
  const masthead = page
    .getByRole("link", { name: "Back to front page" })
    .element()
    .closest("header")
  expect(masthead?.textContent).toBe("backAcademiTok")
  await expect
    .element(page.getByRole("link", { name: "Back to front page" }))
    .toHaveAttribute("href", "/")
  // Saved papers stay in the reader's account: nothing here downloads them.
  expect(document.querySelectorAll("a[download]")).toHaveLength(0)
  expect(document.body.textContent).not.toMatch(/bibtex|export/i)
})

test("an empty saved page prints only its message and keeps back navigation", async () => {
  store.saved = savedPage([])
  await render(<SavedPage />)

  await expect
    .element(page.getByRole("heading", { name: "No papers saved yet" }))
    .toBeVisible()
  expect(page.getByRole("status").element().textContent).toBe(
    "No papers saved yet",
  )
  expect(page.getByRole("status").element().querySelector("p, a, button"))
    .toBeNull()
  expect(
    page
      .getByRole("heading", { name: "Saved papers", exact: true })
      .element()
      .closest("header")
      ?.textContent,
  )
    .toBe("Saved papers")
  expect(
    page
      .getByRole("link", { name: "Back to front page" })
      .element()
      .closest("header")
      ?.textContent,
  )
    .toBe("backAcademiTok")
  expect(page.getByRole("link", { name: "Read the front page" }).elements())
    .toHaveLength(0)
  await expect
    .element(page.getByRole("link", { name: "Back to front page" }))
    .toHaveAttribute("href", "/")
})

test("removing a paper can be undone from the notice", async () => {
  store.saved = savedPage([clipping])
  store.toggle.mockClear()
  await render(<SavedPage />)

  await page.getByRole("button", { name: /Remove A Kept Paper/ }).click()
  await expect.element(page.getByRole("status")).toHaveTextContent("Removed")
  await page.getByRole("button", { name: "Undo" }).click()

  // Remove and Undo are the same toggle on the same paper.
  expect(store.toggle.mock.calls).toEqual([["paper-kept"], ["paper-kept"]])
  // The notice leaves by fading: gone once its exit has played.
  await expect
    .element(page.getByRole("button", { name: "Undo" }))
    .not
    .toBeInTheDocument()
})

test("topic choices omit saved counts and filter the populated shelf", async () => {
  const second = {
    ...clipping,
    paper: {
      ...clipping.paper,
      id: "biology-paper",
      title: "Biology Paper",
      topics: ["Biology"],
    },
  }
  store.saved = savedPage([clipping, second])
  await render(<SavedPage />)

  const filters = page.getByRole("group", { name: "Filter by topic" })
  expect(
    filters.getByRole("button").elements().map((button) => button.textContent),
  )
    .toEqual(["All", "Computer Science", "Biology"])
  await filters.getByRole("button", { name: "Biology", exact: true }).click()
  await expect
    .element(page.getByRole("link", { name: "Biology Paper", exact: true }))
    .toBeVisible()
  await expect
    .element(page.getByRole("link", { name: "A Kept Paper", exact: true }))
    .not
    .toBeInTheDocument()
  await expect
    .element(filters.getByRole("button", { name: "Biology", exact: true }))
    .toHaveAttribute("aria-pressed", "true")
  await filters.getByRole("button", { name: "All", exact: true }).click()
  await expect
    .element(page.getByRole("link", { name: "A Kept Paper", exact: true }))
    .toBeVisible()
})
