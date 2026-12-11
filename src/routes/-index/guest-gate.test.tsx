import {
  anonymousPaperLimit,
  type FeedSnapshot,
  frontPageQuery,
} from "@/api/paper-schema"
import { curatedPapers } from "@/data/papers"
import { HydrationBoundary } from "@/lib/atom-hydration"
import { dehydrate } from "@/lib/atom-utils"
import "@/styles.css"
import { RegistryProvider } from "@effect/atom-react"
import { AsyncResult } from "effect/reactivity"
import { expect, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"
import { App } from "./app"
import { dashboardSnapshotAtom } from "./atoms"

const { recorded, rpcState } = vi.hoisted(() => ({
  recorded: [] as Array<string>,
  rpcState: {
    validCode: "482913",
    signedInEmail: null as string | null,
    unlockedItems: [] as ReadonlyArray<FeedSnapshot["items"][number]>,
  },
}))

vi.mock("@/api/api-client", async () => {
  const Context = await import("effect/Context")
  const Effect = await import("effect/Effect")
  const Layer = await import("effect/Layer")
  const api = {
    rpc: {
      papers_snapshot: () =>
        Effect.succeed({
          origin: "pool" as const,
          pinned: false,
          accountRequired: false,
          guestRemaining: null,
          alsoKeptBy: {},
          alsoLikedBy: {},
          profile: {
            name: "Guest Reader",
            institution: "Guest" as const,
            interests: [],
          },
          query: frontPageQuery,
          items: rpcState.unlockedItems,
          nextCursor: null,
          exploration: 0,
        }),
      papers_saveProfile: () => Effect.die("unexpected saveProfile call"),
      profile_onboard: () => Effect.succeed({ seeded: true as const }),
      papers_react: () =>
        Effect.succeed({ paperId: "p", kind: "hide" as const, active: true }),
      papers_trackViews: () => Effect.void,
      papers_savedList: () =>
        Effect.succeed({ items: [], nextCursor: null, exploration: 0 }),
      papers_topicTags: () => Effect.succeed([]),
      papers_recordGuestView: (
        { input }: { readonly input: { readonly paperId: string } },
      ) => {
        recorded.push(input.paperId)
        return Effect.succeed({
          count: recorded.length,
          limitReached: recorded.length >= anonymousPaperLimit,
        })
      },
      auth_requestSignIn: () => Effect.succeed({ sent: true }),
      auth_verifySignInCode: (
        { input }: {
          readonly input: { readonly email: string; readonly code: string }
        },
      ) => {
        if (input.code === rpcState.validCode) {
          rpcState.signedInEmail = input.email
          return Effect.succeed({ email: input.email })
        }
        return Effect.succeed({ email: null })
      },
      auth_session: () => Effect.succeed({ email: rpcState.signedInEmail }),
    },
  }
  const ApiClient = Context.Service<typeof api>("ApiClient")
  return {
    ApiClient: Object.assign(ApiClient, {
      layer: Layer.succeed(ApiClient)(api),
    }),
  }
})

const renderWithSnapshot = (snapshot: FeedSnapshot) =>
  render(
    <RegistryProvider>
      <HydrationBoundary
        state={[
          dehydrate(
            dashboardSnapshotAtom.remote,
            AsyncResult.success(snapshot),
            Date.now(),
          ),
        ]}
      >
        <App />
      </HydrationBoundary>
    </RegistryProvider>,
  )

test("opens the sign-in sheet immediately when an anonymous reader refreshes after the 5-paper limit", async () => {
  await renderWithSnapshot({
    origin: "pool",
    pinned: false,
    accountRequired: true,
    guestRemaining: 0,
    alsoKeptBy: {},
    alsoLikedBy: {},
    profile: { name: "Guest Reader", institution: "Guest", interests: [] },
    query: frontPageQuery,
    items: [],
    nextCursor: null,
    exploration: 0,
  })

  const dialog = page.getByRole("dialog", { name: "Sign in" })
  await expect.element(dialog).toBeVisible()
  await expect
    .element(
      dialog.getByText(
        "You have read 5 papers without an account. Create a free account with your email to keep reading.",
      ),
    )
    .toBeVisible()
})

test("records scrolled papers and opens the sign-in sheet when advancing past the 5th paper", async () => {
  recorded.length = 0
  const five = curatedPapers.slice(0, anonymousPaperLimit).map((paper) => ({
    paper,
    score: 1,
    accessible: true,
    liked: false,
    bookmarked: false,
    hidden: false,
    exploration: false,
    again: false,
  }))
  await renderWithSnapshot({
    origin: "pool",
    pinned: false,
    accountRequired: false,
    guestRemaining: anonymousPaperLimit,
    alsoKeptBy: {},
    alsoLikedBy: {},
    profile: { name: "Guest Reader", institution: "Guest", interests: [] },
    query: frontPageQuery,
    items: five,
    nextCursor: null,
    exploration: 0,
  })

  // Step through all 5 papers; each active slide records its view, and
  // advancing past the 5th opens the account pop-up.
  for (const item of five) {
    await vi.waitFor(() => expect(recorded).toContain(item.paper.id))
    await page
      .getByRole("article", { name: item.paper.title })
      .getByRole("button", { name: "Next paper" })
      .click()
  }

  expect(recorded).toHaveLength(anonymousPaperLimit)
  await expect
    .element(page.getByRole("dialog", { name: "Sign in" }))
    .toBeVisible()
})

test("lets a blocked guest sign in with the 6-digit code and unlocks the feed immediately", async () => {
  rpcState.signedInEmail = null
  const unlockedPaper = curatedPapers[0]
  rpcState.unlockedItems = [
    {
      paper: unlockedPaper,
      score: 1,
      accessible: true,
      liked: false,
      bookmarked: false,
      hidden: false,
      exploration: false,
      again: false,
    },
  ]

  await renderWithSnapshot({
    origin: "pool",
    pinned: false,
    accountRequired: true,
    guestRemaining: 0,
    alsoKeptBy: {},
    alsoLikedBy: {},
    profile: { name: "Guest Reader", institution: "Guest", interests: [] },
    query: frontPageQuery,
    items: [],
    nextCursor: null,
    exploration: 0,
  })

  const dialog = page.getByRole("dialog", { name: "Sign in" })
  await expect.element(dialog).toBeVisible()

  await dialog.getByLabelText("Email").fill("reader@example.edu")
  await dialog.getByRole("button", { name: "Send code and link" }).click()

  const codeField = dialog.getByLabelText("6-digit code")
  await expect.element(codeField).toBeVisible()

  // Wrong code surfaces an inline error without closing the sheet.
  await codeField.fill("111111")
  await dialog.getByRole("button", { name: "Sign in" }).click()
  await expect
    .element(
      dialog.getByText(
        "That code is invalid or expired. Check your email or ask for a new one.",
      ),
    )
    .toBeVisible()

  // Correct code signs in, closes the sheet and unlocks the feed immediately.
  await codeField.fill(rpcState.validCode)
  await dialog.getByRole("button", { name: "Sign in" }).click()

  await expect
    .element(page.getByRole("article", { name: unlockedPaper.title }))
    .toBeVisible()
  expect(rpcState.signedInEmail).toBe("reader@example.edu")
})
