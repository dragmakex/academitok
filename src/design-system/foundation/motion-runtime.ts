import { animateMini, domMax, spring as springGenerator } from "motion/react"
import { pressSelector } from "./control"
import { media, scale, spring } from "./motion"

/*
 * Everything of the motion library that is not needed to print the first
 * page: the animation engine, gestures, drag and layout projection, plus the
 * one listener that answers presses. `MotionProvider` fetches this module
 * after hydration, so none of it is in the entry bundle.
 *
 * `domMax`, not `domAnimation`: sheets and the desk are dragged shut (drag)
 * and the pills and the deck under them move by layout projection (layout).
 */

/** Feature bundle handed to `LazyMotion`. */
export const features = domMax

const down = { ...spring.press, type: springGenerator }
const up = { ...spring.release, type: springGenerator }

/** Documents already listened to, and how many providers asked for each. */
const listeners = new WeakMap<Document, { count: number; stop: () => void }>()

/**
 * Answers every press on a control built from `controlClass`: the control
 * goes down to `scale.press` at once and springs back when it is let go of.
 * One delegated listener serves every control on the page, so a control costs
 * nothing to mount and the answer starts in the frame the pointer lands. Under
 * Reduce Motion nothing scales; the control's colour is the answer.
 * @param root - Document to listen on.
 * @returns Stops listening once every caller has stopped.
 */
export function answerPresses(root: Document): () => void {
  const existing = listeners.get(root)
  if (existing !== undefined) {
    existing.count += 1
    return existing.stop
  }

  const reduce = root.defaultView?.matchMedia(media.reduce)
  let held: HTMLElement | null = null

  const press = (target: EventTarget | null) => {
    if (!(target instanceof Element) || reduce?.matches === true) {
      return
    }
    const control = target.closest<HTMLElement>(pressSelector)
    if (
      control === null
      || control === held
      || control.matches(":disabled, [aria-disabled='true']")
    ) {
      return
    }
    release()
    held = control
    animateMini(control, { scale: scale.press }, down)
  }

  const release = () => {
    const control = held
    if (control === null) {
      return
    }
    held = null
    void animateMini(control, { scale: 1 }, up).finished.then(() => {
      // Leave no inline style behind unless the control is down again.
      if (held !== control) {
        control.style.removeProperty("scale")
      }
    })
  }

  const onPointerDown = (event: PointerEvent) => {
    if (event.isPrimary && event.button === 0) {
      press(event.target)
    }
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (!event.repeat && (event.key === "Enter" || event.key === " ")) {
      press(event.target)
    }
  }

  const controller = new AbortController()
  const options = { capture: true, passive: true, signal: controller.signal }
  root.addEventListener("pointerdown", onPointerDown, options)
  root.addEventListener("pointerup", release, options)
  root.addEventListener("pointercancel", release, options)
  root.addEventListener("keydown", onKeyDown, options)
  root.addEventListener("keyup", release, options)
  root.defaultView?.addEventListener("blur", release, options)

  const entry = {
    count: 1,
    stop: () => {
      entry.count -= 1
      if (entry.count === 0) {
        release()
        controller.abort()
        listeners.delete(root)
      }
    },
  }
  listeners.set(root, entry)
  return entry.stop
}
