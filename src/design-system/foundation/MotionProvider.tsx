import { LazyMotion, MotionConfig } from "motion/react"
import {
  createContext,
  type ReactNode,
  startTransition,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react"
import { media } from "./motion"
import {
  fetchMotionRuntime,
  type MotionRuntime,
  motionRuntime,
} from "./motion-engine"

/** What an animated component needs to know before it moves. */
export type MotionState = {
  /**
   * Whether the animation engine has arrived. Until it has — in the server
   * HTML, during hydration, outside a provider — nothing may start hidden or
   * offset, because nothing could bring it in.
   */
  readonly ready: boolean
  /** Whether the reader asked for reduced motion: fade, never travel or scale. */
  readonly reduce: boolean
}

const still: MotionState = { ready: false, reduce: false }
const moving: MotionState = { ready: true, reduce: false }
const reduced: MotionState = { ready: true, reduce: true }

const MotionContext = createContext<MotionState>(still)

/**
 * Loads the feature bundle the way `LazyMotion` asks for it.
 * @returns The animation, gesture, drag and layout features.
 */
const fetchFeatures = () =>
  fetchMotionRuntime().then((runtime) => runtime.features)

/**
 * Subscribes to a media query.
 * @param query - Media query text.
 * @returns Whether it matches; `false` on the server and while hydrating.
 */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(query)
      list.addEventListener("change", notify)
      return () => list.removeEventListener("change", notify)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/**
 * Reads the motion state of the nearest provider.
 * @returns Whether animations can run and whether they must be reduced.
 */
export function useMotion(): MotionState {
  return useContext(MotionContext)
}

/**
 * The value an entering element passes as `initial`: the hidden state once
 * the engine can animate out of it, otherwise `false`, which prints the
 * element where it rests. This is the rule that keeps server HTML visible.
 * @param motion - Motion state from `useMotion`.
 * @param hidden - Where the element enters from.
 * @returns `hidden` when it can be animated away from, else `false`.
 */
export const enterFrom = <T,>(motion: MotionState, hidden: T): T | false =>
  motion.ready ? hidden : false

type MotionProviderProps = {
  readonly children: ReactNode
}

/**
 * The motion layer of one animated surface: `m` components inside it animate
 * (`LazyMotion`, strict), Reduce Motion is honoured, and `useMotion` tells
 * them when they may start hidden. Every design-system component that renders
 * `m` and can be composed by application code wraps itself in one — the deck,
 * a sheet, the desk, a notice, a list with `Presence` — so the layer travels
 * with what animates and never with `Page`, which ships in the entry bundle.
 *
 * The engine is fetched once per page, after hydration (`motion-engine.ts`);
 * until it arrives the surface is printed still.
 * @param props - Provider props.
 * @param props.children - The surface.
 * @returns The surface inside the motion layer.
 */
export function MotionProvider({ children }: MotionProviderProps) {
  const [runtime, setRuntime] = useState<MotionRuntime>()
  const reduce = useMedia(media.reduce)

  useEffect(() => {
    const arrived = motionRuntime()
    if (arrived !== undefined) {
      setRuntime(arrived)
      return
    }
    let mounted = true
    fetchMotionRuntime().then(
      (fetched) => {
        if (mounted) {
          // A transition, as `LazyMotion` itself uses: hydration finishes first.
          startTransition(() => setRuntime(fetched))
        }
      },
      // The screen stays still and stays usable.
      () => {},
    )
    return () => {
      mounted = false
    }
  }, [])

  return (
    <MotionContext
      value={runtime === undefined ? still : reduce ? reduced : moving}
    >
      <LazyMotion strict features={runtime?.features ?? fetchFeatures}>
        <MotionConfig reducedMotion="user">
          {children}
        </MotionConfig>
      </LazyMotion>
    </MotionContext>
  )
}
