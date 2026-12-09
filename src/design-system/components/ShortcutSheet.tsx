import { Dialog } from "@/design-system/components/Dialog"
import { Text } from "@/design-system/components/Text"

type ShortcutSheetItem = {
  readonly keys: string
  readonly description: string
}

type ShortcutSheetProps = {
  readonly items: ReadonlyArray<ShortcutSheetItem>
  readonly open: boolean
  readonly title: string
  readonly onOpenChange: (open: boolean) => void
}

/**
 * Renders the keyboard bindings as a ruled key/action list on the shared sheet.
 * @param root0 - Sheet props.
 * @param root0.items - Key text and description rows.
 * @param root0.onOpenChange - Open-state callback.
 * @param root0.open - Whether the sheet is open.
 * @param root0.title - Accessible title.
 * @returns Shortcut sheet.
 */
export function ShortcutSheet(
  { items, onOpenChange, open, title }: ShortcutSheetProps,
) {
  return (
    <Dialog
      open={open}
      title={title}
      closeLabel="Close"
      onClose={() => onOpenChange(false)}
    >
      <ul className="m-0 flex list-none flex-col p-0">
        {items.map((item) => (
          <li
            key={item.description}
            className="flex min-h-touch items-center justify-between gap-m border-t border-rule-soft py-xs first:border-t-0"
          >
            <Text tone="label" as="span">
              {item.keys}
            </Text>
            <Text tone="muted" as="span">
              {item.description}
            </Text>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
