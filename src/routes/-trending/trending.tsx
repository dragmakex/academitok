import type { Paper } from "@/api/paper-schema"
import { EmptyState } from "@/design-system/components/EmptyState"
import { LinkButton } from "@/design-system/components/LinkButton"
import { Masthead } from "@/design-system/components/Masthead"
import { Page } from "@/design-system/components/Page"
import { PageHeader } from "@/design-system/components/PageHeader"
import { PaperSlide } from "@/design-system/components/PaperSlide"
import { Stack } from "@/design-system/primitives/Stack"
import { clippingTags } from "@/features/papers/labels"

/**
 * Renders the trending page: a ranked broadsheet list, fastest paper first.
 * The order is the only readout; no score or reader count is printed.
 * @param props - Loader data for the page.
 * @param props.papers - Papers in trending order.
 * @returns Trending route content.
 */
export function TrendingPage(
  { papers }: { readonly papers: ReadonlyArray<Paper> },
) {
  return (
    <Page>
      <Masthead
        left="The wire"
        right={`${papers.length} ${papers.length === 1 ? "paper" : "papers"}`}
        section="Trending"
      />
      <Stack gap="l">
        <PageHeader
          title="Trending"
          description="The papers of the last twelve months that the literature cites fastest, lifted by what readers liked, saved and opened this week."
          actions={
            <LinkButton href="/" target="_self" variant="ghost">
              Back to the edition
            </LinkButton>
          }
        />

        {papers.length === 0
          ? (
            <EmptyState
              title="The wire is quiet"
              description="The source could not be reached and nothing is on file yet. Try again shortly."
            />
          )
          : (
            <Stack gap="xs">
              {papers.map((paper, index) => (
                <PaperSlide
                  key={paper.id}
                  variant="compact"
                  rank={index + 1}
                  id={paper.id}
                  title={paper.title}
                  authors={paper.authors.join(", ")}
                  venue={paper.venue}
                  establishedJournal={paper.establishedJournal}
                  year={paper.year}
                  abstract={paper.summary}
                  accessLabel={paper.access === "open"
                    ? "Open access"
                    : "Source access"}
                  siteLabel={paper.site}
                  citations={paper.citations}
                  readMinutes={paper.readMinutes}
                  topics={paper.topics}
                  tags={clippingTags(paper)}
                  externalUrl={paper.externalUrl}
                />
              ))}
            </Stack>
          )}
      </Stack>
    </Page>
  )
}
