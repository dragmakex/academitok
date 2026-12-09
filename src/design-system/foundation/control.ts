import { cx } from "./classes"

/*
 * One recipe for everything a reader can press. Every control is at least
 * 44pt tall, labels in caps at `text-control`, answers a press with a short
 * stamp (reduced motion drops it), and draws its toggle state from
 * `aria-pressed`, so the state a screen reader hears is the state on screen.
 */
const baseClass =
  "inline-flex shrink-0 touch-manipulation select-none items-center justify-center gap-xs min-h-touch min-w-touch border font-label text-control font-bold uppercase no-underline cursor-pointer transition-[color,background-color,border-color,transform] duration-100 motion-safe:active:scale-[0.97] focus-visible:outline-[0.125rem] focus-visible:outline-offset-[0.125rem] focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40"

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
  /** A declining choice. Pressed, it is struck through. */
  quiet:
    "border-rule-soft bg-paper text-ink-muted hover:not-disabled:border-ink hover:not-disabled:text-ink aria-pressed:line-through",
  /** An underlined word, for secondary navigation and dismissal. No sides: it aligns with text. */
  ghost:
    "border-transparent bg-transparent text-ink underline underline-offset-4 hover:not-disabled:text-ink-muted",
  /** A bare glyph, for steppers. */
  plain:
    "border-transparent bg-transparent text-ink hover:not-disabled:bg-ink hover:not-disabled:text-paper",
} as const

const shapeClass = {
  /** A labelled control. */
  text: "px-m text-center",
  /** A labelled control in a dense set: tighter sides, may wrap to two lines. */
  compact: "px-s text-center",
  /** A square glyph control. */
  icon: "size-touch px-0",
} as const

export type ControlVariant = keyof typeof variantClass
export type ControlShape = keyof typeof shapeClass

/**
 * Builds the class list for a pressable control.
 * @param options - Control look.
 * @param options.variant - Visual weight.
 * @param options.shape - Labelled, compact or square glyph.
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
    variant === "ghost" ? "px-0" : shapeClass[shape],
    variantClass[variant],
    shape === "compact" ? "whitespace-normal" : "whitespace-nowrap",
    block && "w-full",
  )
}
