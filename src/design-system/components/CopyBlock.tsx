import { Button } from "@/design-system/components/Button"
import { fade, rem, travel } from "@/design-system/foundation/motion"
import {
  enterFrom,
  MotionProvider,
  useMotion,
} from "@/design-system/foundation/MotionProvider"
import { AnimatePresence } from "motion/react"
import * as m from "motion/react-m"
import { useState } from "react"

type CopyBlockProps = {
  readonly actionLabel: string
  readonly announcement: string
  readonly label: string
  readonly text: string
}

/**
 * The word on the copy control. When it changes, the old word leaves before
 * the new one rises: the answer to the press.
 * @param props - Label props.
 * @param props.children - The word.
 * @returns The word, entering.
 */
function CopyWord({ children }: { readonly children: string }) {
  const motion = useMotion()
  const hidden = motion.reduce
    ? { opacity: 0 }
    : { opacity: 0, y: rem(travel.settle) }
  return (
    <m.span
      className="inline-block"
      initial={enterFrom(motion, hidden)}
      animate={{ opacity: 1, y: 0 }}
      exit={hidden}
      transition={fade.quick}
    >
      {children}
    </m.span>
  )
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
  const word = status === "copied"
    ? "Copied"
    : status === "failed"
    ? "Copy failed"
    : actionLabel

  const copy = () => {
    navigator.clipboard.writeText(text).then(
      () => setStatus("copied"),
      () => setStatus("failed"),
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-s border border-ink p-s">
      <div>
        <p className="m-0 wrap-anywhere font-label text-meta font-bold uppercase tracking-[0.16em] text-ink-muted">
          {label}
        </p>
        <p className="mt-2xs m-0 whitespace-pre-line wrap-anywhere font-body text-[0.875rem] leading-[1.45]">
          {text}
        </p>
      </div>
      <Button
        block
        variant="secondary"
        disabled={text === ""}
        onClick={copy}
      >
        <MotionProvider>
          <AnimatePresence mode="wait">
            <CopyWord key={word}>
              {word}
            </CopyWord>
          </AnimatePresence>
        </MotionProvider>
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
