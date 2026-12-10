import { SavedPage } from "@/routes/-saved/saved"
import "@/styles.css"
import { expect, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

const store = vi.hoisted(() => ({
  saved: undefined as unknown,
  toggle: vi.fn(),
}))

vi.mock("@effect/atom-react", () => ({
  useAtomValue: () => ({ _tag: "Success", value: store.saved }),
  useAtomSet: () => store.toggle,
  useAtomRefresh: () => () => {},
}))

vi.mock("@/routes/-index/atoms", () => ({
  savedPageAtom: { _tag: "SavedPageAtom" },
  toggleSavedPaperAtom: { _tag: "ToggleSavedPaperAtom" },
}))

const clipping = {
  paper: {
    id: "paper-bibtex",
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
    topics: ["AI" as const],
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

test("a saved row links its headline to the paper's permalink", async () => {
  store.saved = savedPage([clipping])
  await render(<SavedPage />)

  const headline = page.getByRole("link", {
    name: "A Kept Paper",
    exact: true,
  })
  await expect.element(headline).toBeVisible()
  await expect
    .element(headline)
    .toHaveAttribute("href", "/paper/paper-bibtex")
  await expect.element(page.getByText("Source", { exact: true })).toBeVisible()
  await expect
    .element(page.getByRole("button", { name: /Remove A Kept Paper/ }))
    .toBeVisible()
})

test("the saved page offers the BibTeX export without header furniture", async () => {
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
    .getByRole("link", { name: "Front page" })
    .element()
    .closest("header")
  expect(masthead?.textContent).toBe("Front pageBibTeXAcademiTok")
  await expect
    .element(page.getByRole("link", { name: "Front page" }))
    .toHaveAttribute("href", "/")

  const exportLink = page.getByRole("link", { name: "BibTeX" })
  await expect.element(exportLink).toBeVisible()
  await expect
    .element(exportLink)
    .toHaveAttribute("href", "/api/saved.bib")
  await expect
    .element(exportLink)
    .toHaveAttribute("download", "academitok-saved.bib")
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
      .getByRole("link", { name: "Front page" })
      .element()
      .closest("header")
      ?.textContent,
  )
    .toBe("Front pageAcademiTok")
  expect(page.getByRole("link", { name: "BibTeX" }).elements()).toHaveLength(0)
  expect(page.getByRole("link", { name: "Read the front page" }).elements())
    .toHaveLength(0)
  await expect
    .element(page.getByRole("link", { name: "Front page" }))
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
  expect(store.toggle.mock.calls).toEqual([["paper-bibtex"], ["paper-bibtex"]])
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
    .toEqual(["All", "AI", "Biology"])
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
  await expect.element(page.getByRole("link", { name: "BibTeX" })).toBeVisible()
})
