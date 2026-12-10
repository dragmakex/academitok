import { useEffect, useRef } from "react"

/**
 * Fits a fixed modal to the visible viewport when the software keyboard
 * resizes or pans it without resizing the layout viewport. Pinch zoom keeps
 * the layout unchanged so magnification remains under the reader's control.
 * @param active - Whether the modal is interactive.
 * @returns Ref for the fixed viewport wrapper, outside the animated panel.
 */
export function useVisualViewport<T extends HTMLElement>(active: boolean) {
  const ref = useRef<T | null>(null)

  useEffect(() => {
    const element = ref.current
    const viewport = window.visualViewport
    if (!active || element === null || viewport === null) {
      return
    }
    const fit = () => {
      if (viewport.scale !== 1) {
        element.style.removeProperty("max-height")
        element.style.removeProperty("top")
        return
      }
      // CSS still bounds layout resizes immediately; the visual viewport
      // only tightens that bound when a keyboard occludes the layout.
      element.style.maxHeight = `${viewport.height}px`
      element.style.top = `${viewport.offsetTop}px`
    }
    fit()
    viewport.addEventListener("resize", fit)
    viewport.addEventListener("scroll", fit)
    return () => {
      viewport.removeEventListener("resize", fit)
      viewport.removeEventListener("scroll", fit)
    }
  }, [active])

  return ref
}
