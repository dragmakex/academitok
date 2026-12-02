import { cx } from "@/design-system/foundation/classes"
import type { ReactNode } from "react"

const metaClass =
  "font-label text-[0.62rem] font-bold uppercase tracking-[0.14em] text-ink-muted"

type MastheadProps = {
  readonly left?: ReactNode | undefined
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
 * @param props - Nameplate props.
 * @param props.left - Folio line, left cell (edition, number).
 * @param props.right - Folio line, right cell (position, notice).
 * @param props.section - Section slug: left of the wordmark on a page, an ink
 * tab under it on the banner.
 * @param props.trailing - Optional control printed right of the wordmark.
 * @param props.variant - Full nameplate or the persistent banner strip.
 * @returns A newspaper nameplate band.
 */
export function Masthead(
  { left, right, section, trailing, variant = "page" }: MastheadProps,
) {
  if (variant === "banner") {
    return (
      <header className="w-full shrink-0 border-b-2 border-ink px-14 pb-xs pt-[max(0.5rem,env(safe-area-inset-top))] text-center max-md:bg-[url('/newsprint.webp')] max-md:bg-cover max-md:bg-center md:px-l">
        <a
          className="font-masthead text-[clamp(1.85rem,min(8vw,7vh),5.5rem)] leading-none tracking-tight text-ink no-underline"
          href="/"
        >
          AcademiTok
        </a>
        {section === undefined ? null : (
          <p className="m-0 mt-2xs leading-none">
            <span className="inline-block bg-ink px-xs py-[0.3em] font-label text-[clamp(0.6rem,1vmin,1.2rem)] font-bold uppercase leading-none tracking-[0.3em] text-paper">
              {section}
            </span>
          </p>
        )}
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
