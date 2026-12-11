import { frontPageQuery, type Topic } from "@/api/paper-schema"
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
