import { Button } from "@/design-system/components/Button"
import { Dialog } from "@/design-system/components/Dialog"
import { LinkButton } from "@/design-system/components/LinkButton"
import { Text } from "@/design-system/components/Text"
import { TextField } from "@/design-system/components/TextField"
import { Stack } from "@/design-system/primitives/Stack"
import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react"
import { useState } from "react"
import { requestSignInAtom, signInOpenAtom, signInStatusAtom } from "./atoms"

/**
 * The one sign-in surface: an address and a mailed link, no password. It
 * opens from the desk, and whenever a like or a save needs an account. Its
 * title is all it says about why.
 * @returns The sign-in sheet, or nothing while no one asked for it.
 */
export function SignInSheet() {
  const [open, setOpen] = useAtom(signInOpenAtom)
  const status = useAtomValue(signInStatusAtom)
  const requestSignIn = useAtomSet(requestSignInAtom)
  const [email, setEmail] = useState("")

  return (
    <Dialog
      open={open}
      title="Sign in"
      closeLabel="Close"
      onClose={() => setOpen(false)}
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
        <LinkButton variant="ghost" href="/privacy">
          Privacy and contact
        </LinkButton>
      </Stack>
    </Dialog>
  )
}
