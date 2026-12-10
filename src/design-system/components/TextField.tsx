import { Inline } from "@/design-system/primitives/Inline"
import { Stack } from "@/design-system/primitives/Stack"
import { type InputHTMLAttributes, type ReactNode, useId } from "react"
import { Text } from "./Text"

type TextFieldProps =
  & Omit<InputHTMLAttributes<HTMLInputElement>, "className">
  & {
    readonly label: string
    readonly hint?: ReactNode | undefined
    readonly error?: ReactNode | undefined
  }

/**
 * Renders a labeled text field with optional hint and error text.
 *
 * @param props - Field props.
 * @param props.error - Optional validation or error message.
 * @param props.hint - Optional helper text.
 * @param props.id - Optional explicit field id.
 * @param props.label - Visible field label.
 * @returns A semantic text field wrapper.
 */
export function TextField(
  { error, hint, id, label, ...props }: TextFieldProps,
) {
  const generatedId = useId()
  const fieldId = id ?? generatedId

  return (
    <Stack gap="2xs">
      <label htmlFor={fieldId}>
        <Text as="span" tone="label">
          {label}
        </Text>
      </label>
      <input
        {...props}
        id={fieldId}
        className="box-border min-h-touch min-w-0 w-full border-0 border-b border-ink bg-paper px-0 py-2xs font-body text-[1rem] text-ink focus:border-b-[0.125rem] focus:outline-none disabled:text-ink-muted"
      />
      {(hint || error) && (
        <Inline gap="xs" align="start" wrap>
          {hint && (
            <Text as="span" tone="caption">
              {hint}
            </Text>
          )}
          {error && (
            <Text as="span" tone="danger">
              {error}
            </Text>
          )}
        </Inline>
      )}
    </Stack>
  )
}
