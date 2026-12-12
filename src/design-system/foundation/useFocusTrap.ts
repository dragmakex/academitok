import { useEffect, useRef } from "react"

const focusableSelector =
  "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])"

type FocusTrapOptions = {
  readonly active: boolean
  readonly onClose: () => void
  readonly dismissible?: boolean
}

/**
 * Keeps keyboard focus inside an open panel and restores it on close. Keep
 * the hook mounted while closed so it can remember pointer-opened controls
 * on Safari, where a pointer press does not necessarily focus a button.
 * @param options - Trap options.
 * @param options.active - Whether the panel is open.
 * @param options.onClose - Called when Escape is allowed to dismiss the panel.
 * @param options.dismissible - Whether Escape can dismiss the panel; defaults to true.
 * @returns Ref to attach to the panel element.
 */
export function useFocusTrap<T extends HTMLElement>(
  { active, onClose, dismissible = true }: FocusTrapOptions,
) {
  const ref = useRef<T | null>(null)
  const lastPressed = useRef<HTMLElement | null>(null)
  const closeRef = useRef(onClose)
  const dismissibleRef = useRef(dismissible)
  closeRef.current = onClose
  dismissibleRef.current = dismissible

  useEffect(() => {
    if (active) {
      return
    }
    lastPressed.current = null
    const onPointerDown = (event: PointerEvent) => {
      lastPressed.current = event.target instanceof Element
        ? event.target.closest<HTMLElement>(focusableSelector)
        : null
    }
    const onKeyDown = () => {
      lastPressed.current = null
    }
    document.addEventListener("pointerdown", onPointerDown, true)
    document.addEventListener("keydown", onKeyDown, true)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true)
      document.removeEventListener("keydown", onKeyDown, true)
    }
  }, [active])

  useEffect(() => {
    const container = ref.current
    if (!active || container === null) {
      return
    }

    const previousFocus = lastPressed.current
      ?? (document.activeElement instanceof HTMLElement
          && document.activeElement !== document.body
        ? document.activeElement
        : null)
    const focusable = () =>
      [...container
        .querySelectorAll<HTMLElement>(focusableSelector)]
        .filter((element) =>
          element.getClientRects().length > 0 && !element.closest("[inert]")
        )
    focusable()[0]?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        if (!dismissibleRef.current) {
          event.stopPropagation()
          return
        }
        closeRef.current()
        return
      }
      if (event.key !== "Tab") {
        return
      }

      const elements = focusable()
      const first = elements[0]
      const last = elements.at(-1)
      if (first === undefined || last === undefined) {
        return
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("keydown", onKeyDown)
      previousFocus?.focus()
    }
  }, [active])

  return ref
}
