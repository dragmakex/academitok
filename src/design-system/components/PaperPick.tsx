import { Button } from "@/design-system/components/Button"
import { cx } from "@/design-system/foundation/classes"

type PaperPickProps = {
  readonly topic: string
  readonly title: string
  readonly decision: "keep" | "discard" | undefined
  readonly onKeep: () => void
  readonly onSkip: () => void
}

/**
 * Renders one paper candidate as a framed newspaper clipping with Keep / Skip
 * stamps of equal width, aligned down the list, for onboarding selection. The
 * two stamps behave alike: pressed, Keep prints blue and Skip prints red, and
 * the clipping's frame takes the same ink.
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
        "border border-l-[0.1875rem] bg-paper px-s py-s transition-colors sm:px-l sm:py-m",
        kept
          ? "border-ink-blue border-l-ink-blue"
          : discarded
          ? "border-ink-red border-l-ink-red"
          : "border-rule-soft border-l-rule-soft",
      )}
    >
      <div className="flex flex-col gap-s sm:flex-row sm:items-center sm:justify-between sm:gap-l">
        <div className="min-w-0 flex-1">
          <p className="m-0 wrap-anywhere font-label text-meta font-bold uppercase tracking-[0.18em] text-ink-muted">
            {topic}
          </p>
          <h3 className="m-0 mt-2xs wrap-anywhere font-display text-[clamp(0.95rem,1.4vw,1.25rem)] font-bold leading-[1.24] tracking-[-0.01em] text-ink">
            {title}
          </h3>
        </div>
        <div
          role="group"
          aria-label={`Selection for ${title}`}
          className="grid shrink-0 grid-cols-2 gap-xs sm:w-[13rem]"
        >
          <Button
            block
            variant="blue"
            aria-label={`Keep ${title}`}
            aria-pressed={kept}
            onClick={onKeep}
          >
            Keep
          </Button>
          <Button
            block
            variant="red"
            aria-label={`Skip ${title}`}
            aria-pressed={discarded}
            onClick={onSkip}
          >
            Skip
          </Button>
        </div>
      </div>
    </article>
  )
}
