import { Button } from "@/design-system/components/Button"
import { useState } from "react"

type CopyBlockProps = {
  readonly actionLabel: string
  readonly announcement: string
  readonly label: string
  readonly text: string
}

/**
 * Renders a quoted plain-text block with a clipboard control.
 * @param props - Block props.
 * @param props.actionLabel - Control text while idle.
 * @param props.announcement - Live-region message after a successful copy.
 * @param props.label - Kicker above the quoted text.
 * @param props.text - Plain text written to the clipboard.
 * @returns Quoted block, copy control and polite status region.
 */
export function CopyBlock(
  { actionLabel, announcement, label, text }: CopyBlockProps,
) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle")

  const copy = () => {
    navigator.clipboard.writeText(text).then(
      () => setStatus("copied"),
      () => setStatus("failed"),
    )
  }

  return (
    <div className="flex flex-col gap-s border border-ink p-s">
      <div>
        <p className="m-0 font-label text-meta font-bold uppercase tracking-[0.16em] text-ink-muted">
          {label}
        </p>
        <p className="mt-2xs m-0 whitespace-pre-line break-words font-body text-[0.875rem] leading-[1.45]">
          {text}
        </p>
      </div>
      <Button
        block
        variant="secondary"
        disabled={text === ""}
        onClick={copy}
      >
        {status === "copied"
          ? "Copied"
          : status === "failed"
          ? "Copy failed"
          : actionLabel}
      </Button>
      <span className="sr-only" role="status" aria-live="polite">
        {status === "copied"
          ? announcement
          : status === "failed"
          ? "Could not copy to the clipboard"
          : ""}
      </span>
    </div>
  )
}
