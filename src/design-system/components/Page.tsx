import type { ReactNode } from "react"

type PageProps = {
  readonly children: ReactNode
  /** The deck: content fills the viewport and scrolls itself. */
  readonly fullBleed?: boolean | undefined
  /** Nameplate printed above the content, outside any centring. */
  readonly header?: ReactNode | undefined
  /** Centres a single message (sign-in, not found) in the space under the nameplate. */
  readonly centered?: boolean | undefined
}

/**
 * Full-page application wrapper with centered, constrained content.
 *
 * Renders as `<main>` — the browser's primary content landmark. The document
 * itself never scrolls (the deck owns the viewport), so a constrained page is
 * its own scroll container; without that, anything below the fold is
 * unreachable. Side and bottom padding clear the device's safe areas.
 *
 * @param props - Page props.
 * @param props.centered - Whether the content is a single centred message.
 * @param props.children - Page content.
 * @param props.fullBleed - Whether content fills the viewport and scrolls itself.
 * @param props.header - Nameplate above the content.
 * @returns A semantic page wrapper.
 */
export function Page(
  { centered = false, children, fullBleed = false, header }: PageProps,
) {
  if (fullBleed) {
    return (
      <main className="min-h-screen bg-paper">
        {children}
      </main>
    )
  }

  return (
    <main className="h-[100dvh] overflow-y-auto overscroll-y-contain bg-paper">
      <div className="mx-auto flex min-h-full max-w-[66rem] flex-col px-[max(1rem,env(safe-area-inset-left),env(safe-area-inset-right))] pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-[max(1.5rem,env(safe-area-inset-left),env(safe-area-inset-right))]">
        {header}
        {centered
          ? (
            <div className="flex flex-1 flex-col py-xl">
              {/* `my-auto`, not `justify-center`: a message taller than the screen keeps its top. */}
              <div className="my-auto">
                {children}
              </div>
            </div>
          )
          : (
            <div className="pt-l">
              {children}
            </div>
          )}
      </div>
    </main>
  )
}
