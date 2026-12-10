import type { Topic, TopicFilter } from "@/api/paper-schema"
import { ChoiceGroup } from "@/design-system/components/ChoiceGroup"
import { EmptyState } from "@/design-system/components/EmptyState"
import { ErrorState } from "@/design-system/components/ErrorState"
import { LinkButton } from "@/design-system/components/LinkButton"
import { Masthead } from "@/design-system/components/Masthead"
import { Notice, type NoticeAction } from "@/design-system/components/Notice"
import { Page } from "@/design-system/components/Page"
import { PageHeader } from "@/design-system/components/PageHeader"
import { PaperSlide } from "@/design-system/components/PaperSlide"
import { Text } from "@/design-system/components/Text"
import { Presence } from "@/design-system/primitives/Presence"
import { Stack } from "@/design-system/primitives/Stack"
import { clippingTags } from "@/features/papers/labels"
import { useAtomRefresh, useAtomSet, useAtomValue } from "@effect/atom-react"
import { Bookmark } from "lucide-react"
import { useEffect, useState } from "react"
import { savedPageAtom, toggleSavedPaperAtom } from "../-index/atoms"
import { backToFrontPage } from "../-lib/navigation"

/**
 * Renders the saved clippings list as a static broadsheet page.
 * @param props - Loader data for the page.
 * @param props.audience - Other readers' filing counts per paper id.
 * @returns Saved clippings route content.
 */
export function SavedPage(
  { audience = {} }: { readonly audience?: Record<string, number> },
) {
  const pageAsync = useAtomValue(savedPageAtom)
  const toggleSaved = useAtomSet(toggleSavedPaperAtom)
  const refresh = useAtomRefresh(savedPageAtom)
  const [topic, setTopic] = useState<TopicFilter>("All")
  const [notice, setNotice] = useState<
    { readonly label: string; readonly action: NoticeAction } | null
  >(null)
  const page = pageAsync._tag === "Success" ? pageAsync.value : undefined
  const topics = new Set<Topic>()

  useEffect(() => {
    if (notice === null) {
      return
    }
    const timer = window.setTimeout(() => setNotice(null), 5000)
    return () => window.clearTimeout(timer)
  }, [notice])

  for (const item of page?.items ?? []) {
    for (const topic of item.paper.topics) {
      topics.add(topic)
    }
  }

  const choices: ReadonlyArray<{
    readonly key: TopicFilter
    readonly label: string
  }> = [
    { key: "All", label: "All" },
    ...[...topics].map((topic) => ({ key: topic, label: topic })),
  ]
  const items = topic === "All"
    ? page?.items ?? []
    : (page?.items ?? []).filter((item) => item.paper.topics.includes(topic))
  const hasSavedPapers = (page?.items.length ?? 0) > 0

  return (
    <Page
      header={
        <Masthead
          back={backToFrontPage}
          trailing={hasSavedPapers
            ? (
              <LinkButton
                href="/api/saved.bib"
                variant="secondary"
                download="academitok-saved.bib"
              >
                BibTeX
              </LinkButton>
            )
            : undefined}
        />
      }
    >
      <Stack gap="l">
        <PageHeader title="Saved papers" icon={Bookmark} />

        {pageAsync._tag === "Failure"
          ? (
            <ErrorState
              title="Saved papers are unavailable"
              description="Saved papers could not be read. Try again."
              actionLabel="Reload papers"
              onAction={refresh}
            />
          )
          : page === undefined
          ? (
            <Text tone="label">
              Loading saved papers…
            </Text>
          )
          : page.items.length === 0
          ? <EmptyState title="No papers saved yet" />
          : (
            <>
              <ChoiceGroup
                label="Filter by topic"
                value={topic}
                items={choices}
                onChange={setTopic}
              />
              {items.length === 0
                ? (
                  <EmptyState
                    title="No saved papers for this topic"
                    description="Choose All to read every saved paper."
                  />
                )
                : (
                  <Stack gap="xs">
                    {/* A removed clipping leaves; the rows under it close the gap. */}
                    <Presence>
                      {items.map((item) => (
                        <PaperSlide
                          key={item.paper.id}
                          variant="compact"
                          id={item.paper.id}
                          title={item.paper.title}
                          authors={item.paper.authors.join(", ")}
                          venue={item.paper.venue}
                          year={item.paper.year}
                          abstract={item.paper.summary}
                          accessLabel={item.paper.access === "open"
                            ? "Open access"
                            : item.accessible
                            ? "Institution access"
                            : "Source access"}
                          siteLabel={item.paper.site}
                          citations={item.paper.citations}
                          readMinutes={item.paper.readMinutes}
                          topics={item.paper.topics}
                          tags={clippingTags(item.paper)}
                          externalUrl={item.paper.externalUrl}
                          filedByOthers={audience[item.paper.id] ?? 0}
                          onUnsave={() => {
                            toggleSaved(item.paper.id)
                            setNotice({
                              label: "Removed",
                              action: {
                                label: "Undo",
                                onAction: () => {
                                  setNotice(null)
                                  toggleSaved(item.paper.id)
                                },
                              },
                            })
                          }}
                        />
                      ))}
                    </Presence>
                  </Stack>
                )}
            </>
          )}
      </Stack>

      <Notice label={notice?.label} action={notice?.action} />
    </Page>
  )
}
