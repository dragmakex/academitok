import {
  type FeedQuery,
  frontPageQuery,
  maxFeedTags,
  Topic,
} from "@/api/paper-schema"
import { Button } from "@/design-system/components/Button"
import { ChoiceGroup } from "@/design-system/components/ChoiceGroup"
import { Dialog } from "@/design-system/components/Dialog"
import { PillGroup } from "@/design-system/components/PillGroup"
import { Text } from "@/design-system/components/Text"
import { TextField } from "@/design-system/components/TextField"
import { Grid } from "@/design-system/primitives/Grid"
import { Stack } from "@/design-system/primitives/Stack"
import { mergeTagChoices } from "@/features/papers/labels"
import { useEffect, useState } from "react"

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

/**
 * Reads a year field: blank is unbounded, four digits are a year, anything
 * else is not a year yet.
 * @param text - What the reader typed.
 * @returns The year, null for none, or undefined while it is not a year.
 */
const yearOf = (text: string): number | null | undefined =>
  text === "" ? null : /^[1-9]\d{3}$/.test(text) ? Number(text) : undefined

const yearText = (year: number | null) => year === null ? "" : `${year}`

type FilterSheetProps = {
  readonly open: boolean
  /** The deck as it is printed now; the sheet edits a copy until applied. */
  readonly query: FeedQuery
  /** The trending edition keeps its own order, so the sheet hides Order. */
  readonly trending: boolean
  /** Specific tags subdividing the topics currently selected in the draft. */
  readonly suggestedTags?: ReadonlyArray<string> | undefined
  /** Whether topic-specific tags are still loading. */
  readonly loadingTags?: boolean | undefined
  /** Called when the open sheet's selected broad topics change. */
  readonly onDraftTopicsChange?:
    | ((topics: ReadonlyArray<Topic>) => void)
    | undefined
  readonly onApply: (query: FeedQuery) => void
  readonly onClose: () => void
}

/**
 * Edits what the deck prints: its order, the broad topics it holds and the
 * ones it hides, the years it covers and specific tags (subdividing the
 * selected topics or picked up from papers). Choices stay a draft until "Show
 * papers", so a reader picking five topics reprints the deck once, not five
 * times. Every opening starts from the printed deck; it stays mounted so that,
 * like every other sheet, it can leave the way it came.
 * @param props - Sheet props.
 * @param props.loadingTags - Whether topic-specific tags are loading.
 * @param props.onApply - Called with the edited deck.
 * @param props.onClose - Closes without applying.
 * @param props.onDraftTopicsChange - Notifies when the draft's topics change.
 * @param props.open - Whether the sheet is shown.
 * @param props.query - The printed deck.
 * @param props.suggestedTags - Specific tags for the draft's selected topics.
 * @param props.trending - Whether this is the trending edition.
 * @returns The filter sheet.
 */
export function FilterSheet({
  loadingTags = false,
  onApply,
  onClose,
  onDraftTopicsChange,
  open,
  query,
  suggestedTags = [],
  trending,
}: FilterSheetProps) {
  const [draft, setDraft] = useState(query)
  const [from, setFrom] = useState(yearText(query.fromYear))
  const [to, setTo] = useState(yearText(query.toYear))
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setDraft(query)
      setFrom(yearText(query.fromYear))
      setTo(yearText(query.toYear))
    }
  }

  useEffect(() => {
    if (open) {
      onDraftTopicsChange?.(draft.topics)
    }
  }, [draft.topics, onDraftTopicsChange, open])

  const fromYear = yearOf(from)
  const toYear = yearOf(to)
  const backwards = typeof fromYear === "number"
    && typeof toYear === "number"
    && fromYear > toYear
  const tagChoices = mergeTagChoices([
    query.tags,
    draft.tags,
    draft.topics.length > 0 ? suggestedTags : [],
  ])

  return (
    <Dialog
      open={open}
      title="Filters"
      closeLabel="Close"
      onClose={onClose}
      footer={
        <Grid layout="actions">
          <Button
            variant="secondary"
            onClick={() => {
              setDraft({
                ...frontPageQuery,
                sort: trending ? "trending" : frontPageQuery.sort,
              })
              setFrom("")
              setTo("")
            }}
          >
            Clear
          </Button>
          <Button
            disabled={fromYear === undefined
              || toYear === undefined
              || backwards}
            onClick={() => {
              if (fromYear !== undefined && toYear !== undefined) {
                onApply({ ...draft, fromYear, toYear })
              }
            }}
          >
            Show papers
          </Button>
        </Grid>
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
            ink="blue"
            items={topicChoices}
            value={draft.topics}
            onChange={(topics) =>
              setDraft({
                ...draft,
                topics,
                excludedTopics: draft.excludedTopics.filter((hidden) =>
                  !topics.includes(hidden)
                ),
              })}
          />
        </Stack>
        <Stack gap="xs">
          <Text tone="label" as="span">
            Hide topics
          </Text>
          <PillGroup
            label="Hide topics"
            ink="red"
            items={topicChoices}
            value={draft.excludedTopics}
            onChange={(excludedTopics) =>
              setDraft({
                ...draft,
                excludedTopics,
                topics: draft.topics.filter((chosen) =>
                  !excludedTopics.includes(chosen)
                ),
              })}
          />
        </Stack>
        <Grid layout="actions">
          <TextField
            label="From year"
            inputMode="numeric"
            maxLength={4}
            placeholder="Any"
            value={from}
            error={fromYear === undefined ? "Four digits" : undefined}
            onChange={(event) => setFrom(event.currentTarget.value.trim())}
          />
          <TextField
            label="To year"
            inputMode="numeric"
            maxLength={4}
            placeholder="Any"
            value={to}
            error={toYear === undefined
              ? "Four digits"
              : backwards
              ? "Before From year"
              : undefined}
            onChange={(event) => setTo(event.currentTarget.value.trim())}
          />
        </Grid>
        <Stack gap="xs">
          <Text tone="label" as="span">
            Tags
          </Text>
          {tagChoices.length === 0
            ? (
              <Text tone="muted">
                {draft.topics.length === 0
                  ? "Pick a topic above for specific tags, or press a tag on any paper."
                  : loadingTags
                  ? "Loading tags…"
                  : "Press a tag on any paper to narrow further."}
              </Text>
            )
            : (
              <PillGroup
                label="Tags"
                ink="blue"
                items={tagChoices.map((tag) => ({ key: tag, label: tag }))}
                value={draft.tags}
                onChange={(tags) => {
                  if (
                    tags.length <= maxFeedTags
                    || tags.length < draft.tags.length
                  ) {
                    setDraft({ ...draft, tags })
                  }
                }}
              />
            )}
        </Stack>
      </Stack>
    </Dialog>
  )
}
