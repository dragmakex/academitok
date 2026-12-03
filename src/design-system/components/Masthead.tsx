import { cx } from "@/design-system/foundation/classes"
import type { ReactNode } from "react"

const metaClass =
  "font-label text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-muted"

/** The control that opens the reading desk, and whether the desk is open. */
export type MastheadMenu = {
  readonly open: boolean
  readonly onToggle: () => void
}

type MastheadProps = {
  readonly left?: ReactNode | undefined
  /** Banner only: prints the desk opener in the band, left of the wordmark. */
  readonly menu?: MastheadMenu | undefined
  readonly right?: ReactNode | undefined
  readonly section?: ReactNode | undefined
  readonly trailing?: ReactNode | undefined
  /** `banner` is the narrow strip that stays above a full-screen surface. */
  readonly variant?: "page" | "banner" | undefined
}

/**
 * Renders the nameplate every printed page shares: a folio line over a centred
 * blackletter wordmark, closed by a heavy rule.
 *
 * In the `banner` variant it keeps only the wordmark, so it can hold the top of
 * a swipe deck without eating a slide's worth of space; a section, when given,
 * is printed once as an ink tab under the wordmark.
 *
 * The banner is a three-column band: opener, wordmark, an empty column of the
 * opener's width. Below 64rem the desk opener is a cell of that band, so it can
 * neither cover the wordmark nor hang over the rule whatever height the band
 * takes. From 64rem up there is a margin beside the sheet, and the opener is
 * pinned to the left edge at mid-height instead.
 *
 * @param props - Nameplate props.
 * @param props.left - Folio line, left cell (edition, number).
 * @param props.menu - Desk opener state and toggle, banner only.
 * @param props.right - Folio line, right cell (position, notice).
 * @param props.section - Section slug: left of the wordmark on a page, an ink
 * tab under it on the banner.
 * @param props.trailing - Optional control printed right of the wordmark.
 * @param props.variant - Full nameplate or the persistent banner strip.
 * @returns A newspaper nameplate band.
 */
export function Masthead(
  { left, menu, right, section, trailing, variant = "page" }: MastheadProps,
) {
  if (variant === "banner") {
    return (
      <header className="grid w-full shrink-0 grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-x-xs border-b-2 border-ink pb-xs pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] text-center max-md:bg-[url('/newsprint.webp')] max-md:bg-cover max-md:bg-center">
        <div>
          {menu === undefined ? null : (
            <button
              type="button"
              aria-label={menu.open
                ? "Close filters"
                : "Open filters"}
              aria-pressed={menu.open}
              className="grid size-11 cursor-pointer place-items-center border border-ink bg-paper text-ink hover:bg-ink hover:text-paper focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-[-2px] lg:fixed lg:left-[max(0.5rem,env(safe-area-inset-left))] lg:top-1/2 lg:z-30 lg:w-8 lg:-translate-y-1/2"
              onClick={menu.onToggle}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                width="1.125rem"
                height="1.125rem"
                fill="none"
                stroke="currentColor"
              >
                <path d="M3 5h14M3 10h14M3 15h14" />
              </svg>
            </button>
          )}
        </div>
        <div className="min-w-0">
          <a
            className="font-masthead text-[clamp(1.85rem,min(8vw,7vh),5.5rem)] leading-none tracking-tight text-ink no-underline"
            href="/"
          >
            AcademiTok
          </a>
          {section === undefined
            ? null
            : (
              <p className="m-0 mt-2xs leading-none">
                <span className="inline-block bg-ink px-xs py-[0.3em] font-label text-[clamp(0.6rem,1vmin,1.2rem)] font-bold uppercase leading-none tracking-[0.3em] text-paper">
                  {section}
                </span>
              </p>
            )}
        </div>
      </header>
    )
  }

  return (
    <header className="border-b-2 border-ink px-[clamp(1rem,4vw,2.5rem)] pt-[max(0.75rem,env(safe-area-inset-top))] pb-xs">
      <div className="flex items-baseline justify-between gap-m border-b border-rule-soft pb-2xs">
        <span className={metaClass}>
          {left}
        </span>
        <span className={metaClass}>
          {right}
        </span>
      </div>
      <div className="mt-2xs grid grid-cols-3 items-end gap-m">
        <span className={metaClass}>
          {section}
        </span>
        <a
          className="justify-self-center font-masthead text-[clamp(2.3rem,7vw,4.6rem)] leading-[0.8] tracking-[-0.03em] text-ink no-underline hover:text-ink-muted focus-visible:outline-2 focus-visible:outline-ink"
          href="/"
        >
          AcademiTok
        </a>
        <span className={cx(metaClass, "justify-self-end")}>
          {trailing}
        </span>
      </div>
    </header>
  )
}
