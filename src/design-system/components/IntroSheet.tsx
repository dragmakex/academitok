import { Button } from "@/design-system/components/Button"
import { Heading } from "@/design-system/components/Heading"
import { Text } from "@/design-system/components/Text"
import { useFocusTrap } from "@/design-system/foundation/useFocusTrap"
import { Inline } from "@/design-system/primitives/Inline"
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
 * Renders a focus-trapped welcome card: kicker, title, numbered points and one
 * action. Escape takes that same action, so the card never stands between a
 * reader and the page it introduces.
 * @param root0 - Sheet props.
 * @param root0.actionLabel - Label of the single action.
 * @param root0.items - Numbered points, each a short title and one line.
 * @param root0.kicker - Caps line above the title.
 * @param root0.onAction - Called by the action and by Escape.
 * @param root0.open - Whether the card is shown.
 * @param root0.title - Heading and accessible name.
 * @returns Introduction card.
 */
export function IntroSheet(
  { actionLabel, items, kicker, onAction, open, title }: IntroSheetProps,
) {
  const sheetRef = useFocusTrap<HTMLDivElement>({
    active: open,
    onClose: onAction,
  })

  if (!open) {
    return null
  }

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-ink/25 p-s">
      <div
        ref={sheetRef}
        aria-label={title}
        aria-modal="true"
        role="dialog"
        className="max-h-full w-[min(26rem,100%)] overflow-y-auto border-2 border-ink bg-paper px-m py-l"
      >
        <Stack gap="l">
          <Stack gap="2xs">
            <Text tone="label" as="span">
              {kicker}
            </Text>
            <Heading as="h2" tone="display">
              {title}
            </Heading>
          </Stack>

          <ol className="m-0 flex list-none flex-col p-0">
            {items.map((item, index) => (
              <li key={item.title} className="border-t border-rule-soft py-s">
                <Inline align="start" gap="m">
                  <span
                    aria-hidden="true"
                    className="w-5 shrink-0 font-display text-[1.5rem] font-bold leading-none text-ink"
                  >
                    {index + 1}
                  </span>
                  <Stack gap="2xs">
                    <Heading as="h3" tone="card">
                      {item
                        .title}
                    </Heading>
                    <Text tone="muted">
                      {item
                        .description}
                    </Text>
                  </Stack>
                </Inline>
              </li>
            ))}
          </ol>

          <Button onClick={onAction}>
            {actionLabel}
          </Button>
        </Stack>
      </div>
    </div>
  )
}
