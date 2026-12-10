import { type FeedQuery, Topic } from "@/api/paper-schema"
import { Button } from "@/design-system/components/Button"
import { ChoiceGroup } from "@/design-system/components/ChoiceGroup"
import { Dialog } from "@/design-system/components/Dialog"
import { PillGroup } from "@/design-system/components/PillGroup"
import { Text } from "@/design-system/components/Text"
import { Inline } from "@/design-system/primitives/Inline"
import { Stack } from "@/design-system/primitives/Stack"
import { useState } from "react"

/** The orders a reader picks; trending is an edition of its own, not an order. */
export const orderChoices: ReadonlyArray<
  { readonly key: FeedQuery["sort"]; readonly label: string }
> = [
  { key: "recommended", label: "For you" },
  { key: "latest", label: "Latest" },
  { key: "citations", label: "Most cited" },
]

const topicChoices = Topic.literals.map((topic) => ({
  key: topic,
  label: topic,
}))

type FilterSheetProps = {
  readonly open: boolean
  /** The deck as it is printed now; the sheet edits a copy until applied. */
  readonly query: FeedQuery
  /** The trending edition keeps its own order, so the sheet hides Order. */
  readonly trending: boolean
  readonly onApply: (query: FeedQuery) => void
  readonly onClose: () => void
}

/**
 * Edits what the deck prints: its order, any number of topics and the tags
 * picked up from clippings. Choices stay a draft until "Show papers", so a
 * reader picking five topics reprints the deck once, not five times. Every
 * opening starts from the printed deck; it stays mounted so that, like every
 * other sheet, it can leave the way it came.
 * @param props - Sheet props.
 * @param props.onApply - Called with the edited deck.
 * @param props.onClose - Closes without applying.
 * @param props.open - Whether the sheet is shown.
 * @param props.query - The printed deck.
 * @param props.trending - Whether this is the trending edition.
 * @returns The filter sheet.
 */
export function FilterSheet(
  { onApply, onClose, open, query, trending }: FilterSheetProps,
) {
  const [draft, setDraft] = useState(query)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setDraft(query)
    }
  }

  return (
    <Dialog
      open={open}
      title="Filters"
      closeLabel="Close"
      onClose={onClose}
      footer={
        <Inline gap="s" align="between">
          <Button
            variant="secondary"
            onClick={() =>
              setDraft({
                topics: [],
                tags: [],
                sort: trending ? "trending" : "recommended",
              })}
          >
            Clear
          </Button>
          <Button onClick={() => onApply(draft)}>
            Show papers
          </Button>
        </Inline>
      }
    >
      <Stack gap="l">
        {trending ? null : (
          <Stack gap="xs">
            <Text tone="label" as="span">
              Order
            </Text>
            <ChoiceGroup
              label="Order"
              layout="segmented"
              value={draft.sort}
              items={orderChoices}
              onChange={(sort) => setDraft({ ...draft, sort })}
            />
          </Stack>
        )}
        <Stack gap="xs">
          <Text tone="label" as="span">
            Topics
          </Text>
          <PillGroup
            label="Topics"
            items={topicChoices}
            value={draft.topics}
            onChange={(topics) => setDraft({ ...draft, topics })}
          />
        </Stack>
        <Stack gap="xs">
          <Text tone="label" as="span">
            Tags
          </Text>
          {query.tags.length === 0
            ? (
              <Text tone="muted">
                Press a tag on any paper to read only papers that carry it.
              </Text>
            )
            : (
              <PillGroup
                label="Tags"
                items={query.tags.map((tag) => ({ key: tag, label: tag }))}
                value={draft.tags}
                onChange={(tags) => setDraft({ ...draft, tags })}
              />
            )}
        </Stack>
      </Stack>
    </Dialog>
  )
}
