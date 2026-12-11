import { fade, spring } from "@/design-system/foundation/motion"
import {
  enterFrom,
  MotionProvider,
  useMotion,
} from "@/design-system/foundation/MotionProvider"
import { AnimatePresence, LayoutGroup } from "motion/react"
import * as m from "motion/react-m"
import {
  forwardRef,
  type HTMLAttributes,
  type ReactNode,
  type RefObject,
} from "react"
import { Masthead, type MastheadMenu } from "./Masthead"

type FeedDeckProps = Omit<HTMLAttributes<HTMLElement>, "className"> & {
  readonly announcement?: string | undefined
  readonly children: ReactNode
  /**
   * Names what the deck holds. When it changes (another filter, a state
   * slide giving way to papers), the old sheet fades out as the new one fades
   * in, and the new one opens on its first clipping.
   */
  readonly deckKey?: string | undefined
  /** Names an edition other than the front page, under the nameplate. */
  readonly edition?: string | undefined
  /** Desk opener, printed in the nameplate band. */
  readonly menu?: MastheadMenu | undefined
  /**
   * One-clipping-per-viewport snapping for the swipe feed. Form-like surfaces
   * (onboarding, states) must scroll freely, so they opt out.
   */
  readonly snap?: boolean | undefined
  /** Ref to the scroll container, for surfaces that reposition it (onboarding). */
  readonly scrollRef?: RefObject<HTMLDivElement | null> | undefined
  /** Control at the trailing edge of the nameplate band. */
  readonly trailing?: ReactNode | undefined
  /** Line under the nameplate (edition tabs and filters), outside the scroll. */
  readonly nav?: ReactNode | undefined
}

/**
 * One sheet of the deck: the scroll container the clippings snap in. A sheet
 * that replaces another fades in over it while the old one fades out. A
 * clipping taken out of the deck (hidden) stays in place until its text has
 * slid away, so the snap geometry changes only once nothing is left to see.
 * @param props - Sheet props.
 * @param props.children - Clippings, or a state slide.
 * @param props.scrollRef - Receives the scroll container element.
 * @param props.snap - Whether the sheet snaps one clipping per viewport.
 * @returns The scroll container.
 */
function DeckSheet(
  { children, scrollRef, snap }: {
    readonly children: ReactNode
    readonly scrollRef: RefObject<HTMLDivElement | null> | undefined
    readonly snap: boolean
  },
) {
  const motion = useMotion()
  return (
    <m.div
      ref={scrollRef}
      className={`col-start-1 row-start-1 min-h-0 overflow-y-auto overscroll-y-contain overflow-x-hidden bg-paper pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] ${
        snap ? "snap-y snap-mandatory motion-safe:scroll-smooth" : ""
      }`}
      initial={enterFrom(motion, { opacity: 0 })}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={fade.calm}
    >
      <AnimatePresence>
        {children}
      </AnimatePresence>
    </m.div>
  )
}

/**
 * Keeps the softened newspaper stationary behind the scrolling paper. From
 * 48rem up the paper is one column of readable width (52rem at most, so a
 * wide screen shows more newspaper, not a wider line), centred on the field.
 *
 * Native scroll-snap is the only thing that moves a clipping; no script drags
 * the deck. What moves around it: the page arrives in order (nameplate, line,
 * sheet: CSS, so it never waits on a script), the sheet slides under the
 * line when the line gains or loses its row of filters, and a deck with a new
 * `deckKey` cross-fades in.
 * @param props - Slides, live announcement, section attributes, snap toggle.
 * @param props.deckKey - Identity of the deck's content.
 * @param props.edition - Edition name printed once under the nameplate.
 * @param props.menu - Desk opener state and toggle.
 * @param props.snap - Whether the scroll container snaps one slide per viewport.
 * @param props.scrollRef - Receives the inner scroll container element.
 * @param props.trailing - Control at the trailing edge of the nameplate.
 * @param props.nav - Line printed under the nameplate.
 * @param props.ref - Forwarded deck section.
 * @returns The reading deck.
 */
export const FeedDeck = forwardRef<HTMLElement, FeedDeckProps>(
  function FeedDeck(
    {
      announcement,
      children,
      deckKey = "deck",
      edition,
      menu,
      nav,
      scrollRef,
      snap = true,
      trailing,
      ...props
    },
    ref,
  ) {
    return (
      <section
        {...props}
        ref={ref}
        aria-label="Academic paper feed"
        tabIndex={0}
        className="flex h-app w-full flex-col overflow-hidden bg-paper text-ink focus:outline-none md:bg-paper-deep md:bg-[url('/newsprint.webp')] md:bg-cover md:bg-center md:bg-no-repeat md:bg-blend-multiply"
      >
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {announcement}
        </div>
        <Masthead
          variant="banner"
          section={edition}
          menu={menu}
          trailing={trailing}
        />
        <div className="mx-auto flex min-h-0 w-full flex-1 flex-col bg-paper md:w-[min(92%,52rem)] md:border-x md:border-rule-soft">
          <MotionProvider>
            {/* One group: when the line changes height, the sheet under it is measured too. */}
            <LayoutGroup>
              {nav}
              <m.div
                className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)] motion-safe:animate-arrive-sheet"
                layout="position"
                layoutDependency={0}
                transition={spring.surface}
              >
                {/* A group of their own: what a clipping measures never touches the line. */}
                <LayoutGroup inherit={false}>
                  <AnimatePresence>
                    <DeckSheet key={deckKey} scrollRef={scrollRef} snap={snap}>
                      {children}
                    </DeckSheet>
                  </AnimatePresence>
                </LayoutGroup>
              </m.div>
            </LayoutGroup>
          </MotionProvider>
        </div>
      </section>
    )
  },
)
