import { Button } from "@/design-system/components/Button"
import { Dialog } from "@/design-system/components/Dialog"
import { Heading } from "@/design-system/components/Heading"
import { Text } from "@/design-system/components/Text"
import { Stack } from "@/design-system/primitives/Stack"

type IntroSheetItem = {
  readonly title: string
  readonly description: string
}

type IntroSheetProps = {
  readonly actionLabel: string
  readonly items: ReadonlyArray<IntroSheetItem>
  readonly kicker: string
  readonly open: boolean
  readonly title: string
  readonly onAction: () => void
}

/**
 * Renders the welcome sheet: kicker, large title, numbered points and one
 * action. Escape takes that same action, so the sheet never stands between a
 * reader and the page it introduces.
 * @param root0 - Sheet props.
 * @param root0.actionLabel - Label of the single action.
 * @param root0.items - Numbered points, each a short title and one line.
 * @param root0.kicker - Caps line above the title.
 * @param root0.onAction - Called by the action and by Escape.
 * @param root0.open - Whether the sheet is shown.
 * @param root0.title - Heading and accessible name.
 * @returns Introduction sheet.
 */
export function IntroSheet(
  { actionLabel, items, kicker, onAction, open, title }: IntroSheetProps,
) {
  return (
    <Dialog
      open={open}
      kicker={kicker}
      title={title}
      prominent
      onClose={onAction}
      footer={
        <Button block onClick={onAction}>
          {actionLabel}
        </Button>
      }
    >
      <ol className="m-0 flex list-none flex-col p-0">
        {items.map((item, index) => (
          <li
            key={item.title}
            className="flex items-start gap-m border-t border-rule-soft py-s first:border-t-0 first:pt-0"
          >
            <span
              aria-hidden="true"
              className="w-5 shrink-0 font-display text-[1.5rem] font-bold leading-none text-ink"
            >
              {index + 1}
            </span>
            <Stack gap="2xs">
              <Heading as="h3" tone="card">
                {item.title}
              </Heading>
              <Text tone="muted">
                {item.description}
              </Text>
            </Stack>
          </li>
        ))}
      </ol>
    </Dialog>
  )
}
