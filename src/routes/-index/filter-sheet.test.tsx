import { frontPageQuery, type Topic } from "@/api/paper-schema"
import { DeckNav } from "@/design-system/components/DeckNav"
import { FilterSheet } from "@/routes/-index/filter-sheet"
import "@/styles.css"
import { useState } from "react"
import { expect, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"

const tagsByTopic: Readonly<Partial<Record<Topic, ReadonlyArray<string>>>> = {
  "Computer Science": [
    "Computer Science",
    "Economics",
    "Artificial Intelligence",
    "Large Language Models",
    "Robotics",
  ],
  Health: ["Health", "Cancer Incidence", "Oncology"],
}

const Harness = ({
  onApply,
  initialTags = [],
}: {
  readonly onApply: (query: typeof frontPageQuery) => void
  readonly initialTags?: ReadonlyArray<string> | undefined
}) => {
  const [draftTopics, setDraftTopics] = useState<ReadonlyArray<Topic>>([])
  const suggestedTags = draftTopics.flatMap((topic) => tagsByTopic[topic] ?? [])
  return (
    <FilterSheet
      open
      query={{ ...frontPageQuery, tags: initialTags }}
      trending={false}
      suggestedTags={suggestedTags}
      onDraftTopicsChange={setDraftTopics}
      onApply={onApply}
      onClose={() => {}}
    />
  )
}

test("picking a broad topic surfaces specific non-topic tags and applies them separately", async () => {
  const onApply = vi.fn()
  await render(<Harness onApply={onApply} />)

  await expect
    .element(
      page.getByText(
        "Pick a topic above for specific tags, or press a tag on any paper.",
      ),
    )
    .toBeVisible()

  const topicsGroup = page.getByRole("group", { name: "Topics", exact: true })
  await topicsGroup
    .getByRole("button", { name: "Computer Science", exact: true })
    .click()

  const tagsGroup = page.getByRole("group", { name: "Tags", exact: true })
  await expect
    .element(
      tagsGroup.getByRole("button", {
        name: "Artificial Intelligence",
        exact: true,
      }),
    )
    .toBeVisible()
  expect(
    tagsGroup
      .getByRole("button", { name: "Computer Science", exact: true })
      .elements(),
  )
    .toHaveLength(0)
  expect(
    tagsGroup
      .getByRole("button", { name: "Economics", exact: true })
      .elements(),
  )
    .toHaveLength(0)

  await tagsGroup
    .getByRole("button", { name: "Artificial Intelligence", exact: true })
    .click()
  await page.getByRole("button", { name: "Show papers", exact: true }).click()

  expect(onApply).toHaveBeenLastCalledWith({
    ...frontPageQuery,
    topics: ["Computer Science"],
    tags: ["Artificial Intelligence"],
  })
})

test("unselecting a topic drops unselected suggestions while keeping active tags removable", async () => {
  const onApply = vi.fn()
  await render(<Harness onApply={onApply} initialTags={["Generative AI"]} />)

  const topicsGroup = page.getByRole("group", { name: "Topics", exact: true })
  await topicsGroup
    .getByRole("button", { name: "Health", exact: true })
    .click()

  const tagsGroup = page.getByRole("group", { name: "Tags", exact: true })
  await expect
    .element(
      tagsGroup.getByRole("button", { name: "Oncology", exact: true }),
    )
    .toBeVisible()
  await expect
    .element(
      tagsGroup.getByRole("button", { name: "Generative AI", exact: true }),
    )
    .toHaveAttribute("aria-pressed", "true")

  await topicsGroup
    .getByRole("button", { name: "Health", exact: true })
    .click()

  expect(
    tagsGroup.getByRole("button", { name: "Oncology", exact: true }).elements(),
  )
    .toHaveLength(0)
  await expect
    .element(
      tagsGroup.getByRole("button", { name: "Generative AI", exact: true }),
    )
    .toBeVisible()

  await page.getByRole("button", { name: "Clear", exact: true }).click()
  await page.getByRole("button", { name: "Show papers", exact: true }).click()

  expect(onApply).toHaveBeenLastCalledWith(frontPageQuery)
})

test("topics and tags filter pills print in blue while hidden topics print in red", async () => {
  const blue = "rgb(29, 78, 216)"
  const red = "rgb(200, 16, 46)"
  const paper = "rgb(255, 255, 255)"

  await render(<Harness onApply={() => {}} />)

  const topicsGroup = page.getByRole("group", { name: "Topics", exact: true })
  const hideGroup = page.getByRole("group", {
    name: "Hide topics",
    exact: true,
  })
  const csTopic = topicsGroup.getByRole("button", {
    name: "Computer Science",
    exact: true,
  })
  const hideHealth = hideGroup.getByRole("button", {
    name: "Health",
    exact: true,
  })

  // Unselected pills carry their spot ink on paper.
  expect(getComputedStyle(csTopic.element()).color).toBe(blue)
  expect(getComputedStyle(hideHealth.element()).color).toBe(red)

  // Selecting inverts each pill onto its spot ink.
  await csTopic.click()
  await hideHealth.click()
  const tagsGroup = page.getByRole("group", { name: "Tags", exact: true })
  const aiTag = tagsGroup.getByRole("button", {
    name: "Artificial Intelligence",
    exact: true,
  })
  expect(getComputedStyle(aiTag.element()).color).toBe(blue)
  await aiTag.click()

  await expect
    .poll(() => getComputedStyle(csTopic.element()).backgroundColor)
    .toBe(blue)
  expect(getComputedStyle(csTopic.element()).color).toBe(paper)
  await expect
    .poll(() => getComputedStyle(aiTag.element()).backgroundColor)
    .toBe(blue)
  expect(getComputedStyle(aiTag.element()).color).toBe(paper)
  await expect
    .poll(() => getComputedStyle(hideHealth.element()).backgroundColor)
    .toBe(red)
  expect(getComputedStyle(hideHealth.element()).color).toBe(paper)
})

test("active filter pills in DeckNav print topics and tags in blue and hidden topics in red", async () => {
  const blue = "rgb(29, 78, 216)"
  const red = "rgb(200, 16, 46)"
  const paper = "rgb(255, 255, 255)"

  await render(
    <DeckNav
      sections={[{ label: "For you", href: "/", current: true }]}
      filters={[
        {
          key: "topic:Computer Science",
          label: "Computer Science",
          ink: "blue",
          onRemove: () => {},
        },
        {
          key: "tag:Generative AI",
          label: "Generative AI",
          ink: "blue",
          onRemove: () => {},
        },
        {
          key: "excluded:Health",
          label: "No Health",
          ink: "red",
          onRemove: () => {},
        },
      ]}
      onOpenFilters={() => {}}
      onClearFilters={() => {}}
    />,
  )

  const topicPill = page
    .getByRole("button", { name: "Remove filter Computer Science" })
    .element()
  const tagPill = page
    .getByRole("button", { name: "Remove filter Generative AI" })
    .element()
  const hiddenPill = page
    .getByRole("button", { name: "Remove filter No Health" })
    .element()

  expect(getComputedStyle(topicPill).backgroundColor).toBe(blue)
  expect(getComputedStyle(topicPill).color).toBe(paper)
  expect(getComputedStyle(tagPill).backgroundColor).toBe(blue)
  expect(getComputedStyle(tagPill).color).toBe(paper)
  expect(getComputedStyle(hiddenPill).backgroundColor).toBe(red)
  expect(getComputedStyle(hiddenPill).color).toBe(paper)
})
