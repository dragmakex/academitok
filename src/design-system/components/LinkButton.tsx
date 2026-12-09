import {
  controlClass,
  type ControlShape,
  type ControlVariant,
} from "@/design-system/foundation/control"
import type { AnchorHTMLAttributes, ReactNode } from "react"

type LinkButtonProps =
  & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "className" | "style">
  & {
    readonly children: ReactNode
    readonly variant?: ControlVariant | undefined
    readonly shape?: Exclude<ControlShape, "icon"> | undefined
    /** Fills the row, for the single action of a sheet or a card. */
    readonly block?: boolean | undefined
  }

/**
 * Renders a link that looks and sizes exactly like a `Button`. It opens in
 * place unless the caller asks for a new tab; a new tab never leaks the
 * opener or the referrer.
 *
 * @param props - Link props.
 * @param props.block - Whether the link fills its row.
 * @param props.children - Link content.
 * @param props.rel - Link relationship; defaulted for new tabs.
 * @param props.shape - Labelled or compact.
 * @param props.target - Browsing context; omitted opens in place.
 * @param props.variant - Visual weight.
 * @returns Styled anchor.
 */
export function LinkButton(
  { block, children, rel, shape, target, variant = "primary", ...props }:
    LinkButtonProps,
) {
  return (
    <a
      {...props}
      target={target}
      rel={target === "_blank" ? rel ?? "noopener noreferrer" : rel}
      className={controlClass({ block, shape, variant })}
    >
      {children}
    </a>
  )
}
