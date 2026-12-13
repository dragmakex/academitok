import { anonymousPaperLimit } from "@/api/paper-schema"
import { Button } from "@/design-system/components/Button"
import { Dialog } from "@/design-system/components/Dialog"
import { LinkButton } from "@/design-system/components/LinkButton"
import { Text } from "@/design-system/components/Text"
import { TextField } from "@/design-system/components/TextField"
import { Inline } from "@/design-system/primitives/Inline"
import { Stack } from "@/design-system/primitives/Stack"
import { useAtom, useAtomSet } from "@effect/atom-react"
import { useId, useState } from "react"
import {
  requestSignInAtom,
  signInCodeStatusAtom,
  signInOpenAtom,
  signInReasonAtom,
  signInStatusAtom,
  verifySignInCodeAtom,
} from "./atoms"

/**
 * The one sign-in surface: an address, then either the emailed 6-digit code
 * or the sign-in link, with no password. It opens from the menu, whenever a
 * like or a save needs an account, and once an anonymous reader reaches the
 * five-paper scrolling limit. Only the limit gate is mandatory: completing
 * sign-in is its exit; voluntary account-only sign-ins remain dismissible.
 * @returns The sign-in sheet, or nothing while no one asked for it.
 */
export function SignInSheet() {
  const formId = useId()
  const [open, setOpen] = useAtom(signInOpenAtom)
  const [reason, setReason] = useAtom(signInReasonAtom)
  const [status, setStatus] = useAtom(signInStatusAtom)
  const [codeStatus, setCodeStatus] = useAtom(signInCodeStatusAtom)
  const requestSignIn = useAtomSet(requestSignInAtom)
  const verifySignInCode = useAtomSet(verifySignInCodeAtom)
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")

  const enteringCode = status === "sent"
  const required = reason === "limit"
  const trimmedEmail = email.trim()

  const submit = () => {
    if (enteringCode) {
      if (code.length === 6) {
        verifySignInCode({ email: trimmedEmail, code })
      }
      return
    }
    if (trimmedEmail !== "") {
      setCode("")
      requestSignIn({ email: trimmedEmail })
    }
  }

  return (
    <Dialog
      open={open}
      title="Sign in"
      closeLabel="Close"
      dismissible={!required}
      onClose={() => {
        if (required) {
          return
        }
        setOpen(false)
        setReason("action")
      }}
      footer={enteringCode
        ? (
          <Button
            block
            type="submit"
            form={formId}
            disabled={code.length !== 6}
            loading={codeStatus === "verifying"}
          >
            Sign in
          </Button>
        )
        : (
          <Button
            block
            type="submit"
            form={formId}
            disabled={trimmedEmail === ""}
            loading={status === "sending"}
          >
            Send code and link
          </Button>
        )}
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <Stack gap="m">
          {reason === "limit"
            ? (
              <Text tone="muted">
                You have read {anonymousPaperLimit}{" "}
                papers without an account. Create a free account with your email
                to keep reading.
              </Text>
            )
            : null}
          {enteringCode
            ? (
              <>
                <Text tone="muted">
                  We emailed a 6-digit code and a sign-in link to{" "}
                  {trimmedEmail}. Enter the code below or open the link on this
                  device.
                </Text>
                <TextField
                  label="6-digit code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="000000"
                  value={code}
                  error={codeStatus === "invalid"
                    ? "That code is invalid or expired. Check your email or ask for a new one."
                    : codeStatus === "failed"
                    ? "That did not go through. Try again."
                    : undefined}
                  onChange={(event) => {
                    const digits = event
                      .currentTarget
                      .value
                      .replaceAll(/\D/g, "")
                      .slice(0, 6)
                    setCode(digits)
                    if (codeStatus === "invalid" || codeStatus === "failed") {
                      setCodeStatus("idle")
                    }
                  }}
                />
                <Inline gap="s" wrap>
                  <Button
                    variant="secondary"
                    shape="compact"
                    onClick={() => {
                      setCode("")
                      requestSignIn({ email: trimmedEmail })
                    }}
                  >
                    Send a new code
                  </Button>
                  <Button
                    variant="ghost"
                    shape="compact"
                    onClick={() => {
                      setCode("")
                      setCodeStatus("idle")
                      setStatus("idle")
                    }}
                  >
                    Use another email
                  </Button>
                </Inline>
              </>
            )
            : (
              <>
                <TextField
                  label="Email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.currentTarget.value)
                    if (status === "failed") {
                      setStatus("idle")
                    }
                  }}
                />
                {status === "failed"
                  ? (
                    <Text tone="muted">
                      That did not go through. Check the address and try again.
                    </Text>
                  )
                  : null}
              </>
            )}
          <LinkButton
            variant="ghost"
            href="/privacy"
            target={required ? "_blank" : undefined}
          >
            Privacy and contact
          </LinkButton>
        </Stack>
      </form>
    </Dialog>
  )
}
