import { useEffect } from "react"

/** Custom property the `h-app` utility reads; unset, it falls back to `100dvh`. */
export const appHeightProperty = "--app-height"

/**
 * Publishes the height of the area the browser really shows as
 * `--app-height`, so a full-screen surface ends where the screen does.
 *
 * `100dvh` is the layout's answer, and it is right wherever the browser
 * reports its own chrome. It is not right everywhere: a toolbar that floats
 * over the page (iOS 26 Safari), an in-app web view and a software keyboard
 * all cover part of the layout viewport without resizing it, and whatever is
 * pinned to the bottom edge (the deck's rail) ends up under them. The visual
 * viewport is what is left, in every engine, so it tightens the bound.
 *
 * Pinch zoom shrinks the visual viewport too, but that is magnification, not
 * lost room: the layout keeps the last unzoomed height.
 */
export function useAppHeight(): void {
  useEffect(() => {
    const viewport = window.visualViewport
    if (viewport === null) {
      return
    }
    const root = document.documentElement
    const fit = () => {
      if (viewport.scale === 1) {
        root.style.setProperty(appHeightProperty, `${viewport.height}px`)
      }
    }
    fit()
    viewport.addEventListener("resize", fit)
    return () => {
      viewport.removeEventListener("resize", fit)
      root.style.removeProperty(appHeightProperty)
    }
  }, [])
}
