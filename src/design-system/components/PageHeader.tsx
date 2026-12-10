import { Heading } from "@/design-system/components/Heading"
import { Text } from "@/design-system/components/Text"
import { Inline } from "@/design-system/primitives/Inline"
import { Stack } from "@/design-system/primitives/Stack"
import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"

type PageHeaderProps = {
  readonly title: string
  readonly description?: string | undefined
  readonly actions?: ReactNode | undefined
  /** Blue bookmark, centred, replaces the visible title; `title` names the heading. */
  readonly icon?: LucideIcon | undefined
}

/**
 * Page header pattern for application surfaces.
 *
 * Renders as `<header>` — the browser's introductory content landmark.
 *
 * @param props - Page header props.
 * @param props.title - Page title.
 * @param props.description - Supporting page description.
 * @param props.actions - Optional action area.
 * @param props.icon - Optional blue bookmark replacing the visible title text.
 * @returns A semantic page header.
 */
export function PageHeader(
  { actions, description, icon: Icon, title }: PageHeaderProps,
) {
  return (
    <header className={Icon === undefined ? undefined : "flex justify-center"}>
      <Inline align="between" wrap>
        <Stack gap="2xs">
          <Heading as="h1" tone="page">
            {Icon === undefined ? title : (
              <>
                <Icon
                  aria-hidden="true"
                  className="size-[2.25rem] text-ink-blue"
                  strokeWidth={1.5}
                />
                <span className="sr-only">
                  {title}
                </span>
              </>
            )}
          </Heading>
          {description !== undefined && (
            <Text tone="muted">
              {description}
            </Text>
          )}
        </Stack>
        {actions && (
          <div>
            {actions}
          </div>
        )}
      </Inline>
    </header>
  )
}
