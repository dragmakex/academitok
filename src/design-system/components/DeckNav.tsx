import { controlClass } from "@/design-system/foundation/control"
import { Funnel, X } from "lucide-react"

/** One edition the reader can switch to, as a page of its own. */
export type DeckSection = {
  readonly label: string
  readonly href: string
  readonly current: boolean
}

/** One condition the deck is narrowed by, removable on its own. */
export type DeckFilter = {
  readonly key: string
  readonly label: string
  readonly onRemove: () => void
}

type DeckNavProps = {
  /** Editions in print order; the current one is marked as the page. */
  readonly sections: ReadonlyArray<DeckSection>
  /** Conditions the deck is narrowed by; none prints no second line. */
  readonly filters: ReadonlyArray<DeckFilter>
  /** Opens the filter sheet. */
  readonly onOpenFilters: () => void
  /** Drops every condition at once. */
  readonly onClearFilters: () => void
}

/**
 * The line under the nameplate: the editions as section tabs, the filter
 * opener at the trailing edge — a bare funnel, no word and no box — and,
 * while the deck is narrowed, a second line of what narrows it. That second
 * line is how a reader knows they are not reading the whole edition; each
 * pill removes its own condition. A phone on its side keeps the abstract
 * instead: there the filled funnel alone says the deck is narrowed.
 *
 * @param props - Navigation props.
 * @param props.filters - Active conditions.
 * @param props.onClearFilters - Clears every condition.
 * @param props.onOpenFilters - Opens the filter sheet.
 * @param props.sections - Edition tabs.
 * @returns Section tabs and the filter line.
 */
export function DeckNav(
  { filters, onClearFilters, onOpenFilters, sections }: DeckNavProps,
) {
  const filtered = filters.length > 0
  return (
    <nav
      aria-label="Editions and filters"
      className="mx-auto w-full shrink-0 border-b border-rule-soft bg-paper pr-[max(0.5rem,env(safe-area-inset-right))] pl-[max(0.5rem,env(safe-area-inset-left))] md:w-[min(92%,52rem)] md:border-x"
    >
      <div className="flex items-center justify-between gap-xs">
        <div className="flex items-center">
          {sections.map((section) => (
            <a
              key={section.href}
              href={section.href}
              aria-current={section.current ? "page" : undefined}
              className={controlClass({ shape: "compact", variant: "tab" })}
            >
              {section.label}
            </a>
          ))}
        </div>
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={filtered ? `Filters, ${filters.length} on` : "Filters"}
          title="Filters"
          className={controlClass({ variant: "ghost" })}
          onClick={onOpenFilters}
        >
          <Funnel
            aria-hidden="true"
            size="1.25rem"
            strokeWidth={1.75}
            fill={filtered ? "currentColor" : "none"}
          />
        </button>
      </div>
      {filtered
        ? (
          <div
            role="group"
            aria-label="Filtered by"
            className="flex items-center gap-xs overflow-x-auto short:hidden"
          >
            {filters.map((filter) => (
              <button
                key={filter.key}
                type="button"
                aria-label={`Remove filter ${filter.label}`}
                className={controlClass({
                  shape: "pill",
                  variant: "secondary",
                })}
                onClick={filter.onRemove}
              >
                <span className="truncate">
                  {filter.label}
                </span>
                <X aria-hidden="true" size="0.875rem" />
              </button>
            ))}
            <button
              type="button"
              className={controlClass({ shape: "pill", variant: "ghost" })}
              onClick={onClearFilters}
            >
              Clear
            </button>
          </div>
        )
        : null}
    </nav>
  )
}
