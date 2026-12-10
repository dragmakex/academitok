import { useEffect } from "react"
import type * as Runtime from "./motion-runtime"

/*
 * The door to the deferred half of the motion layer. This module is all of
 * motion the entry bundle carries: it imports nothing from the library, only
 * fetches `motion-runtime.ts` once somebody asks. `Page` asks on every screen
 * (for the press listener); `MotionProvider` asks wherever something animates.
 */

/** The part of the motion layer that is fetched after hydration. */
export type MotionRuntime = typeof Runtime

let request: Promise<MotionRuntime> | undefined
let loaded: MotionRuntime | undefined

/**
 * Fetches the deferred half of the motion layer, once. The one sanctioned
 * dynamic import in the design system: the engine is 40 KB the first paint
 * does not need, and a static import would put it in the entry bundle.
 * @returns The runtime module.
 */
export function fetchMotionRuntime(): Promise<MotionRuntime> {
  request ??=
    // oxlint-disable-next-line linteffect-port/prevent-dynamic-imports -- code-split boundary: the engine must stay out of the entry bundle (SPEC §11)
    import("./motion-runtime").then(
      (runtime) => {
        loaded = runtime
        return runtime
      },
      (error: unknown) => {
        // Offline or a stale deploy: let the next screen ask again.
        request = undefined
        throw error
      },
    )
  return request
}

/**
 * The runtime, if it has already arrived.
 * @returns The fetched module, or nothing while it is still on its way.
 */
export const motionRuntime = (): MotionRuntime | undefined => loaded

/**
 * Makes every control on the page answer a press (see `answerPresses`). Called
 * by `Page`, so it holds on every screen, including the ones that animate
 * nothing else. Until the runtime arrives, and if it never does, controls
 * answer with their colour alone.
 */
export function usePressAnswer(): void {
  useEffect(() => {
    let stop: (() => void) | undefined
    let mounted = true
    fetchMotionRuntime().then(
      (runtime) => {
        if (mounted) {
          stop = runtime.answerPresses(document)
        }
      },
      () => {},
    )
    return () => {
      mounted = false
      stop?.()
    }
  }, [])
}
