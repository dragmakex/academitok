import { controlClass } from "@/design-system/foundation/control"
import type { LucideIcon } from "lucide-react"
import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from "react"

type IconButtonLook = {
  /** Glyph from the one icon set the sheet uses. */
  readonly icon: LucideIcon
  /** Accessible name and pointer tooltip; a glyph alone never names a control. */
  readonly label: string
  /** `red` and `blue` print the pressed state in the like and save inks. */
  readonly variant?: "secondary" | "soft" | "plain" | "red" | "blue" | undefined
}

type IconButtonAsButton =
  & IconButtonLook
  & Omit<
    ButtonHTMLAttributes<HTMLButtonElement>,
    "aria-label" | "children" | "className" | "style" | "title"
  >
  & { readonly href?: undefined }

type IconButtonAsLink =
  & IconButtonLook
  & Omit<
    AnchorHTMLAttributes<HTMLAnchorElement>,
    "aria-label" | "children" | "className" | "style" | "title"
  >
  & { readonly href: string }

type IconButtonProps = IconButtonAsButton | IconButtonAsLink

const glyphSize = "1.25rem"

/**
 * Renders a 44pt square glyph control, as a button or, given `href`, a link.
 * A toggle passes `aria-pressed`; when it is on, the glyph is filled
 * (heart.fill, bookmark.fill) as well as inverted.
 *
 * @param props - Glyph, label, look, and button or anchor attributes.
 * @returns Square glyph control.
 */
export function IconButton(props: IconButtonProps) {
  if (props.href !== undefined) {
    const { icon: Icon, label, variant = "secondary", ...anchor } = props
    return (
      <a
        {...anchor}
        aria-label={label}
        title={label}
        className={controlClass({ shape: "icon", variant })}
      >
        <Icon aria-hidden="true" size={glyphSize} strokeWidth={1.75} />
      </a>
    )
  }

  const {
    icon: Icon,
    label,
    type = "button",
    variant = "secondary",
    ...button
  } = props
  return (
    <button
      {...button}
      type={type}
      aria-label={label}
      title={label}
      className={controlClass({ shape: "icon", variant })}
    >
      <Icon
        aria-hidden="true"
        size={glyphSize}
        strokeWidth={1.75}
        fill={button["aria-pressed"] === true ? "currentColor" : "none"}
      />
    </button>
  )
}
