import { Button } from "@/design-system/components/Button"
import { Dialog } from "@/design-system/components/Dialog"
import { Text } from "@/design-system/components/Text"
import { TextField } from "@/design-system/components/TextField"
import { Stack } from "@/design-system/primitives/Stack"
import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react"
import { useState } from "react"
import { requestSignInAtom, signInPromptAtom, signInStatusAtom } from "./atoms"

const reasons = {
  like: "Sign in to like papers.",
  bookmark: "Sign in to save papers.",
  desk: undefined,
} as const

/**
 * The one sign-in surface: an address and a mailed link, no password. It
 * opens from the desk, and whenever a like or a save needs an account, saying
 * which.
 * @returns The sign-in sheet, or nothing while no one asked for it.
 */
export function SignInSheet() {
  const [prompt, setPrompt] = useAtom(signInPromptAtom)
  const status = useAtomValue(signInStatusAtom)
  const requestSignIn = useAtomSet(requestSignInAtom)
  const [email, setEmail] = useState("")
  const reason = prompt === null ? undefined : reasons[prompt]

  return (
    <Dialog
      open={prompt !== null}
      title="Sign in"
      closeLabel="Close"
      onClose={() => setPrompt(null)}
      footer={
        <Button
          block
          disabled={email.trim() === ""}
          loading={status === "sending"}
          onClick={() => requestSignIn({ email })}
        >
          Send me a link
        </Button>
      }
    >
      <Stack gap="m">
        {reason === undefined ? null : (
          <Text>
            {reason}
          </Text>
        )}
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(event) => setEmail(event.currentTarget.value)}
        />
        {status === "sent"
          ? (
            <Text tone="muted">
              Check your mail for the link.
            </Text>
          )
          : status === "failed"
          ? (
            <Text tone="muted">
              That did not go through. Check the address and try again.
            </Text>
          )
          : null}
      </Stack>
    </Dialog>
  )
}
