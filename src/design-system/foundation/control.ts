import { cx } from "./classes"

/**
 * Marks an element as a control. It styles nothing: the press listener in
 * `motion-runtime.ts` finds controls by it, so every control built from this
 * recipe answers a press the same way and no control mounts motion of its own.
 */
const pressClass = "ds-press"

/** Selector of every control that answers a press. */
export const pressSelector = `.${pressClass}`

/*
 * One recipe for everything a reader can press. Every control is at least
 * 44pt tall (a pill draws shorter and reaches 44pt with an invisible hit
 * area), labels in caps at `text-control`, answers a press by going down a
 * little and springing back (the motion layer does that; reduced motion drops
 * it), and draws its toggle state from `aria-pressed`, so the state a screen
 * reader hears is the state on screen. Ink changes fade over the one CSS
 * duration, `--default-transition-duration`.
 */
const baseClass =
  `${pressClass} inline-flex shrink-0 touch-manipulation select-none items-center justify-center gap-xs border font-label text-control font-bold uppercase no-underline cursor-pointer transition-colors focus-visible:outline-[0.125rem] focus-visible:outline-offset-[0.125rem] focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40`

/**
 * Visual weight, from loudest to quietest. A screen carries one `primary`.
 */
const variantClass = {
  /** The one action a screen exists for: solid ink. */
  primary:
    "border-ink bg-ink text-paper hover:not-disabled:bg-paper hover:not-disabled:text-ink",
  /** An ink stamp. Pressed, it inverts. */
  secondary:
    "border-ink bg-paper text-ink hover:not-disabled:bg-ink hover:not-disabled:text-paper aria-pressed:bg-ink aria-pressed:text-paper",
  /** A hairline stamp for dense sets (reactions, filters). Pressed, it inverts. */
  soft:
    "border-rule-soft bg-paper text-ink hover:not-disabled:border-ink hover:not-disabled:bg-ink hover:not-disabled:text-paper aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper",
  /** A hairline stamp with red ink: a like, a skipped pick, a hidden topic. */
  red:
    "border-rule-soft bg-paper text-ink-red hover:not-disabled:border-ink-red aria-pressed:border-ink-red aria-pressed:bg-ink-red aria-pressed:text-paper",
  /** A solid red stamp: an active negative filter (hidden topic). */
  redSolid:
    "border-ink-red bg-ink-red text-paper hover:not-disabled:bg-paper hover:not-disabled:text-ink-red",
  /** A hairline stamp with blue ink: a save, a kept pick, a topic or tag filter. */
  blue:
    "border-rule-soft bg-paper text-ink-blue hover:not-disabled:border-ink-blue aria-pressed:border-ink-blue aria-pressed:bg-ink-blue aria-pressed:text-paper",
  /** A solid blue stamp: an active positive filter (topic or tag). */
  blueSolid:
    "border-ink-blue bg-ink-blue text-paper hover:not-disabled:bg-paper hover:not-disabled:text-ink-blue",
  /** An underlined word, for secondary navigation and dismissal. No sides: it aligns with text. */
  ghost:
    "border-transparent bg-transparent text-ink underline underline-offset-4 hover:not-disabled:text-ink-muted",
  /** A section tab: muted caps, the current page underlined with a heavy rule. */
  tab:
    "border-transparent bg-transparent text-ink-muted hover:not-disabled:text-ink aria-[current=page]:border-b-[0.125rem] aria-[current=page]:border-b-ink aria-[current=page]:text-ink",
  /** A bare glyph, for steppers. */
  plain:
    "border-transparent bg-transparent text-ink hover:not-disabled:bg-ink hover:not-disabled:text-paper",
} as const

const shapeClass = {
  /** A labelled control. */
  text: "min-h-touch min-w-touch max-w-full px-m text-center",
  /** A labelled control in a dense set: tighter sides, may wrap to two lines. */
  compact: "min-h-touch min-w-touch max-w-full px-s text-center",
  /** A square glyph control. */
  icon: "size-touch min-h-touch min-w-touch px-0",
  /**
   * A rounded filter pill, short enough to sit in a line of type. The
   * invisible `after:` box stretches its hit area to the 44pt floor.
   */
  pill:
    "relative min-h-[2rem] min-w-touch max-w-full rounded-full px-s text-center text-meta after:absolute after:inset-x-0 after:top-1/2 after:h-touch after:-translate-y-1/2 after:content-['']",
} as const

export type ControlVariant = keyof typeof variantClass
export type ControlShape = keyof typeof shapeClass

/**
 * Builds the class list for a pressable control.
 * @param options - Control look.
 * @param options.variant - Visual weight.
 * @param options.shape - Labelled, compact, square glyph or pill.
 * @param options.block - Whether the control fills its row.
 * @returns Class list shared by buttons and links.
 */
export function controlClass(
  { block = false, shape = "text", variant }: {
    readonly variant: ControlVariant
    readonly shape?: ControlShape | undefined
    readonly block?: boolean | undefined
  },
): string {
  return cx(
    baseClass,
    variant === "ghost" ? "min-h-touch min-w-touch px-0" : shapeClass[shape],
    variantClass[variant],
    shape === "text" || shape === "compact"
      ? "whitespace-normal wrap-anywhere"
      : "whitespace-nowrap",
    block && "w-full",
  )
}
