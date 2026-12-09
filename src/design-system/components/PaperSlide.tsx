import { Button } from "@/design-system/components/Button"
import { IconButton } from "@/design-system/components/IconButton"
import { LinkButton } from "@/design-system/components/LinkButton"
import { cx } from "@/design-system/foundation/classes"
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  EyeOff,
  Heart,
  Share,
} from "lucide-react"
import { forwardRef, useEffect, useRef } from "react"

const metaClass = "font-label text-meta font-bold uppercase text-ink-muted"

/* Inverted ink label: the one mark a clipping earns from its venue. */
const stampClass =
  "inline-block shrink-0 bg-ink px-2xs font-label text-meta font-bold uppercase leading-[1.6] text-paper"

const tagClass =
  "block h-[1.4rem] max-w-full truncate border border-rule-soft px-2xs font-label text-meta font-bold uppercase leading-[calc(1.4rem-2px)] text-ink-muted"

/* The slide's text column: one readable measure, centred on the sheet. */
const columnClass = "mx-auto w-full max-w-[44rem]"

const gutterClass = "px-[clamp(1rem,2.5vw,3rem)]"

type ActionHandlers = {
  readonly onLike: () => void
  readonly onBookmark: () => void
  readonly onShare: () => void
  readonly onHide: () => void
  readonly onOpenSite: () => void
  readonly onPrevious: () => void
  readonly onNext: () => void
}

type PaperIdentity = {
  readonly id: string
  readonly title: string
  readonly abstract: string
  readonly citations: number
  readonly readMinutes: number
  readonly topics: ReadonlyArray<string>
  readonly externalUrl: string | undefined
  readonly venue: string
  /** Prints the "Established journal" stamp beside the venue. */
  readonly establishedJournal: boolean
  readonly tags: ReadonlyArray<string>
}

type PaperMeta = PaperIdentity & {
  readonly authors: string
  readonly year: number
  readonly accessLabel: string
  readonly siteLabel: string
}

type DeckPaperSlideProps = PaperIdentity & {
  readonly variant?: "deck" | undefined
  /** First authors and year, set under the headline. */
  readonly byline: string
  readonly liked: boolean
  readonly bookmarked: boolean
  readonly actions: ActionHandlers
  readonly position: number
  readonly total: number
  readonly skeleton: boolean
}

type CompactPaperSlideProps = PaperMeta & {
  readonly variant: "compact"
  readonly filedByOthers?: number | undefined
  readonly onUnsave: () => void
}

type PaperSlideProps = DeckPaperSlideProps | CompactPaperSlideProps

/**
 * Prints a clipping's tags on exactly one line. Tags that would wrap are cut
 * whole, so the row never takes height from the abstract; on a short screen
 * the row goes first.
 * @param props - Tag line props.
 * @param props.tags - Tags in print order.
 * @returns One clipped row of tags, or nothing when there are none.
 */
function TagLine({ tags }: { readonly tags: ReadonlyArray<string> }) {
  if (tags.length === 0) {
    return null
  }

  return (
    <ul
      aria-label="Tags"
      className="mt-xs m-0 flex h-[1.4rem] shrink-0 list-none flex-wrap gap-x-2xs gap-y-s overflow-hidden p-0 short:hidden"
    >
      {tags.map((tag) => (
        <li key={tag} className={tagClass}>
          {tag}
        </li>
      ))}
    </ul>
  )
}

/**
 * Renders one paper as a broadsheet clipping: a front-page slide in the deck,
 * a ruled list row in the saved shelf.
 *
 * @param props - Paper metadata plus either deck handlers or an unsave action.
 * @param props.id - Paper identifier, used for the permalink and heading id.
 * @param props.title - Paper headline.
 * @param props.actions - Deck action handlers.
 * @param props.onUnsave - Compact variant's unsave handler.
 * @returns A deck slide or a compact clipping row.
 */
