import { Button } from "@/design-system/components/Button"
import { useFocusTrap } from "@/design-system/foundation/useFocusTrap"
import { X } from "lucide-react"
import { useEffect, useRef } from "react"
import type { ReactNode } from "react"

type EdgeDrawerProps = {
  readonly children: ReactNode
  readonly open: boolean
  readonly title: string
  readonly onOpenChange: (open: boolean) => void
}

const leftEdgeActivationWidth = 48
const swipeDistance = 56
const verticalResetDistance = 96

/**
 * Renders a focus-trapped edge drawer. It owns no opener: whoever holds `open`
 * prints the control where it belongs (the deck prints it in its nameplate).
 * The top of the drawer holds one Close control; the title names the dialog
 * for assistive technology only, so the drawer opens straight onto its actions.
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
  const touchStartX = useRef<number | null>(null)
  const touchStartY = useRef<number | null>(null)
  const gestureOrigin = useRef<"edge" | "drawer" | null>(null)
  const drawerRef = useFocusTrap<HTMLElement>({
    active: open,
    onClose: () => onOpenChange(false),
  })

  useEffect(() => {
    const onTouchStart = (event: TouchEvent) => {
      const touch = event.touches[0]
      if (touch === undefined) {
        return
      }

      touchStartX.current = touch.clientX
      touchStartY.current = touch.clientY
      gestureOrigin.current = open
        ? touch.clientX <= window.innerWidth * 0.82
          ? "drawer"
          : null
        : touch.clientX <= leftEdgeActivationWidth
        ? "edge"
        : null
    }

    const onTouchMove = (event: TouchEvent) => {
      const touch = event.touches[0]
      const startX = touchStartX.current
      const startY = touchStartY.current
      if (
        touch === undefined
        || startX === null
        || startY === null
        || gestureOrigin.current === null
      ) {
        return
      }

      const deltaX = touch.clientX - startX
      const deltaY = Math.abs(touch.clientY - startY)
      if (deltaY > verticalResetDistance) {
        gestureOrigin.current = null
        return
      }

      if (gestureOrigin.current === "edge" && deltaX > swipeDistance) {
        onOpenChange(true)
        gestureOrigin.current = null
      }

      if (gestureOrigin.current === "drawer" && deltaX < -swipeDistance) {
        onOpenChange(false)
        gestureOrigin.current = null
      }
    }

    const clearGesture = () => {
      touchStartX.current = null
      touchStartY.current = null
      gestureOrigin.current = null
    }

    window.addEventListener("touchstart", onTouchStart, { passive: true })
    window.addEventListener("touchmove", onTouchMove, { passive: true })
    window.addEventListener("touchend", clearGesture)
    window.addEventListener("touchcancel", clearGesture)

    return () => {
      window.removeEventListener("touchstart", onTouchStart)
      window.removeEventListener("touchmove", onTouchMove)
      window.removeEventListener("touchend", clearGesture)
      window.removeEventListener("touchcancel", clearGesture)
    }
  }, [onOpenChange, open])

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-40">
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Close ${title}`}
            className="absolute inset-0 cursor-default bg-ink/25"
            onClick={() => onOpenChange(false)}
          />

          <aside
            ref={drawerRef}
            aria-label={title}
            aria-modal="true"
            role="dialog"
            className="absolute inset-y-0 left-0 flex w-[min(24rem,88vw)] flex-col border-r-[0.125rem] border-ink bg-paper motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out motion-safe:starting:-translate-x-full"
          >
            <div className="flex shrink-0 justify-end border-b border-rule-soft pt-[max(0.5rem,env(safe-area-inset-top))] pr-m pb-xs pl-[max(1rem,env(safe-area-inset-left))]">
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                <X aria-hidden="true" size="1rem" />
                Close
              </Button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-m pr-m pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))]">
              {children}
            </div>
          </aside>
        </div>
      )}
    </>
  )
}
