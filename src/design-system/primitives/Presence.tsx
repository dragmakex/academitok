import { MotionProvider } from "@/design-system/foundation/MotionProvider"
import { AnimatePresence } from "motion/react"
import type { ReactNode } from "react"

type PresenceProps = {
  /** Keyed elements that may be removed; each must carry a `key`. */
  readonly children: ReactNode
}

/**
 * Keeps a removed child mounted until its exit has played, taking it out of
 * the flow at once so the siblings can slide into the gap. It is how
 * application code gets a list whose rows leave instead of vanishing, without
 * importing the motion library: the rows (design-system components) know
 * their own exit, this only gives them the time.
 * @param props - Presence props.
 * @param props.children - Keyed children.
 * @returns The children, the removed ones for as long as they are leaving.
 */
export function Presence({ children }: PresenceProps) {
  return (
    <MotionProvider>
      <AnimatePresence mode="popLayout">
        {children}
      </AnimatePresence>
    </MotionProvider>
  )
}
