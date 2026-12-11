/**
 * Sign-in landing page (SPEC §17.5). The link in the mail is the credential, so
 * this page spends it once on mount over the same-origin RPC (the reader cookie
 * rides along) and reports the result in the broadsheet voice.
 */

import { ApiClient } from "@/api/api-client"
import type { SessionInfo } from "@/api/auth-schema"
import { EmptyState } from "@/design-system/components/EmptyState"
import { LinkButton } from "@/design-system/components/LinkButton"
import { Masthead } from "@/design-system/components/Masthead"
import { Page } from "@/design-system/components/Page"
import { createFileRoute } from "@tanstack/react-router"
import { Effect } from "effect"
import { useEffect, useState } from "react"
import { backToFrontPage } from "../-lib/navigation"
import { pageHead } from "../__root"

/**
 * Head entries for the sign-in landing page.
 * @returns Title and description; the page is not indexed.
 */
export const verifyHead = () =>
  pageHead({
    title: "AcademiTok",
    description:
      "Spending an AcademiTok sign-in link so your topics follow you across devices.",
  })

export const Route = createFileRoute("/auth/verify")({
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === "string" ? search.token : "",
  }),
  head: verifyHead,
  component: VerifyPage,
})

/**
 * Spends one token over the RPC; strict-mode double-mounts must not
 * double-spend a single-use credential, so spent tokens are memoised.
 */
const spentTokens = new Set<string>()
const spendSignIn = (token: string): Promise<SessionInfo> =>
  Effect.runPromise(
    Effect
      .gen(function*() {
        const { rpc } = yield* ApiClient
        return yield* rpc.auth_verifySignIn({ token })
      })
      .pipe(Effect.provide(ApiClient.layer)),
  )

type VerifyOutcome =
  | { readonly state: "pending" }
  | { readonly state: "signed"; readonly email: string }
  | { readonly state: "spent" }
  | { readonly state: "failed" }

/**
 * Outcome of spending the link.
 * @returns A single broadsheet notice: signed in, or the link is spent.
 */
function VerifyPage() {
  const { token } = Route.useSearch()
  const [outcome, setOutcome] = useState<VerifyOutcome>(
    token === "" ? { state: "spent" } : { state: "pending" },
  )

  useEffect(() => {
    if (token === "" || spentTokens.has(token)) {
      return
    }
    spentTokens.add(token)
    let cancelled = false
    spendSignIn(token).then(
      (session) => {
        if (!cancelled) {
          setOutcome(
            session.email === null
              ? { state: "spent" }
              : { state: "signed", email: session.email },
          )
        }
      },
      () => {
        if (!cancelled) {
          setOutcome({ state: "failed" })
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [token])

  return (
    <Page centered header={<Masthead back={backToFrontPage} />}>
      <EmptyState
        title={outcome.state === "signed"
          ? "This device is signed in."
          : outcome.state === "failed"
          ? "That request did not go through."
          : outcome.state === "pending"
          ? "Signing in this device…"
          : "That link is spent."}
        description={outcome.state === "signed"
          ? `This device now keeps the topics and papers of ${outcome.email}. Sign in on another device to carry them there too.`
          : outcome.state === "failed"
          ? "Ask for a fresh code or link on your device and try again."
          : outcome.state === "pending"
          ? "One moment while this device signs in."
          : "Sign-in links and codes work once and expire in 15 minutes. Ask for a fresh one on your device."}
        action={
          <LinkButton href="/">
            Read the front page
          </LinkButton>
        }
      />
    </Page>
  )
}
