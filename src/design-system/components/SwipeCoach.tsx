import { cx } from "@/design-system/foundation/classes"
import { coachStillMs, fade } from "@/design-system/foundation/motion"
import {
  enterFrom,
  MotionProvider,
  useMotion,
} from "@/design-system/foundation/MotionProvider"
import { ArrowLeft } from "lucide-react"
import { AnimatePresence } from "motion/react"
import * as m from "motion/react-m"
import { useEffect } from "react"

type SwipeCoachProps = {
  /** Whether the coach is on screen; withdrawn, the veil lifts. */
  readonly open: boolean
  /** The gesture has played out, or the reader touched, typed or scrolled. */
  readonly onDone: () => void
}

/**
 * The fingertip and the two fainter copies that trail it, by how late each
 * starts its sweep. The trail is motion blur drawn in ink: no gradient.
 */
const strokes = [
  { delay: "[--swipe-delay:0.47s]", ink: "opacity-15" },
  { delay: "[--swipe-delay:0.41s]", ink: "opacity-35" },
  { delay: "[--swipe-delay:0.35s]", ink: "opacity-100" },
] as const

/**
 * The veil and the sweeping fingertip while the coach is mounted.
 * @param props - Coach props.
 * @param props.onDone - Called once the coach should leave.
 * @returns Full-screen veil with the gesture.
 */
function Coach({ onDone }: Pick<SwipeCoachProps, "onDone">) {
  const motion = useMotion()

  // The reader taking over ends the lesson. The veil takes no press, so the
  // very touch that dismisses it is already the swipe it was teaching.
  useEffect(() => {
    const options = { capture: true, passive: true } as const
    const events = ["pointerdown", "keydown", "wheel"] as const
    for (const event of events) {
      window.addEventListener(event, onDone, options)
    }
    return () => {
      for (const event of events) {
        window.removeEventListener(event, onDone, options)
      }
    }
  }, [onDone])

  // Reduce Motion: the fingertip rests where it would start and nothing
  // sweeps, so no animation ends to say when to leave.
  useEffect(() => {
    if (!motion.reduce) {
      return
    }
    const timer = window.setTimeout(onDone, coachStillMs)
    return () => window.clearTimeout(timer)
  }, [motion.reduce, onDone])

  return (
    <m.div
      aria-hidden="true"
      inert
      className="pointer-events-none fixed inset-0 z-30 bg-paper/35 backdrop-blur-[0.375rem]"
      initial={enterFrom(motion, { opacity: 0 })}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={fade.veil}
    >
      <div className="absolute top-1/2 left-1/2 size-16 -translate-1/2 [--swipe-reach:min(28vw,9rem)]">
        {strokes.map((stroke, index) => (
          <span
            key={stroke.delay}
            className={cx(
              "absolute inset-0",
              stroke.ink,
              index < strokes.length - 1 && "motion-reduce:hidden",
            )}
          >
            <span
              className={cx(
                "flex size-full items-center justify-center rounded-full bg-ink text-paper ring-[0.5rem] ring-ink/15 motion-safe:animate-swipe",
                stroke.delay,
              )}
              // The leading fingertip lifting for the last time ends the coach.
              onAnimationEnd={index === strokes.length - 1 ? onDone : undefined}
            >
              <ArrowLeft size="1.75rem" strokeWidth={2.25} />
            </span>
          </span>
        ))}
      </div>
    </m.div>
  )
}

/**
 * Shows a reader once, without a word, that a swipe to the left opens the
 * paper: the page blurs behind a veil and a fingertip carrying a left arrow
 * presses, sweeps left and lifts, three times. It takes no press; any touch,
 * key or wheel lifts it, and the touch goes on to the deck beneath. Under
 * Reduce Motion the fingertip rests instead of sweeping.
 * @param props - Coach props.
 * @param props.open - Whether the coach is on screen.
 * @param props.onDone - Called once it should leave.
 * @returns The coach while open.
 */
export function SwipeCoach({ onDone, open }: SwipeCoachProps) {
  return (
    <MotionProvider>
      <AnimatePresence>
        {open ? <Coach onDone={onDone} /> : null}
      </AnimatePresence>
    </MotionProvider>
  )
}
