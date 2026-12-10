import { usePressAnswer } from "@/design-system/foundation/motion-engine"
import { useAppHeight } from "@/design-system/foundation/useAppHeight"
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
 * unreachable. Side and bottom padding clear the device's safe areas. Its
 * height is `h-app`: the area the browser really shows (`useAppHeight`), so
 * nothing pinned to the bottom edge sits under a toolbar or a keyboard.
 *
 * Every screen is composed on a `Page`, so this is where every control learns
 * to answer a press (`usePressAnswer`). A printed page arrives in order: the
 * nameplate with the first paint, its content a step after
 * (`animate-arrive-line` — CSS and opacity only, so it never waits on a
 * script and never moves anything a test measures).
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
  usePressAnswer()
  useAppHeight()

  if (fullBleed) {
    return (
      <main className="h-app overflow-hidden bg-paper">
        {children}
      </main>
    )
  }

  return (
    <main className="h-app overflow-y-auto overscroll-y-contain bg-paper">
      <div className="mx-auto flex min-h-full max-w-[66rem] flex-col px-[max(1rem,env(safe-area-inset-left),env(safe-area-inset-right))] pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-[max(1.5rem,env(safe-area-inset-left),env(safe-area-inset-right))]">
        {header}
        {centered
          ? (
            <div className="flex flex-1 flex-col py-xl motion-safe:animate-arrive-line">
              {/* `my-auto`, not `justify-center`: a message taller than the screen keeps its top. */}
              <div className="my-auto">
                {children}
              </div>
            </div>
          )
          : (
            <div className="pt-l motion-safe:animate-arrive-line">
              {children}
            </div>
          )}
      </div>
    </main>
  )
}
