import { controlClass } from "@/design-system/foundation/control"

type PillItem<T extends string> = {
  readonly key: T
  readonly label: string
}

type PillGroupProps<T extends string> = {
  /** Accessible name of the set. */
  readonly label: string
  readonly items: ReadonlyArray<PillItem<T>>
  /** Chosen keys; none chosen is a valid answer. */
  readonly value: ReadonlyArray<T>
  /** Spot ink for the set: blue for positive filters, red for exclusions. */
  readonly ink?: "ink" | "blue" | "red" | undefined
  /** Called with the chosen keys, in item order. */
  readonly onChange: (keys: ReadonlyArray<T>) => void
}

/**
 * Any number of choices from a set, drawn as rounded pills that wrap onto new
 * lines. A press toggles one pill; the set reports every chosen key in the
 * order the items are printed, so the caller never sorts.
 *
 * @param props - Pill props.
 * @param props.ink - Spot ink for the pills (defaults to neutral ink).
 * @param props.items - Choices in print order.
 * @param props.label - Accessible name of the set.
 * @param props.onChange - Called with the chosen keys after a press.
 * @param props.value - Chosen keys.
 * @returns Group of toggle pills.
 */
export function PillGroup<T extends string>(
  { ink = "ink", items, label, onChange, value }: PillGroupProps<T>,
) {
  const chosen = new Set(value)
  const variant = ink === "ink" ? "soft" : ink
  return (
    <div
      role="group"
      aria-label={label}
      className="flex min-w-0 flex-wrap gap-x-xs gap-y-s py-[0.375rem]"
    >
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          aria-pressed={chosen.has(item.key)}
          className={controlClass({ shape: "pill", variant })}
          onClick={() =>
            onChange(
              items
                .map((candidate) => candidate.key)
                .filter((key) =>
                  key === item.key ? !chosen.has(key) : chosen.has(key)
                ),
            )}
        >
          <span className="min-w-0 whitespace-normal wrap-anywhere">
            {item.label}
          </span>
        </button>
      ))}
    </div>
  )
}
