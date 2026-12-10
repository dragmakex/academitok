import { Button } from "@/design-system/components/Button"
import { IconButton } from "@/design-system/components/IconButton"
import { LinkButton } from "@/design-system/components/LinkButton"
import { ReactionButton } from "@/design-system/components/ReactionButton"
import { cx } from "@/design-system/foundation/classes"
import { controlClass } from "@/design-system/foundation/control"
import {
  dimmed,
  drag,
  fade,
  heartHoldMs,
  rem,
  scale,
  spring,
  travel,
} from "@/design-system/foundation/motion"
import { enterFrom, useMotion } from "@/design-system/foundation/MotionProvider"
import {
  ArrowLeft,
  Bookmark,
  ChevronDown,
  ChevronUp,
  EyeOff,
  Heart,
  Share,
} from "lucide-react"
import { AnimatePresence, useDragControls, useIsPresent } from "motion/react"
import * as m from "motion/react-m"
import {
  forwardRef,
  type MouseEvent,
  type TouchEvent,
  useEffect,
  useRef,
  useState,
} from "react"

const metaClass = "font-label text-meta font-bold uppercase text-ink-muted"

/* A printed tag: the pill a deck tag is pressed as, without the press. */
const tagClass =
  "inline-flex h-[2rem] max-w-full items-center rounded-full border border-rule-soft px-s font-label text-meta font-bold uppercase text-ink-muted"

/* The slide's text column: one readable measure, centred on the sheet. */
const columnClass = "mx-auto w-full max-w-[44rem]"

const gutterClass = "px-[clamp(1rem,2.5vw,3rem)]"

/** Horizontal travel, in CSS pixels, that turns a touch into a swipe. */
const swipeDistance = 64

/** Longest gap between the two taps of a double tap. */
const doubleTapMs = 300

/** Farthest the second tap of a double tap may land from the first. */
const doubleTapSlop = 24

type ActionHandlers = {
  readonly onLike: () => void
  /**
   * A double tap on the sheet: likes, and never takes a like back. Returns
   * whether the paper is liked once the tap is taken; the heart is printed
   * only then, so a tap that could not like prints nothing.
   */
  readonly onDoubleTap: () => boolean
  readonly onBookmark: () => void
  readonly onShare: () => void
  readonly onHide: () => void
  readonly onOpenSite: () => void
  readonly onPrevious: () => void
  readonly onNext: () => void
  /** A tag pressed on the sheet: narrow the deck to it. */
  readonly onTag: (tag: string) => void
}

type PaperIdentity = {
  readonly id: string
  readonly title: string
  readonly abstract: string
  readonly citations: number
  readonly readMinutes: number
  readonly topics: ReadonlyArray<string>
  readonly externalUrl: string | undefined
  /** Where the paper was published, printed by name. */
  readonly venue: string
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
  /**
   * Whether this clipping is the page being read. Its text rests a little
   * low and dimmed until it is, and settles as it becomes the page.
   */
  readonly current?: boolean | undefined
  /** The reader hid this clipping: its text slides away before the deck moves on. */
  readonly leaving?: boolean | undefined
  /** Called once a leaving clipping's text is gone. */
  readonly onLeft?: (() => void) | undefined
  /** First visit on a touch screen: says how a swipe opens the paper. */
  readonly openHint?: boolean | undefined
}

type CompactPaperSlideProps = PaperMeta & {
  readonly variant: "compact"
  readonly filedByOthers?: number | undefined
  readonly onUnsave: () => void
  /** The reader followed the headline to the paper's own site. */
  readonly onOpenSite?: (() => void) | undefined
}

type PaperSlideProps = DeckPaperSlideProps | CompactPaperSlideProps

/**
 * Prints a clipping's tags as pills on exactly one line. Pills that would
 * wrap are cut whole, so the row never takes height from the abstract; on a
 * short screen the row goes first. Given `onTag`, each pill is pressable.
 * @param props - Tag line props.
 * @param props.tags - Tags in print order.
 * @param props.onTag - Called with a pressed tag; absent, the tags are print.
 * @returns One clipped row of tags, or nothing when there are none.
 */
