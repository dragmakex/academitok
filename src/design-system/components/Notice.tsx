import { Button } from "@/design-system/components/Button"
import { cx } from "@/design-system/foundation/classes"
import { rem, spring, travel } from "@/design-system/foundation/motion"
import {
  enterFrom,
  MotionProvider,
  useMotion,
} from "@/design-system/foundation/MotionProvider"
import { AnimatePresence, useIsPresent } from "motion/react"
import * as m from "motion/react-m"

/** The single action a notice may offer: a command such as Undo. */
export type NoticeAction = {
  readonly label: string
  readonly onAction: () => void
}

type NoticeLineProps = {
  readonly label: string
  readonly action?: NoticeAction | undefined
  /**
   * `rail` floats the notice above the deck's action rail, so the controls a
   * reader is using are never covered; `edge` sits on the bottom inset.
   */
  readonly placement?: "edge" | "rail" | undefined
}

type NoticeProps = Omit<NoticeLineProps, "label"> & {
  /** Caps message; absent, there is nothing to say and the notice leaves. */
  readonly label: string | undefined
}

/**
 * One notice while it is mounted. A notice on its way out is inert, so its
 * action cannot be taken twice.
 * @param props - Line props.
 * @param props.label - Caps message.
 * @param props.action - Optional action.
 * @param props.placement - Above the deck rail or on the bottom inset.
 * @returns Fixed notice line.
 */
function NoticeLine({ action, label, placement = "edge" }: NoticeLineProps) {
  const motion = useMotion()
  const present = useIsPresent()
  const hidden = motion.reduce
    ? { opacity: 0 }
    : { opacity: 0, y: rem(travel.nudge) }

  return (
    <m.div
      inert={!present}
      className={cx(
        "pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))]",
        placement === "rail"
          ? "pb-[calc(max(0.5rem,env(safe-area-inset-bottom))+4rem)]"
          : "pb-[max(1rem,env(safe-area-inset-bottom))]",
      )}
      initial={enterFrom(motion, hidden)}
      animate={{ opacity: 1, y: 0 }}
      exit={hidden}
      transition={spring.settle}
    >
      <div className="pointer-events-auto flex min-h-touch w-full max-w-[24rem] items-center justify-between gap-m border-[0.125rem] border-ink bg-paper py-2xs pr-s pl-m">
        <p
          role="status"
          className="m-0 min-w-0 wrap-anywhere font-label text-control font-bold uppercase text-ink"
        >
          {label}
        </p>
        {action === undefined
          ? null
          : (
            <Button variant="ghost" onClick={action.onAction}>
              {action.label}
            </Button>
          )}
      </div>
    </m.div>
  )
}

/**
 * Renders a transient notice line near the bottom of the screen. Keep it
 * mounted and pass the message when there is one: the line rises into place,
 * and when the message is withdrawn or replaced the old line fades out
 * instead of vanishing.
 * @param props - Notice props.
 * @param props.label - Caps message, announced politely; absent, no notice.
 * @param props.action - Optional action, such as undoing the last reaction.
 * @param props.placement - Above the deck rail or on the bottom inset.
 * @returns Fixed notice line over the paper ground, while there is a message.
 */
export function Notice({ action, label, placement }: NoticeProps) {
  return (
    <MotionProvider>
      <AnimatePresence>
        {label === undefined
          ? null
          : (
            <NoticeLine
              key={label}
              label={label}
              action={action}
              placement={placement}
            />
          )}
      </AnimatePresence>
    </MotionProvider>
  )
}
