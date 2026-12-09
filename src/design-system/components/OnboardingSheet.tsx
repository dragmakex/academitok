import type { ReactNode } from "react"

type OnboardingSheetProps = {
  readonly header: ReactNode
  readonly children: ReactNode
  readonly footer: ReactNode
}

/**
 * Full-height newspaper setup sheet with a pinned folio header, a single
 * vertically scrollable list of candidate clippings, and a pinned action bar.
 *
 * @param props - Sheet slots.
 * @param props.header - Pinned top folio and instruction block.
 * @param props.children - Scrollable candidate list.
 * @param props.footer - Pinned bottom action bar.
 * @returns Full-viewport scrollable onboarding sheet.
 */
export function OnboardingSheet({
  children,
  footer,
  header,
}: OnboardingSheetProps) {
  return (
    <section
      aria-label="Set your front page"
      className="flex h-full min-h-0 w-full flex-col overflow-hidden px-s pt-s pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-xl sm:pt-l sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="shrink-0 border-b border-rule-soft pb-s sm:pb-m">
        {header}
      </div>
      <div
        tabIndex={0}
        aria-label="Candidate papers"
        className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain py-s pr-2xs sm:py-m focus-visible:outline-[0.125rem] focus-visible:outline-offset-[-0.125rem] focus-visible:outline-ink"
      >
        {children}
      </div>
      <div className="shrink-0 border-t border-rule-soft pt-s sm:pt-m">
        {footer}
      </div>
    </section>
  )
}
