import { Button } from "@/design-system/components/Button"
import { Heading } from "@/design-system/components/Heading"
import { Text } from "@/design-system/components/Text"
import {
  drag,
  fade,
  media,
  rem,
  remToPx,
  scale,
  spring,
  travel,
} from "@/design-system/foundation/motion"
import {
  enterFrom,
  MotionProvider,
  useMedia,
  useMotion,
} from "@/design-system/foundation/MotionProvider"
import { useFocusTrap } from "@/design-system/foundation/useFocusTrap"
import { useVisualViewport } from "@/design-system/foundation/useVisualViewport"
import { Stack } from "@/design-system/primitives/Stack"
import { X } from "lucide-react"
import {
  AnimatePresence,
  type PanInfo,
  useDragControls,
  useIsPresent,
} from "motion/react"
import * as m from "motion/react-m"
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useState,
} from "react"

type SheetProps = {
  readonly children: ReactNode
  /** Pinned action row under the scrolling body. */
  readonly footer?: ReactNode | undefined
  /** Caps line above the title. */
  readonly kicker?: string | undefined
  /** Prints a Close control with this label and lets a tap on the scrim close. */
  readonly closeLabel?: string | undefined
  /** Large title, for a sheet that introduces rather than lists. */
  readonly prominent?: boolean | undefined
  /** Visible heading and accessible name. */
  readonly title: string
  /** Called by a permitted dismissal. */
  readonly onClose: () => void
  /** Whether Escape, the scrim, Close and a downward drag can dismiss. Defaults to true. */
  readonly dismissible?: boolean | undefined
}

type DialogProps = SheetProps & {
  readonly open: boolean
}

const scrimClass = "absolute inset-0 bg-ink/25"

/**
 * Where a sheet is when it is not on screen. A phone's sheet is off the
 * bottom edge; a wide screen's card sits a little low and transparent, unless
 * a finger threw it down, and then it leaves the way the finger sent it.
 * Reduce Motion fades both.
 */
const away = {
  sheet: { y: "100%" },
  card: { opacity: 0, y: rem(travel.nudge), scale: scale.enter },
  faded: { opacity: 0 },
} as const

/**
 * The sheet while it is mounted: on screen, or on its way out. Once its
 * dialog has closed it is inert (out of the accessibility tree, deaf to
 * presses) and focus is back with the opener, while the exit still plays.
 * @param props - Sheet props.
 * @param props.children - Body content.
 * @param props.closeLabel - Close control label.
 * @param props.dismissible - Whether Escape, the scrim, Close and a downward drag may dismiss.
 * @param props.footer - Pinned action row.
 * @param props.kicker - Caps line above the title.
 * @param props.onClose - Close callback.
 * @param props.onThrown - Reports a drag that dismissed.
 * @param props.prominent - Large title.
 * @param props.sheetRef - Focus trap owned by the mounted dialog lifecycle.
 * @param props.thrown - Whether a drag dismissed it; the exit follows the finger.
 * @param props.title - Heading and accessible name.
 * @returns Scrim and sheet.
 */
function Sheet(
  {
    children,
    closeLabel,
    dismissible = true,
    footer,
    kicker,
    onClose,
    onThrown,
    prominent = false,
    sheetRef,
    thrown,
    title,
  }: SheetProps & {
    readonly thrown: boolean
    readonly sheetRef: RefObject<HTMLDivElement | null>
    readonly onThrown: () => void
  },
) {
  const titleId = useId()
  const present = useIsPresent()
  const viewportRef = useVisualViewport<HTMLDivElement>(present)
  const motion = useMotion()
  const wide = useMedia(media.wide)
  const dragControls = useDragControls()

  const hidden = motion.reduce ? away.faded : wide ? away.card : away.sheet

  const onDragEnd = (_event: unknown, info: PanInfo) => {
    if (!dismissible) {
      return
    }
    if (
      info.offset.y > remToPx(travel.dismiss) || info.velocity.y > drag.flick
    ) {
      onThrown()
      onClose()
    }
  }

  return (
    <div
      ref={viewportRef}
      inert={!present}
      aria-hidden={!present}
      className="fixed inset-x-0 top-0 z-40 grid h-app grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-end pt-[max(0.75rem,env(safe-area-inset-top))] sm:place-items-center sm:pr-[max(0.75rem,env(safe-area-inset-right))] sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pl-[max(0.75rem,env(safe-area-inset-left))]"
    >
      {closeLabel === undefined
        ? (
          <m.div
            aria-hidden="true"
            className={scrimClass}
            initial={enterFrom(motion, away.faded)}
            animate={{ opacity: 1 }}
            exit={away.faded}
            transition={fade.calm}
          />
        )
        : (
          <m.button
            type="button"
            tabIndex={-1}
            aria-label={`${closeLabel} ${title}`}
            className={`${scrimClass} cursor-default`}
            onClick={onClose}
            initial={enterFrom(motion, away.faded)}
            animate={{ opacity: 1 }}
            exit={away.faded}
            transition={fade.calm}
          />
        )}

      <m.div
        ref={sheetRef}
        aria-labelledby={titleId}
        aria-modal="true"
        role="dialog"
        className="relative flex max-h-full min-h-0 w-full flex-col border-t-[0.125rem] border-ink bg-paper pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] sm:w-[min(30rem,100%)] sm:border-[0.125rem] sm:p-0"
        custom={thrown}
        variants={{
          away: (flung: boolean) =>
            flung && !motion.reduce ? away.sheet : hidden,
          shown: { opacity: 1, y: 0, scale: 1 },
        }}
        initial={enterFrom(motion, "away")}
        animate="shown"
        exit="away"
        transition={spring.surface}
        drag={motion.reduce || !dismissible ? false : "y"}
        dragControls={dragControls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 1 }}
        dragTransition={drag.release}
        onDragEnd={onDragEnd}
      >
        <div
          className="flex shrink-0 touch-none items-start justify-between gap-m px-m pt-m sm:px-l sm:pt-l short:pt-s"
          onPointerDown={(event) => {
            // Only a dismissible sheet responds to a touch-to-dismiss gesture.
            if (dismissible && event.pointerType !== "mouse") {
              dragControls.start(event)
            }
          }}
        >
          <Stack gap="2xs">
            {kicker === undefined ? null : (
              <Text tone="label" as="span">
                {kicker}
              </Text>
            )}
            <Heading
              id={titleId}
              as="h2"
              tone={prominent ? "display" : "section"}
            >
              {title}
            </Heading>
          </Stack>
          {closeLabel === undefined
            ? null
            : (
              <Button variant="ghost" onClick={onClose}>
                <X aria-hidden="true" size="1rem" />
                {closeLabel}
              </Button>
            )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-m py-m sm:px-l short:py-xs">
          {children}
        </div>

        {footer === undefined
          ? null
          : (
            <div className="shrink-0 border-t border-rule-soft px-m py-m sm:px-l short:py-s">
              {footer}
            </div>
          )}
      </m.div>
    </div>
  )
}

