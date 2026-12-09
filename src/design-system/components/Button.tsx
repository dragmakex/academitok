import {
  controlClass,
  type ControlShape,
  type ControlVariant,
} from "@/design-system/foundation/control"
import type { ButtonHTMLAttributes, ReactNode } from "react"

type ButtonProps =
  & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "style">
  & {
    readonly children: ReactNode
    readonly variant?: ControlVariant | undefined
    readonly shape?: Exclude<ControlShape, "icon"> | undefined
    /** Fills the row, for the single action of a sheet or a card. */
    readonly block?: boolean | undefined
    readonly loading?: boolean | undefined
  }

/**
 * Renders a semantic application button on the shared control recipe.
 * Toggles pass `aria-pressed`; the recipe draws the pressed state from it.
 *
 * @param props - Button props.
 * @param props.block - Whether the button fills its row.
 * @param props.children - Button label content.
 * @param props.disabled - Whether the button is disabled.
 * @param props.loading - Whether to show the busy state.
 * @param props.shape - Labelled or compact.
 * @param props.type - Button type attribute.
 * @param props.variant - Visual weight.
 * @returns A styled button element.
 */
export function Button(
  {
    block,
    children,
    disabled,
    loading = false,
    shape,
    type = "button",
    variant = "primary",
    ...props
  }: ButtonProps,
) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={controlClass({ block, shape, variant })}
    >
      {loading ? "Working" : children}
    </button>
  )
}