export const PaperSlide = forwardRef<HTMLElement, PaperSlideProps>(
  function PaperSlide(props, ref) {
    const headlineId = `paper-headline-${
      props.id.replaceAll(/[^a-zA-Z0-9_-]/g, "-")
    }`
    const abstractBoxRef = useRef<HTMLParagraphElement | null>(null)
    const abstractTextRef = useRef<HTMLSpanElement | null>(null)
    const abstractText = props.abstract
    const deckSkeleton = props.variant === "compact" ? true : props.skeleton

    /*
     * Fit the abstract to the height the slide actually leaves. A fixed line
     * clamp either strands white space on tall screens or cuts a line mid-glyph
     * when the headline is long; the wrapper owns the flex height and the span
     * gets the exact number of lines that height can hold.
     */
    useEffect(() => {
      const box = abstractBoxRef.current
      const text = abstractTextRef.current
      if (box === null || text === null) {
        return
      }
      const fit = () => {
        const lineHeight = Number.parseFloat(getComputedStyle(text).lineHeight)
        if (!Number.isFinite(lineHeight) || lineHeight <= 0) {
          return
        }
        const lines = Math.max(
          1,
          Math.floor((box.clientHeight - 2) / lineHeight),
        )
        text.style.setProperty("-webkit-line-clamp", String(lines))
      }
      fit()
      const observer = new ResizeObserver(fit)
      observer.observe(box)
      return () => observer.disconnect()
    }, [abstractText, deckSkeleton])

    if (props.variant === "compact") {
      const {
        abstract,
        authors,
        establishedJournal,
        externalUrl,
        filedByOthers,
        id,
        onUnsave,
        tags,
        title,
        topics,
        venue,
        year,
        siteLabel,
        citations,
        readMinutes,
        accessLabel,
      } = props

      return (
        <article
          ref={ref}
          aria-labelledby={headlineId}
          className="border-t border-rule-soft bg-paper py-m text-ink first:border-t-0"
        >
          <p className={cx("m-0", metaClass)}>
            {topics[0] ?? "Research"}
          </p>
          <h2
            id={headlineId}
            className="mt-2xs m-0 font-display text-[clamp(1.25rem,2.4vw,1.6rem)] leading-[1.08] font-bold tracking-[-0.015em]"
          >
            <a
              className="text-ink no-underline hover:underline focus-visible:outline-[0.125rem] focus-visible:outline-ink"
              href={`/paper/${encodeURIComponent(id)}`}
            >
              {title}
            </a>
          </h2>
          <p className="mt-xs m-0 line-clamp-2 max-w-[62ch] font-body text-[0.95rem] leading-[1.4] text-ink-muted">
            {abstract}
          </p>
          <TagLine tags={tags} />
          <div className="mt-xs border-t border-rule-soft pt-2xs">
            <p className="m-0 font-body text-[0.9rem] leading-[1.35]">
              {authors}
            </p>
            <p className={cx("mt-2xs m-0", metaClass)}>
              {establishedJournal
                ? (
                  <>
                    <span className={stampClass}>
                      Established journal
                    </span>
                    {" "}
                  </>
                )
                : null}
              {venue} · {year} · {siteLabel} · {citations} citations ·{" "}
              {readMinutes} min abstract · {accessLabel}
              {filedByOthers === undefined || filedByOthers === 0
                ? null
                : ` · Also saved by ${filedByOthers} ${
                  filedByOthers === 1 ? "reader" : "readers"
                }`}
            </p>
            <div className="mt-2xs flex flex-wrap items-center gap-x-l">
              {externalUrl === undefined
                ? null
                : (
                  <LinkButton
                    variant="ghost"
                    href={externalUrl}
                    target="_blank"
                    aria-label={`Open source for ${title} in a new tab`}
                  >
                    Source
                  </LinkButton>
                )}
              <Button
                variant="ghost"
                onClick={onUnsave}
                aria-label={`Remove ${title} from saved`}
              >
                Remove
              </Button>
            </div>
          </div>
        </article>
      )
    }

    const {
      abstract,
      actions,
      bookmarked,
      byline,
      citations,
      establishedJournal,
      externalUrl,
      liked,
      readMinutes,
      skeleton,
      tags,
      title,
      topics,
      venue,
    } = props

    return (
      <article
        ref={ref}
        aria-labelledby={headlineId}
        className="relative flex h-full min-h-full snap-start snap-always flex-col text-ink"
        onDoubleClick={actions.onLike}
      >
        {skeleton
          ? (
            <div
              className={cx(
                "flex flex-1 items-center justify-center",
                metaClass,
              )}
            >
              Setting the next clipping…
            </div>
          )
          : (
            <>
              <div
                className={cx(
                  "flex min-h-0 flex-1 flex-col overflow-hidden pt-[clamp(1.1rem,3dvh,3rem)] pb-s short:pt-s",
                  gutterClass,
                )}
              >
                <a
                  className={cx(
                    "flex min-h-0 flex-1 flex-col text-ink no-underline focus-visible:outline-[0.125rem] focus-visible:outline-offset-[0.25rem] focus-visible:outline-ink",
                    columnClass,
                  )}
                  href={externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={externalUrl === undefined
                    ? undefined
                    : actions.onOpenSite}
                  aria-label="Open paper source in a new tab"
                >
                  <p className="m-0 shrink-0 font-label text-control font-bold uppercase tracking-[0.2em]">
                    {topics[0] ?? "Research"}
                    <span className="text-ink-muted">
                      {"  ·  "}
                      {citations} {citations === 1 ? "citation" : "citations"}
                      {"  ·  "}
                      {readMinutes} min read
                    </span>
                  </p>

                  <h2
                    id={headlineId}
                    className="mt-s line-clamp-8 shrink-0 m-0 max-w-[27ch] overflow-wrap-anywhere font-display text-[clamp(1.2rem,min(4.2vh,5.5vw),2.85rem)] font-bold leading-[1.06] tracking-[-0.02em] md:line-clamp-7 short:mt-2xs short:line-clamp-3 short:max-w-[48ch]"
                  >
                    {title}
                  </h2>

                  <p className="mt-xs m-0 shrink-0 font-body text-[clamp(0.85rem,min(2.1vh,3.5vw),1.15rem)] leading-[1.3] text-ink-muted">
                    {byline}
                  </p>
                  {establishedJournal
                    ? (
                      <p
                        className={cx(
                          "mt-2xs m-0 flex shrink-0 flex-wrap items-center gap-x-xs gap-y-2xs",
                          metaClass,
                        )}
                      >
                        <span className={stampClass}>
                          Established journal
                        </span>
                        {venue}
                      </p>
                    )
                    : null}

                  <p
                    ref={abstractBoxRef}
                    className="mt-s min-h-0 flex-1 m-0 overflow-hidden text-left font-body text-[clamp(0.92rem,min(2.4vh,3.8vw),1.35rem)] leading-[1.45] md:text-justify md:[text-align-last:left] short:mt-xs"
                  >
                    <span
                      ref={abstractTextRef}
                      className="line-clamp-5 [@media(min-height:680px)]:line-clamp-7 [@media(min-height:820px)]:line-clamp-8"
                    >
                      {abstract}
                    </span>
                  </p>

                  <TagLine tags={tags} />

                  {externalUrl === undefined
                    ? null
                    : (
                      <p className="mt-m shrink-0 pt-2xs m-0 font-label text-control font-bold uppercase text-ink-muted short:hidden">
                        Read the paper →
                      </p>
                    )}
                </a>
              </div>

              <div
                className={cx(
                  "shrink-0 border-t border-rule-soft bg-paper pt-xs pb-[max(0.5rem,env(safe-area-inset-bottom))]",
                  gutterClass,
                )}
              >
                <div
                  className={cx(
                    "flex items-center justify-between gap-2xs",
                    columnClass,
                  )}
                >
                  <div
                    role="group"
                    aria-label="Paper actions"
                    className="flex items-center gap-2xs sm:gap-xs"
                  >
                    <IconButton
                      variant="soft"
                      icon={Heart}
                      label={liked ? "Unlike paper" : "Like paper"}
                      aria-pressed={liked}
                      onClick={actions.onLike}
                    />
                    <IconButton
                      variant="soft"
                      icon={Bookmark}
                      label={bookmarked ? "Remove saved paper" : "Save paper"}
                      aria-pressed={bookmarked}
                      onClick={actions.onBookmark}
                    />
                    <IconButton
                      variant="soft"
                      icon={Share}
                      label="Share paper"
                      onClick={actions.onShare}
                    />
                    <IconButton
                      variant="soft"
                      icon={EyeOff}
                      label="Hide paper"
                      onClick={actions.onHide}
                    />
                  </div>

                  <div
                    role="group"
                    aria-label="Paper navigation"
                    className="flex items-center"
                  >
                    <IconButton
                      variant="plain"
                      icon={ChevronUp}
                      label="Previous paper"
                      onClick={actions.onPrevious}
                    />
                    <IconButton
                      variant="plain"
                      icon={ChevronDown}
                      label="Next paper"
                      onClick={actions.onNext}
                    />
                  </div>
                </div>
              </div>
            </>
          )}
      </article>
    )
  },
)