/**
 * Makes controls outside a non-dismissible dialog inert. Walk every ancestor:
 * these sheets live inside the application page rather than a body portal.
 * @param sheetRef - The focus trap's dialog panel element.
 * @param active - Whether this dialog's outside controls must be isolated.
 * @returns {void} Cleanup is registered with React; this hook returns no value.
 */
function useInertBackground(
  sheetRef: RefObject<HTMLDivElement | null>,
  active: boolean,
) {
  useEffect(() => {
    const panel = sheetRef.current
    if (!active || panel === null) {
      return
    }

    const previousInert = new Map<HTMLElement, boolean>()
    let branch: HTMLElement | null = panel
    while (branch !== null) {
      const parent: HTMLElement | null = branch.parentElement
      if (parent === null) {
        break
      }
      for (const sibling of parent.children) {
        if (
          sibling === branch
          || !(sibling instanceof HTMLElement)
        ) {
          continue
        }
        if (!previousInert.has(sibling)) {
          previousInert.set(sibling, sibling.inert)
          sibling.inert = true
        }
      }
      branch = parent
    }

    return () => {
      for (const [element, wasInert] of previousInert) {
        element.inert = wasInert
      }
    }
  }, [active, sheetRef])
}

/**
 * Modal sheet every pop-up in the app is printed on: scrim, ink frame, title
 * row with an optional Close, a body that scrolls when the screen is short,
 * and a pinned footer, so the action never scrolls out of reach. Focus is
 * trapped inside and returns to the opener. Escape closes a dismissible
 * dialog; a required dialog is isolated from the rest of the page instead.
 *
 * On a phone it is a sheet that rises from the bottom edge; from `sm` up it
 * settles as a centred card. The scrim fades with it, it leaves the way it
 * came, and opening and closing can be reversed mid-flight. On a touch screen
 * a dismissible sheet's title row drags it down to dismiss.
 *
 * @param props - Dialog props.
 * @param props.children - Body content.
 * @param props.closeLabel - Close control label; omitted, the sheet closes by its own action.
 * @param props.dismissible - Whether an outside gesture can dismiss the sheet; defaults to true.
 * @param props.footer - Pinned action row.
 * @param props.kicker - Caps line above the title.
 * @param props.onClose - Close callback for a permitted dismissal.
 * @param props.open - Whether the sheet is shown.
 * @param props.prominent - Large title.
 * @param props.title - Heading and accessible name.
 * @returns Modal sheet, or nothing once it has left.
 */
export function Dialog({ open, dismissible = true, ...sheet }: DialogProps) {
  const sheetRef = useFocusTrap<HTMLDivElement>({
    active: open,
    onClose: sheet.onClose,
    dismissible,
  })
  useInertBackground(sheetRef, open && !dismissible)
  // Set by a drag that dismissed; the exit reads it through `custom`, the one
  // value a sheet that has already been removed still receives.
  const [thrown, setThrown] = useState(false)
  if (open && thrown) {
    setThrown(false)
  }

  return (
    <MotionProvider>
      <AnimatePresence custom={thrown}>
        {open
          ? (
            <Sheet
              key="sheet"
              {...sheet}
              closeLabel={dismissible ? sheet.closeLabel : undefined}
              dismissible={dismissible}
              sheetRef={sheetRef}
              thrown={thrown}
              onThrown={() => setThrown(true)}
            />
          )
          : null}
      </AnimatePresence>
    </MotionProvider>
  )
}
