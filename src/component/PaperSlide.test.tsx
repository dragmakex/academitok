import { PaperSlide } from "@/design-system/components/PaperSlide"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

const actions = {
  onLike: vi.fn(),
  onBookmark: vi.fn(),
  onShare: vi.fn(),
  onOpenSite: vi.fn(),
  onOpenDesk: vi.fn(),
  onPrevious: vi.fn(),
  onNext: vi.fn(),
}

test("compact clipping renders a list row with an unsave action", async () => {
  const onUnsave = vi.fn()
  await render(
    <PaperSlide
      variant="compact"
      id="paper-2"
      title="Saved Clipping"
      authors="Ada Lovelace"
      venue="Journal of Kept Papers"
      establishedJournal={false}
      year={2026}
      abstract="A kept abstract supplied by the metadata source."
      accessLabel="Open access"
      siteLabel="OpenAlex"
      citations={9}
      readMinutes={3}
      topics={["AI"]}
      tags={[]}
      externalUrl="https://example.com/saved"
      onUnsave={onUnsave}
    />,
  )

  await expect
    .element(page.getByRole("heading", { name: "Saved Clipping" }))
    .toBeVisible()
  await expect
    .element(page.getByText(/Journal of Kept Papers/))
    .toBeVisible()

  await page
    .getByRole("button", { name: "Remove Saved Clipping from saved" })
    .click()
  expect(onUnsave).toHaveBeenCalledOnce()
})

