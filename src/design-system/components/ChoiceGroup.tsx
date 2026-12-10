import { cx } from "@/design-system/foundation/classes"
import { controlClass } from "@/design-system/foundation/control"

type ChoiceItem<T extends string> = {
  readonly key: T
  readonly label: string
  /** How many items the choice holds, printed after the label. */
  readonly count?: number | undefined
}

type ChoiceGroupProps<T extends string> = {
  /** Accessible name of the set. */
  readonly label: string
  readonly items: ReadonlyArray<ChoiceItem<T>>
  readonly value: T
  readonly onChange: (key: T) => void
  /**
   * `segmented` for a few mutually exclusive orders (one row, equal widths);
   * `wrap` for a long list of filters (stamps that wrap onto new lines).
   */
  readonly layout?: "segmented" | "wrap" | undefined
}

/**
 * Single choice from a set, drawn as pressed stamps. Choosing what is already
 * chosen does nothing, so a stray tap never reloads an edition.
 *
 * @param props - Choice props.
 * @param props.items - Choices in print order.
 * @param props.label - Accessible name of the set.
 * @param props.layout - Segmented row or wrapping stamps.
 * @param props.onChange - Called with a newly chosen key.
 * @param props.value - Chosen key.
 * @returns Group of toggle buttons with exactly one pressed.
 */
export function ChoiceGroup<T extends string>(
  { items, label, layout = "wrap", onChange, value }: ChoiceGroupProps<T>,
) {
  const segmented = layout === "segmented"
  return (
    <div
      role="group"
      aria-label={label}
      className={segmented
        ? "grid min-w-0 auto-cols-[minmax(0,1fr)] grid-flow-col"
        : "flex min-w-0 flex-wrap gap-xs"}
    >
      {items.map((item) => {
        const chosen = item.key === value
        return (
          <button
            key={item.key}
            type="button"
            aria-pressed={chosen}
            className={cx(
              controlClass({
                shape: "compact",
                variant: segmented ? "secondary" : "soft",
              }),
              segmented && "not-first:-ml-px",
            )}
            onClick={() => {
              if (!chosen) {
                onChange(item.key)
              }
            }}
          >
            {item.label}
            {item.count === undefined ? null : (
              <>
                {/* Not laid out in the flex row, but it keeps "Health 3" one name. */}
                {" "}
                <span className="font-normal">
                  {item.count}
                </span>
              </>
            )}
          </button>
        )
      })}
    </div>
  )
}