function TagLine(
  { onTag, tags }: {
    readonly tags: ReadonlyArray<string>
    readonly onTag?: ((tag: string) => void) | undefined
  },
) {
  if (tags.length === 0) {
    return null
  }

  // 44pt tall with 6pt above and below a 32pt pill: the first line and its
  // hit area fit, a wrapped second line starts below the clip.
  return (
    <ul
      aria-label="Tags"
      className="mt-xs m-0 flex h-touch shrink-0 list-none flex-wrap gap-x-2xs gap-y-s overflow-hidden px-0 py-[0.375rem] short:hidden"
    >
      {tags.map((tag) => (
        <li key={tag} className="flex max-w-full">
          {onTag === undefined
            ? (
              <span className={tagClass}>
                <span className="truncate">
                  {tag}
                </span>
              </span>
            )
            : (
              <button
                type="button"
                aria-label={`Show papers tagged ${tag}`}
                className={controlClass({ shape: "pill", variant: "soft" })}
                onClick={() => onTag(tag)}
              >
                <span className="truncate">
                  {tag}
                </span>
              </button>
            )}
        </li>
      ))}
    </ul>
  )
}

/**
 * Whether a pointer landed on a control of its own, which keeps its taps.
 * @param target - Event target.
 * @returns True inside a button or a link.
 */
const onControl = (target: EventTarget) =>
  target instanceof Element && target.closest("a, button") !== null

