import type { ReactNode } from "react"

type PageProps = {
  readonly children: ReactNode
  readonly fullBleed?: boolean | undefined
}

/**
 * Full-page application wrapper with centered, constrained content.
 *
 * Renders as `<main>` — the browser's primary content landmark. The document
 * itself never scrolls (the deck owns the viewport), so a constrained page is
 * its own scroll container; without that, anything below the fold is
 * unreachable.
 *
 * @param props - Page props.
 * @param props.children - Page content.
 * @param props.fullBleed - Whether content fills the viewport and scrolls itself.
 * @returns A semantic page wrapper.
 */
export function Page({ children, fullBleed = false }: PageProps) {
  return (
    <main
      className={fullBleed
        ? "min-h-screen bg-paper"
        : "h-[100dvh] overflow-y-auto overscroll-y-contain bg-paper"}
    >
      {fullBleed
        ? children
        : (
          <div className="mx-auto max-w-[66rem] px-m py-xl sm:px-l">
            {children}
          </div>
        )}
    </main>
  )
}
