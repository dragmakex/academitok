import { Card } from "@/design-system/components/Card"
import { Heading } from "@/design-system/components/Heading"
import { Text } from "@/design-system/components/Text"
import { Stack } from "@/design-system/primitives/Stack"
import type { ReactNode } from "react"

type EmptyStateProps = {
  readonly title: string
  readonly description?: string | undefined
  readonly action?: ReactNode | undefined
}

/**
 * Standard empty-state pattern: a centred title, optional guidance and at
 * most one way forward. `ErrorState` prints the same layout.
 *
 * Uses `role="status"` so assistive technology announces the
 * empty state without interrupting the user.
 *
 * @param props - Empty-state props.
 * @param props.title - Empty-state title.
 * @param props.description - Supporting text.
 * @param props.action - Optional recovery or creation action.
 * @returns A semantic empty-state surface.
 */
export function EmptyState({ action, description, title }: EmptyStateProps) {
  return (
    <div role="status" className="mx-auto w-full max-w-[32rem] text-center">
      <Card tone="subtle">
        <Stack gap="s" align="center">
          <Heading as="h2" tone="section">
            {title}
          </Heading>
          {description !== undefined && (
            <Text tone="muted" align="center">
              {description}
            </Text>
          )}
          {action}
        </Stack>
      </Card>
    </div>
  )
}
