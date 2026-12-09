import { Button } from "@/design-system/components/Button"
import { Heading } from "@/design-system/components/Heading"
import { Text } from "@/design-system/components/Text"
import { useFocusTrap } from "@/design-system/foundation/useFocusTrap"
import { Stack } from "@/design-system/primitives/Stack"
import { X } from "lucide-react"
import { type ReactNode, useId } from "react"

type DialogProps = {
  readonly children: ReactNode
  /** Pinned action row under the scrolling body. */
  readonly footer?: ReactNode | undefined
  /** Caps line above the title. */
  readonly kicker?: string | undefined
  /** Prints a Close control with this label and lets a tap on the scrim close. */
  readonly closeLabel?: string | undefined
  readonly open: boolean
  /** Large title, for a sheet that introduces rather than lists. */
  readonly prominent?: boolean | undefined
  /** Visible heading and accessible name. */
  readonly title: string
  /** Called by Escape, the Close control and the scrim. */
  readonly onClose: () => void
}

/**
 * Centred modal sheet every pop-up in the app is printed on: scrim, ink frame,
 * title row with an optional Close, a body that scrolls when the screen is
 * short, and a pinned footer, so the action never scrolls out of reach. Focus
 * is trapped inside and returns to the opener; Escape always closes.
 *
 * @param props - Dialog props.
 * @param props.children - Body content.
 * @param props.closeLabel - Close control label; omitted, the sheet closes by its own action.
 * @param props.footer - Pinned action row.
 * @param props.kicker - Caps line above the title.
 * @param props.onClose - Close callback.
 * @param props.open - Whether the sheet is shown.
 * @param props.prominent - Large title.
 * @param props.title - Heading and accessible name.
 * @returns Modal sheet, or nothing while closed.
 */
export function Dialog(
  {
    children,
    closeLabel,
    footer,
    kicker,
    onClose,
    open,
    prominent = false,
    title,
  }: DialogProps,
) {
  const titleId = useId()
  const sheetRef = useFocusTrap<HTMLDivElement>({
    active: open,
    onClose,
  })

  if (!open) {
    return null
  }

  return (
    <div className="fixed inset-0 z-40 grid place-items-center pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]">
      {closeLabel === undefined
        ? <div aria-hidden="true" className="absolute inset-0 bg-ink/25" />
        : (
          <button
            type="button"
            tabIndex={-1}
            aria-label={`${closeLabel} ${title}`}
            className="absolute inset-0 cursor-default bg-ink/25"
            onClick={onClose}
          />
        )}

      <div
        ref={sheetRef}
        aria-labelledby={titleId}
        aria-modal="true"
        role="dialog"
        className="relative flex max-h-full w-[min(30rem,100%)] flex-col border-[0.125rem] border-ink bg-paper"
      >
        <div className="flex shrink-0 items-start justify-between gap-m px-m pt-m sm:px-l sm:pt-l">
          <Stack gap="2xs">
            {kicker === undefined ? null : (
              <Text tone="label" as="span">
                {kicker}
              </Text>
            )}
            <Heading
              id={titleId}
              as="h2"
              tone={prominent ? "display" : "section"}
            >
              {title}
            </Heading>
          </Stack>
          {closeLabel === undefined
            ? null
            : (
              <Button variant="ghost" onClick={onClose}>
                <X aria-hidden="true" size="1rem" />
                {closeLabel}
              </Button>
            )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-m py-m sm:px-l">
          {children}
        </div>

        {footer === undefined
          ? null
          : (
            <div className="shrink-0 border-t border-rule-soft px-m py-m sm:px-l">
              {footer}
            </div>
          )}
      </div>
    </div>
  )
}
