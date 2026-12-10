import { SavedPage } from "@/routes/-saved/saved"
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
    title: "A Kept Clipping",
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

test("a morgue row links its headline to the clipping's permalink", async () => {
  store.saved = savedPage([clipping])
  await render(<SavedPage />)

  const headline = page.getByRole("link", {
    name: "A Kept Clipping",
    exact: true,
  })
  await expect.element(headline).toBeVisible()
  await expect
    .element(headline)
    .toHaveAttribute("href", "/paper/paper-bibtex")
  await expect.element(page.getByText("Source", { exact: true })).toBeVisible()
  await expect
    .element(page.getByRole("button", { name: /Remove A Kept Clipping/ }))
    .toBeVisible()
})

test("the morgue file offers the BibTeX export in its nameplate", async () => {
  store.saved = savedPage([clipping])
  await render(<SavedPage />)

  const exportLink = page.getByRole("link", { name: "BibTeX" })
  await expect.element(exportLink).toBeVisible()
  await expect
    .element(exportLink)
    .toHaveAttribute("href", "/api/saved.bib")
  await expect
    .element(exportLink)
    .toHaveAttribute("download", "academitok-saved.bib")
})

test("an empty morgue file hides the BibTeX export", async () => {
  store.saved = savedPage([])
  await render(<SavedPage />)

  await expect
    .element(page.getByRole("heading", { name: "No clippings saved yet" }))
    .toBeVisible()
  expect(page.getByRole("link", { name: "BibTeX" }).elements())
    .toHaveLength(
      0,
    )
})

test("removing a clipping can be undone from the notice", async () => {
  store.saved = savedPage([clipping])
  store.toggle.mockClear()
  await render(<SavedPage />)

  await page.getByRole("button", { name: /Remove A Kept Clipping/ }).click()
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
