import { cx } from "@/design-system/foundation/classes"

type PaperPickProps = {
  readonly topic: string
  readonly title: string
  readonly decision: "keep" | "discard" | undefined
  readonly onKeep: () => void
  readonly onSkip: () => void
}

const stampBase =
  "inline-flex min-h-11 min-w-0 sm:min-w-[5.5rem] touch-manipulation items-center justify-center border px-s sm:px-m font-label text-[clamp(0.68rem,0.9vw,0.78rem)] font-bold uppercase tracking-[0.14em] whitespace-nowrap cursor-pointer transition-colors duration-100 focus-visible:outline-2 focus-visible:outline-ink focus-visible:outline-offset-2"

/**
 * Renders one paper candidate as a framed newspaper clipping with aligned
 * Keep / Skip editorial stamps for onboarding selection.
 *
 * @param props - Paper pick props.
 * @param props.topic - Primary topic kicker.
 * @param props.title - Paper headline.
 * @param props.decision - Current reader decision for this paper.
 * @param props.onKeep - Called when the reader stamps Keep.
 * @param props.onSkip - Called when the reader stamps Skip.
 * @returns A padded, responsive clipping choice card.
 */
export function PaperPick({
  decision,
  onKeep,
  onSkip,
  title,
  topic,
}: PaperPickProps) {
  const kept = decision === "keep"
  const discarded = decision === "discard"

  return (
    <article
      className={cx(
        "border border-l-[3px] bg-paper px-s py-s transition-colors duration-100 sm:px-l sm:py-m",
        kept
          ? "border-ink border-l-ink"
          : discarded
          ? "border-rule-soft border-l-paper opacity-65"
          : "border-rule-soft border-l-rule-soft",
      )}
    >
      <div className="flex flex-col gap-s sm:flex-row sm:items-center sm:justify-between sm:gap-l">
        <div className="min-w-0 flex-1">
          <p className="m-0 font-label text-[clamp(0.62rem,0.8vw,0.72rem)] font-bold uppercase tracking-[0.18em] text-ink-muted">
            {topic}
          </p>
          <h3 className="m-0 mt-2xs font-display text-[clamp(0.95rem,1.4vw,1.25rem)] font-bold leading-[1.24] tracking-[-0.01em] text-ink">
            {title}
          </h3>
        </div>
        <div
          role="group"
          aria-label={`Selection for ${title}`}
          className="grid shrink-0 grid-cols-2 gap-xs sm:flex sm:items-center"
        >
          <button
            type="button"
            aria-label={`Keep ${title}`}
            aria-pressed={kept}
            onClick={onKeep}
            className={cx(
              stampBase,
              kept
                ? "border-ink bg-ink text-paper"
                : "border-ink bg-paper text-ink hover:bg-ink hover:text-paper",
            )}
          >
            Keep
          </button>
          <button
            type="button"
            aria-label={`Skip ${title}`}
            aria-pressed={discarded}
            onClick={onSkip}
            className={cx(
              stampBase,
              discarded
                ? "border-rule-soft bg-paper text-ink-muted line-through hover:border-ink hover:text-ink"
                : "border-rule-soft bg-paper text-ink-muted hover:border-ink hover:text-ink",
            )}
          >
            Skip
          </button>
        </div>
      </div>
    </article>
  )
}
