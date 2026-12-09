import { Button } from "@/design-system/components/Button"
import { LinkButton } from "@/design-system/components/LinkButton"
import { cx } from "@/design-system/foundation/classes"

/** The single action a notice may offer: a command (Undo) or a place (View). */
export type NoticeAction =
  | {
    readonly label: string
    readonly onAction: () => void
  }
  | {
    readonly label: string
    readonly href: string
  }

type NoticeProps = {
  readonly label: string
  readonly action?: NoticeAction | undefined
  /**
   * `rail` floats the notice above the deck's action rail, so the controls a
   * reader is using are never covered; `edge` sits on the bottom inset.
   */
  readonly placement?: "edge" | "rail" | undefined
}

/**
 * Renders a transient notice line near the bottom of the screen.
 * @param props - Notice props.
 * @param props.label - Caps message, announced politely.
 * @param props.action - Optional action, such as undoing the last reaction.
 * @param props.placement - Above the deck rail or on the bottom inset.
 * @returns Fixed notice line over the paper ground.
 */
export function Notice({ action, label, placement = "edge" }: NoticeProps) {
  return (
    <div
      className={cx(
        "pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-m",
        placement === "rail"
          ? "pb-[calc(max(0.5rem,env(safe-area-inset-bottom))+4rem)]"
          : "pb-[max(1rem,env(safe-area-inset-bottom))]",
      )}
    >
      <div className="pointer-events-auto flex min-h-touch w-full max-w-[24rem] items-center justify-between gap-m border-[0.125rem] border-ink bg-paper py-2xs pr-s pl-m">
        <p
          role="status"
          className="m-0 font-label text-control font-bold uppercase text-ink"
        >
          {label}
        </p>
        {action === undefined
          ? null
          : "href" in action
          ? (
            <LinkButton variant="ghost" href={action.href}>
              {action.label}
            </LinkButton>
          )
          : (
            <Button variant="ghost" onClick={action.onAction}>
              {action.label}
            </Button>
          )}
      </div>
    </div>
  )
}
