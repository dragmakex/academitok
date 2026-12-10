import { Button } from "@/design-system/components/Button"
import {
  drag,
  fade,
  remToPx,
  spring,
  travel,
} from "@/design-system/foundation/motion"
import {
  enterFrom,
  MotionProvider,
  useMotion,
} from "@/design-system/foundation/MotionProvider"
import { useFocusTrap } from "@/design-system/foundation/useFocusTrap"
import { useVisualViewport } from "@/design-system/foundation/useVisualViewport"
import { X } from "lucide-react"
import {
  AnimatePresence,
  type PanInfo,
  useDragControls,
  useIsPresent,
} from "motion/react"
import * as m from "motion/react-m"
import { useEffect, useRef } from "react"
import type { ReactNode, RefObject } from "react"

type EdgeDrawerProps = {
  readonly children: ReactNode
  readonly open: boolean
  readonly title: string
  readonly onOpenChange: (open: boolean) => void
}

const leftEdgeActivationWidth = 48
const swipeDistance = 56
const verticalResetDistance = 96

/** Off the leading edge, where the desk comes from and goes back to. */
const away = {
  edge: { x: "-100%" },
  faded: { opacity: 0 },
} as const

/**
 * The desk while it is mounted: on screen, or on its way out. Once closed it
 * is inert and focus is back with the opener, while the exit still plays.
 * @param props - Desk props.
 * @param props.children - Desk content.
 * @param props.onClose - Closes the desk.
 * @param props.title - Accessible name.
 * @param props.drawerRef - Focus trap owned by the mounted drawer lifecycle.
 * @returns Scrim and desk.
 */
function Desk(
  { children, drawerRef, onClose, title }: {
    readonly children: ReactNode
    readonly title: string
    readonly onClose: () => void
    readonly drawerRef: RefObject<HTMLElement | null>
  },
) {
  const present = useIsPresent()
  const viewportRef = useVisualViewport<HTMLDivElement>(present)
  const motion = useMotion()
  const dragControls = useDragControls()
  const hidden = motion.reduce ? away.faded : away.edge

  const onDragEnd = (_event: unknown, info: PanInfo) => {
    if (
      info.offset.x < -remToPx(travel.dismiss) || info.velocity.x < -drag.flick
    ) {
      onClose()
    }
  }

  return (
    <div
      ref={viewportRef}
      inert={!present}
      aria-hidden={!present}
      className="fixed inset-x-0 top-0 z-40 h-[100dvh]"
    >
      <m.button
        type="button"
        tabIndex={-1}
        aria-label={`Close ${title}`}
        className="absolute inset-0 cursor-default bg-ink/25"
        onClick={onClose}
        initial={enterFrom(
          motion,
          away
            .faded,
        )}
        animate={{ opacity: 1 }}
        exit={away
          .faded}
        transition={fade
          .calm}
      />

      <m.aside
        ref={drawerRef}
        aria-label={title}
        aria-modal="true"
        role="dialog"
        className="absolute inset-y-0 left-0 flex min-h-0 w-[min(24rem,88vw)] touch-pan-y flex-col border-r-[0.125rem] border-ink bg-paper"
        initial={enterFrom(motion, hidden)}
        animate={{ opacity: 1, x: 0 }}
        exit={hidden}
        transition={spring
          .surface}
        drag={motion
            .reduce
          ? false
          : "x"}
        dragControls={dragControls}
        dragListener={false}
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: 1, right: 0 }}
        dragTransition={drag
          .release}
        onDragEnd={onDragEnd}
        onPointerDown={(event) => {
          // A finger or a pen drags the desk shut; a mouse has Close and the scrim.
          if (
            event
              .pointerType !== "mouse"
          ) {
            dragControls
              .start(event)
          }
        }}
      >
        <div className="flex shrink-0 justify-end border-b border-rule-soft pt-[max(0.5rem,env(safe-area-inset-top))] pr-m pb-xs pl-[max(1rem,env(safe-area-inset-left))]">
          <Button variant="ghost" onClick={onClose}>
            <X aria-hidden="true" size="1rem" />
            Close
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-m pr-m pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))]">
          {children}
        </div>
      </m.aside>
    </div>
  )
}

/**
 * Renders a focus-trapped edge drawer. It owns no opener: whoever holds `open`
 * prints the control where it belongs (the deck prints it in its nameplate).
 * The top of the drawer holds one Close control; the title names the dialog
 * for assistive technology only, so the drawer opens straight onto its actions.
 *
 * It slides in from the leading edge while the scrim fades, leaves the way it
 * came, and can be reversed mid-flight. On a touch screen a swipe in from the
 * leading edge opens it and a drag back toward that edge closes it.
 * @param root0 - Drawer props.
 * @param root0.children - Drawer content.
 * @param root0.onOpenChange - Open-state callback.
 * @param root0.open - Whether the drawer is open.
 * @param root0.title - Accessible name.
 * @returns Edge drawer.
 */
export function EdgeDrawer(
  { children, onOpenChange, open, title }: EdgeDrawerProps,
) {
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const drawerRef = useFocusTrap<HTMLElement>({
    active: open,
    onClose: () => onOpenChange(false),
  })

  // The opening swipe starts outside the desk, on whatever the leading edge
  // of the screen shows, so it is read from the window.
  useEffect(() => {
    if (open) {
      return
    }

    const onTouchStart = (event: TouchEvent) => {
      const touch = event.touches[0]
      touchStart.current = touch !== undefined && touch
            .clientX <= leftEdgeActivationWidth
        ? { x: touch.clientX, y: touch.clientY }
        : null
    }

    const onTouchMove = (event: TouchEvent) => {
      const touch = event.touches[0]
      const start = touchStart.current
      if (touch === undefined || start === null) {
        return
      }

      if (Math.abs(touch.clientY - start.y) > verticalResetDistance) {
        touchStart.current = null
        return
      }

      if (touch.clientX - start.x > swipeDistance) {
        touchStart.current = null
        onOpenChange(true)
      }
    }

    const clearGesture = () => {
      touchStart.current = null
    }

    window.addEventListener("touchstart", onTouchStart, { passive: true })
    window.addEventListener("touchmove", onTouchMove, { passive: true })
    window.addEventListener("touchend", clearGesture)
    window.addEventListener("touchcancel", clearGesture)

    return () => {
      clearGesture()
      window.removeEventListener("touchstart", onTouchStart)
      window.removeEventListener("touchmove", onTouchMove)
      window.removeEventListener("touchend", clearGesture)
      window.removeEventListener("touchcancel", clearGesture)
    }
  }, [onOpenChange, open])

  return (
    <MotionProvider>
      <AnimatePresence>
        {open
          ? (
            <Desk
              key="desk"
              title={title}
              drawerRef={drawerRef}
              onClose={() => onOpenChange(false)}
            >
              {children}
            </Desk>
          )
          : null}
      </AnimatePresence>
    </MotionProvider>
  )
}
