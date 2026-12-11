import { forwardRef, type ReactNode } from "react"

type FeedStateSlideProps = {
  readonly children: ReactNode
}

/**
 * Centers a feed state in one viewport.
 * @param props - State slide props.
 * @param props.children - State content.
 * @returns Full-screen state slide.
 */
export const FeedStateSlide = forwardRef<HTMLElement, FeedStateSlideProps>(
  function FeedStateSlide({ children }, ref) {
    return (
      <section
        ref={ref}
        className="flex h-full min-h-full snap-start items-center justify-center-safe overflow-y-auto px-m py-m pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-xl sm:py-l"
      >
        {children}
      </section>
    )
  },
)
