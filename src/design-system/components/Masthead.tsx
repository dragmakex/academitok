import { IconButton } from "@/design-system/components/IconButton"
import { LinkButton } from "@/design-system/components/LinkButton"
import { ChevronLeft, Menu } from "lucide-react"
import type { ReactNode } from "react"

const metaClass = "font-label text-meta font-bold uppercase text-ink-muted"

/** The control that opens the reading desk, and whether the desk is open. */
export type MastheadMenu = {
  readonly open: boolean
  readonly onToggle: () => void
}

/** Where a printed page's back control leads, named for that screen. */
export type MastheadBack = {
  readonly href: string
  readonly label: string
}

type MastheadProps = {
  /** Page only: the back control, top leading. */
  readonly back?: MastheadBack | undefined
  /** Page only: folio line, left cell (section). */
  readonly left?: ReactNode | undefined
  /** Banner only: the desk opener, left of the wordmark. */
  readonly menu?: MastheadMenu | undefined
  /** Page only: folio line, right cell (count). */
  readonly right?: ReactNode | undefined
  /** Banner only: an edition other than the front page, as an ink tab. */
  readonly section?: ReactNode | undefined
  /** The control at the trailing edge, opposite the opener or back control. */
  readonly trailing?: ReactNode | undefined
  /** `banner` is the narrow strip that stays above a full-screen surface. */
  readonly variant?: "page" | "banner" | undefined
}

/**
 * Renders the nameplate every printed screen shares: a centred blackletter
 * wordmark closed by a heavy rule, with navigation where Apple puts it —
 * leading edge to go back or open the desk, trailing edge for the screen's
 * one extra action.
 *
 * `banner` is a three-column band (opener, wordmark, trailing control) of
 * fixed 44pt side cells, so the wordmark stays centred and nothing can cover
 * it or hang over the rule, whatever height the band takes. `page` stacks a
 * toolbar row (back, trailing action), the wordmark, and a folio line.
 *
 * @param props - Nameplate props.
 * @param props.back - Back control, page only.
 * @param props.left - Folio line, left cell.
 * @param props.menu - Desk opener state and toggle, banner only.
 * @param props.right - Folio line, right cell.
 * @param props.section - Edition tab under the banner wordmark.
 * @param props.trailing - Control at the trailing edge.
 * @param props.variant - Full nameplate or the persistent banner strip.
 * @returns A newspaper nameplate band.
 */
export function Masthead(
  { back, left, menu, right, section, trailing, variant = "page" }:
    MastheadProps,
) {
  if (variant === "banner") {
    return (
      <header className="grid w-full shrink-0 grid-cols-[var(--spacing-touch)_minmax(0,1fr)_var(--spacing-touch)] items-center gap-x-xs border-b-[0.125rem] border-ink pt-[max(0.5rem,env(safe-area-inset-top))] pr-[max(0.5rem,env(safe-area-inset-right))] pb-xs pl-[max(0.5rem,env(safe-area-inset-left))] text-center max-md:bg-[url('/newsprint.webp')] max-md:bg-cover max-md:bg-center">
        <div>
          {menu === undefined ? null : (
            <IconButton
              icon={Menu}
              label={menu.open
                ? "Close the reading desk"
                : "Open the reading desk"}
              aria-expanded={menu.open}
              aria-haspopup="dialog"
              onClick={menu.onToggle}
            />
          )}
        </div>
        <div className="min-w-0">
          <a
            className="font-masthead text-[clamp(1.85rem,min(8vw,7vh),5.5rem)] leading-none tracking-tight text-ink no-underline focus-visible:outline-[0.125rem] focus-visible:outline-ink"
            href="/"
          >
            AcademiTok
          </a>
          {section === undefined
            ? null
            : (
              <p className="m-0 mt-2xs leading-none">
                <span className="inline-block bg-ink px-xs py-[0.3em] font-label text-meta font-bold uppercase leading-none tracking-[0.3em] text-paper">
                  {section}
                </span>
              </p>
            )}
        </div>
        <div>
          {trailing}
        </div>
      </header>
    )
  }

  return (
    <header className="border-b-[0.125rem] border-ink pt-[max(0.25rem,env(safe-area-inset-top))] pb-xs">
      {back === undefined && trailing === undefined
        ? null
        : (
          <div className="flex min-h-touch items-center justify-between gap-m">
            <div>
              {back === undefined
                ? null
                : (
                  <LinkButton
                    variant="ghost"
                    href={back.href}
                  >
                    <ChevronLeft aria-hidden="true" size="1rem" />
                    {back.label}
                  </LinkButton>
                )}
            </div>
            <div>
              {trailing}
            </div>
          </div>
        )}
      <div className="flex justify-center py-xs">
        <a
          className="font-masthead text-[clamp(2.3rem,7vw,4.6rem)] leading-[0.9] tracking-[-0.03em] text-ink no-underline hover:text-ink-muted focus-visible:outline-[0.125rem] focus-visible:outline-ink"
          href="/"
        >
          AcademiTok
        </a>
      </div>
      {left === undefined && right === undefined
        ? null
        : (
          <div className="flex items-baseline justify-between gap-m border-t border-rule-soft pt-2xs">
            <span className={metaClass}>
              {left}
            </span>
            <span className={metaClass}>
              {right}
            </span>
          </div>
        )}
    </header>
  )
}