test("compact clipping headlines link to its permalink", () => {
  const html = renderToStaticMarkup(
    <PaperSlide
      variant="compact"
      id="10.1000/a b"
      title="Saved Clipping"
      authors="Ada Lovelace"
      venue="Journal of Kept Papers"
      establishedJournal={false}
      year={2026}
      abstract="A kept abstract supplied by the metadata source."
      accessLabel="Open access"
      siteLabel="OpenAlex"
      citations={9}
      readMinutes={3}
      topics={["AI"]}
      tags={[]}
      externalUrl="https://example.com/saved"
      onUnsave={() => {}}
    />,
  )

  expect(html).toContain("href=\"/paper/10.1000%2Fa%20b\"")
  expect(html).toContain("3 min abstract")
  expect(html).toContain(">Saved Clipping</a>")
  expect(html.match(/href="\/paper\//g)).toHaveLength(1)
  expect(html).toContain(">Source</a>")
  expect(html).toContain(">Remove</button>")
})

test("a ranked row prints its position, its standing and no Remove control", () => {
  const html = renderToStaticMarkup(
    <PaperSlide
      variant="compact"
      rank={3}
      id="paper-3"
      title="Trending Clipping"
      authors="Ada Lovelace"
      venue="Nature"
      establishedJournal={true}
      year={2026}
      abstract="A trending abstract supplied by the metadata source."
      accessLabel="Open access"
      siteLabel="OpenAlex"
      citations={900}
      readMinutes={3}
      topics={["AI"]}
      tags={["reasoning", "verification"]}
      externalUrl="https://doi.org/10.1000/trending"
    />,
  )

  expect(html).toContain("No. 3 · AI")
  expect(html).toContain("Established journal")
  expect(html).toContain(">reasoning</li>")
  expect(html).toContain(">verification</li>")
  expect(html).not.toContain("Remove")
})

test("the deck slide is one paper, one screen, one way out", async () => {
  const html = renderToStaticMarkup(
    <PaperSlide
      id="paper-1"
      title="Transparent Scientific Discovery"
      byline="Ada Lovelace and Charles Babbage · 2026"
      venue="arXiv"
      establishedJournal={false}
      abstract="A real abstract supplied by the metadata source."
      citations={42}
      readMinutes={6}
      topics={["AI"]}
      tags={[]}
      liked={false}
      bookmarked={true}
      externalUrl="https://example.com/paper"
      actions={actions}
      position={2}
      total={10}
      skeleton={false}
    />,
  )

  // Essentials only: topic, citation count, reading estimate, headline,
  // byline, abstract.
  expect(html).toContain("AI")
  expect(html).toContain("42 citations")
  expect(html).toContain("6 min read")
  expect(html).toContain("Transparent Scientific Discovery")
  expect(html).toContain("Ada Lovelace and Charles Babbage · 2026")
  expect(html).toContain("A real abstract supplied by the metadata source.")

  // The whole sheet is the source link; nothing else competes with it.
  expect(html).toContain("href=\"https://example.com/paper\"")
  expect(html).toContain("rel=\"noopener noreferrer\"")
  expect(html.match(/href="https:\/\//g)).toHaveLength(1)

  // Every piece of furniture the redesign removed stays removed, and a
  // preprint server earns neither a venue line nor a stamp.
  for (
    const dropped of [
      "Why this",
      "Also in this edition",
      "Also kept by",
      "Also liked by",
      "Metadata only",
      "Evening edition",
      "The record",
      "OpenAlex",
      "arXiv",
      "Established journal",
      "Tags",
    ]
  ) {
    expect(html).not.toContain(dropped)
  }
})

test("the deck slide stamps an established journal and prints its tags", () => {
  const html = renderToStaticMarkup(
    <PaperSlide
      id="paper-1"
      title="Transparent Scientific Discovery"
      byline="Ada Lovelace, Charles Babbage et al. · 2026"
      venue="Nature"
      establishedJournal={true}
      abstract="A real abstract supplied by the metadata source."
      citations={42}
      readMinutes={6}
      topics={["AI"]}
      tags={["Health", "clinical triage"]}
      liked={false}
      bookmarked={false}
      externalUrl="https://doi.org/10.1000/paper"
      actions={actions}
      position={2}
      total={10}
      skeleton={false}
    />,
  )

  expect(html).toContain("Established journal</span>Nature")
  expect(html).toContain("aria-label=\"Tags\"")
  expect(html).toContain(">Health</li>")
  expect(html).toContain(">clinical triage</li>")
  // Stamp and tags sit inside the sheet: still one way out.
  expect(html.match(/href="https:\/\//g)).toHaveLength(1)
})

test("a clipping without a source link offers no way out", () => {
  const html = renderToStaticMarkup(
    <PaperSlide
      id="paper-1"
      title="Transparent Scientific Discovery"
      byline="Ada Lovelace · 2026"
      venue="arXiv"
      establishedJournal={false}
      abstract="A real abstract supplied by the metadata source."
      citations={42}
      readMinutes={6}
      topics={["AI"]}
      tags={[]}
      liked={false}
      bookmarked={false}
      externalUrl={undefined}
      actions={actions}
      position={2}
      total={10}
      skeleton={false}
    />,
  )

  expect(html).not.toContain("Read the paper")
  expect(html).not.toContain("href=")
})

test("the deck slide toggles like and save without leaving the page", async () => {
  await render(
    <PaperSlide
      id="paper-1"
      title="Transparent Scientific Discovery"
      byline="Ada Lovelace and Charles Babbage · 2026"
      venue="arXiv"
      establishedJournal={false}
      abstract="A real abstract supplied by the metadata source."
      citations={42}
      readMinutes={6}
      topics={["AI"]}
      tags={[]}
      liked={false}
      bookmarked={true}
      externalUrl="https://example.com/paper"
      actions={actions}
      position={2}
      total={10}
      skeleton={false}
    />,
  )

  await expect
    .element(page.getByRole("heading", {
      name: "Transparent Scientific Discovery",
    }))
    .toBeVisible()
  await expect
    .element(page.getByRole("button", { name: "Like paper" }))
    .toHaveAttribute("aria-pressed", "false")
  await expect
    .element(page.getByRole("button", { name: "Remove saved paper" }))
    .toHaveAttribute("aria-pressed", "true")
  await expect
    .element(page.getByRole("link", { name: "Open paper source in a new tab" }))
    .toHaveAttribute("rel", "noopener noreferrer")
})

test("the slide keeps sharing and navigation inside the reading column", async () => {
  await render(
    <PaperSlide
      id="paper-1"
      title="Transparent Scientific Discovery"
      byline="Ada Lovelace and Charles Babbage · 2026"
      venue="arXiv"
      establishedJournal={false}
      abstract="A real abstract supplied by the metadata source."
      citations={42}
      readMinutes={6}
      topics={["AI"]}
      tags={[]}
      liked={false}
      bookmarked={false}
      externalUrl="https://example.com/paper"
      actions={actions}
      position={2}
      total={10}
      skeleton={false}
    />,
  )

  await page.getByRole("button", { name: "Share paper" }).click()
  expect(actions.onShare).toHaveBeenCalledOnce()

  await page.getByRole("button", { name: "Next paper" }).click()
  expect(actions.onNext).toHaveBeenCalledOnce()
  expect(document.querySelector("article footer")).toBeNull()
})
