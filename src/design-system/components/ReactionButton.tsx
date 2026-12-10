import { controlClass } from "@/design-system/foundation/control"
import { scale, spring } from "@/design-system/foundation/motion"
import { useMotion } from "@/design-system/foundation/MotionProvider"
import type { LucideIcon } from "lucide-react"
import * as m from "motion/react-m"

type ReactionButtonProps = {
  /** Glyph from the one icon set the sheet uses. */
  readonly icon: LucideIcon
  /** The spot ink the reaction prints at rest: red for a like, blue for a save. */
  readonly ink: "red" | "blue"
  /** Accessible name and pointer tooltip, saying what a press will do. */
  readonly label: string
  /** Whether the reader has given the paper this reaction. */
  readonly pressed: boolean
  readonly onClick: () => void
}

const glyphSize = "1.25rem"

/**
 * A 44pt toggle for what a reader gives a paper. Turned on, the glyph fills
 * with its ink and springs to size — the one place besides the double-tap
 * heart where a spring overshoots. It lives apart from `IconButton` so the
 * nameplate's controls, which ship in the entry bundle, carry no motion.
 * @param props - Reaction props.
 * @param props.icon - Glyph.
 * @param props.ink - Spot ink when pressed.
 * @param props.label - Accessible name.
 * @param props.onClick - Toggles the reaction.
 * @param props.pressed - Whether the reaction is on.
 * @returns Square glyph toggle.
 */
export function ReactionButton(
  { icon: Icon, ink, label, onClick, pressed }: ReactionButtonProps,
) {
  const motion = useMotion()
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={controlClass({ shape: "icon", variant: ink })}
      onClick={onClick}
    >
      <m.span
        className="inline-flex"
        initial={false}
        animate={{ scale: pressed && !motion.reduce ? [scale.pop, 1] : 1 }}
        transition={pressed ? spring.playful : spring.release}
      >
        <Icon
          aria-hidden="true"
          size={glyphSize}
          strokeWidth={1.75}
          fill={pressed ? "currentColor" : "none"}
        />
      </m.span>
    </button>
  )
}