/**
 * Renders one paper as a broadsheet clipping: a front-page slide in the deck,
 * a ruled list row in the saved shelf.
 *
 * The deck slide is read, not pressed: only its controls act. A double tap
 * (double click) on the sheet likes the paper; on a touch screen a swipe to
 * the left opens the source, as the "Read the paper" link does.
 * A double tap that liked prints a heart where it landed, and while a finger
 * swipes toward the source the text follows it.
 *
 * @param props - Paper metadata plus either deck handlers or an unsave action.
 * @param props.id - Paper identifier, used for the heading id.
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
    const touchStart = useRef<{ x: number; y: number } | null>(null)
    const lastTap = useRef<{ x: number; y: number; at: number } | null>(null)
    const lastPointer = useRef<string>("mouse")
    const abstractText = props.abstract
    const deckSkeleton = props.variant === "compact" ? true : props.skeleton
    const motion = useMotion()
    const present = useIsPresent()
    const dragControls = useDragControls()
    const [hearts, setHearts] = useState<
      ReadonlyArray<
        { readonly id: number; readonly x: number; readonly y: number }
      >
    >([])
    const heartTimers = useRef(new Set<number>())
    const nextHeart = useRef(0)
    const leaving = props.variant !== "compact" && props.leaving === true
    const onLeft = props.variant === "compact" ? undefined : props.onLeft
    const onLeftRef = useRef(onLeft)
    onLeftRef.current = onLeft

    useEffect(() => {
      const timers = heartTimers.current
      return () => {
        for (const timer of timers) {
          window.clearTimeout(timer)
        }
      }
    }, [])

    // Nothing can slide away until the engine is here: the deck moves on at once.
    useEffect(() => {
      if (leaving && !motion.ready) {
        onLeftRef.current?.()
      }
    }, [leaving, motion.ready])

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
        externalUrl,
        filedByOthers,
        onOpenSite,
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

      const gone = motion.reduce
        ? { opacity: 0 }
        : { opacity: 0, x: rem(-travel.nudge) }

      return (
        <m.article
          ref={ref}
          aria-labelledby={headlineId}
          // A row on its way out cannot be removed twice.
          inert={!present}
          className="min-w-0 wrap-anywhere border-t border-rule-soft bg-paper py-m text-ink first:border-t-0"
          layout="position"
          initial={enterFrom(motion, gone)}
          animate={{ opacity: 1, x: 0 }}
          exit={gone}
          transition={spring.surface}
        >
          <p className={cx("m-0", metaClass)}>
            {topics[0] ?? "Research"}
          </p>
          <h2
            id={headlineId}
            className="mt-2xs m-0 font-display text-[clamp(1.25rem,2.4vw,1.6rem)] leading-[1.08] font-bold tracking-[-0.015em]"
          >
            {externalUrl === undefined ? title : (
              <a
                className="text-ink no-underline hover:underline focus-visible:outline-[0.125rem] focus-visible:outline-ink"
                href={externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onOpenSite}
              >
                {title}
              </a>
            )}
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
              {venue} · {year} · {siteLabel} · {citations} citations ·{" "}
              {readMinutes} min abstract · {accessLabel}
              {filedByOthers === undefined || filedByOthers === 0
                ? null
                : ` · Also saved by ${filedByOthers} ${
                  filedByOthers === 1 ? "reader" : "readers"
                }`}
            </p>
            <div className="mt-2xs flex flex-wrap items-center gap-x-l">
              <Button
                variant="ghost"
                onClick={onUnsave}
                aria-label={`Remove ${title} from saved`}
              >
                Remove
              </Button>
            </div>
          </div>
        </m.article>
      )
    }

    const {
      abstract,
      actions,
      bookmarked,
      byline,
      citations,
      externalUrl,
      liked,
      readMinutes,
      skeleton,
      tags,
      title,
      topics,
      venue,
    } = props
    const current = props.current ?? true

    /**
     * Prints a heart at a point of the viewport, then lets it fade.
     * @param sheet - The slide the point is on.
     * @param clientX - Viewport x of the tap.
     * @param clientY - Viewport y of the tap.
     */
    const printHeart = (sheet: Element, clientX: number, clientY: number) => {
      const box = sheet.getBoundingClientRect()
      const id = nextHeart.current++
      setHearts((printed) => [
        ...printed,
        { id, x: clientX - box.left, y: clientY - box.top },
      ])
      const timer = window.setTimeout(() => {
        heartTimers.current.delete(timer)
        setHearts((printed) => printed.filter((heart) => heart.id !== id))
      }, heartHoldMs)
      heartTimers.current.add(timer)
    }

    // A mouse double click; touch and pen are read from their own taps, so
    // a browser that also synthesises `dblclick` from them cannot like twice.
    const onDoubleClick = (event: MouseEvent<HTMLElement>) => {
      if (
        lastPointer.current === "mouse"
        && !onControl(event.target)
        && actions.onDoubleTap()
      ) {
        printHeart(event.currentTarget, event.clientX, event.clientY)
      }
    }
    const onTouchStart = (event: TouchEvent<HTMLElement>) => {
      const touch = event.touches[0]
      touchStart.current = event.touches.length === 1 && touch !== undefined
        ? { x: touch.clientX, y: touch.clientY }
        : null
    }
    const onTouchEnd = (event: TouchEvent<HTMLElement>) => {
      const start = touchStart.current
      const touch = event.changedTouches[0]
      touchStart.current = null
      if (start === null || touch === undefined) {
        return
      }
      const dx = touch.clientX - start.x
      const dy = touch.clientY - start.y

      if (
        dx <= -swipeDistance
        && Math.abs(dy) < Math.abs(dx) / 2
        && externalUrl !== undefined
      ) {
        lastTap.current = null
        window.open(externalUrl, "_blank", "noopener,noreferrer")
        actions.onOpenSite()
        return
      }

      if (
        Math.hypot(dx, dy) > doubleTapSlop || onControl(event.target)
      ) {
        lastTap.current = null
        return
      }
      const now = event.timeStamp
      const previous = lastTap.current
      if (
        previous !== null
        && now - previous.at <= doubleTapMs
        && Math.hypot(touch.clientX - previous.x, touch.clientY - previous.y)
          <= doubleTapSlop
      ) {
        lastTap.current = null
        if (actions.onDoubleTap()) {
          printHeart(event.currentTarget, touch.clientX, touch.clientY)
        }
        return
      }
      lastTap.current = { x: touch.clientX, y: touch.clientY, at: now }
    }

    return (
      <article
        ref={ref}
        aria-labelledby={headlineId}
        // Removed from the deck, it stays until its text is gone; nothing on it acts.
        inert={!present}
        className="relative flex h-full min-h-full min-w-0 wrap-anywhere touch-pan-y touch-pinch-zoom snap-start snap-always flex-col text-ink"
        onPointerDown={(event) => {
          lastPointer.current = event.pointerType
          // Under a finger the text follows a swipe toward the source.
          if (event.pointerType === "touch" && !onControl(event.target)) {
            dragControls.start(event)
          }
        }}
        onDoubleClick={onDoubleClick}
        onMouseDown={(event) => {
          // A double click likes; it must not also select a word.
          if (event.detail > 1) {
            event.preventDefault()
          }
        }}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        {skeleton
          ? (
            <div
              className={cx(
                "flex flex-1 items-center justify-center",
                metaClass,
              )}
            >
              Setting the next paper…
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
                <m.div
                  className={cx("flex min-h-0 flex-1 flex-col", columnClass)}
                  variants={{
                    page: { opacity: 1, x: 0, y: 0 },
                    away: {
                      opacity: dimmed,
                      x: 0,
                      y: motion.reduce ? 0 : rem(travel.settle),
                    },
                    left: {
                      opacity: 0,
                      x: motion.reduce ? 0 : rem(-travel.leave),
                    },
                  }}
                  initial={enterFrom(motion, { opacity: 0 })}
                  animate={leaving ? "left" : current ? "page" : "away"}
                  exit="left"
                  transition={spring.settle}
                  onAnimationComplete={(definition) => {
                    // Still in the deck with its text gone: move the deck on.
                    if (definition === "left" && present) {
                      onLeft?.()
                    }
                  }}
                  // Only the page being read is dragged: a draggable element
                  // is measured on every render.
                  drag={current && !motion.reduce && externalUrl !== undefined
                    ? "x"
                    : false}
                  dragControls={dragControls}
                  dragListener={false}
                  dragDirectionLock
                  dragConstraints={{ left: 0, right: 0 }}
                  dragElastic={{ left: drag.pull, right: 0 }}
                  dragTransition={drag.release}
                >
                  <p className="m-0 shrink-0 font-label text-control font-bold uppercase tracking-[0.2em] short:hidden">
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
                    className="mt-s line-clamp-8 shrink-0 m-0 max-w-[27ch] font-display text-[clamp(1.2rem,min(4.2vh,5.5vw),2.85rem)] font-bold leading-[1.06] tracking-[-0.02em] md:line-clamp-7 short:mt-2xs short:line-clamp-3 short:max-w-[48ch]"
                  >
                    {title}
                  </h2>

                  <p className="mt-xs m-0 shrink-0 font-body text-[clamp(0.85rem,min(2.1vh,3.5vw),1.15rem)] leading-[1.3] text-ink-muted">
                    {byline}
                  </p>
                  <p
                    className={cx(
                      "mt-2xs m-0 shrink-0 short:hidden",
                      metaClass,
                    )}
                  >
                    {venue}
                  </p>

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

                  <TagLine tags={tags} onTag={actions.onTag} />

                  {externalUrl === undefined
                    ? null
                    : (
                      <div className="mt-xs shrink-0 short:hidden">
                        <LinkButton
                          variant="ghost"
                          href={externalUrl}
                          target="_blank"
                          aria-label="Open paper source in a new tab"
                          onClick={actions.onOpenSite}
                        >
                          Read the paper →
                        </LinkButton>
                      </div>
                    )}
                </m.div>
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
                    <ReactionButton
                      ink="red"
                      icon={Heart}
                      label={liked ? "Unlike paper" : "Like paper"}
                      pressed={liked}
                      onClick={actions.onLike}
                    />
                    <ReactionButton
                      ink="blue"
                      icon={Bookmark}
                      label={bookmarked ? "Remove saved paper" : "Save paper"}
                      pressed={bookmarked}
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
        {/* Above the rail and the "Read the paper" line; it takes no press. */}
        <AnimatePresence>
          {props.openHint === true && externalUrl !== undefined && !skeleton
            ? (
              <m.p
                role="note"
                className="pointer-events-none absolute right-[clamp(1rem,2.5vw,3rem)] bottom-[calc(7.75rem+env(safe-area-inset-bottom))] z-10 m-0 inline-flex max-w-[calc(100%-2rem)] items-center gap-xs rounded-full bg-ink px-m py-xs font-label text-control font-bold uppercase tracking-[0.12em] text-paper short:bottom-[calc(4.5rem+env(safe-area-inset-bottom))]"
                initial={enterFrom(motion, { opacity: 0 })}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={fade.calm}
              >
                <span className="inline-flex motion-safe:animate-nudge">
                  <ArrowLeft aria-hidden="true" size="1rem" strokeWidth={2} />
                </span>
                Swipe left to read the paper
              </m.p>
            )
            : null}
        </AnimatePresence>
        <AnimatePresence>
          {hearts.map((heart) => (
            <m.span
              key={heart.id}
              aria-hidden="true"
              className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 text-ink-red"
              style={{ left: heart.x, top: heart.y }}
              initial={enterFrom(
                motion,
                motion.reduce
                  ? { opacity: 0 }
                  : { opacity: 0, scale: scale.pop },
              )}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, transition: fade.calm }}
              transition={{ ...spring.playful, opacity: fade.quick }}
            >
              <Heart fill="currentColor" size="5rem" strokeWidth={0} />
            </m.span>
          ))}
        </AnimatePresence>
      </article>
    )
  },
)
