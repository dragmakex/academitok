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
import { act } from "react"
import { expect, onTestFinished, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page, userEvent } from "vitest/browser"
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

const blockedSnapshot: FeedSnapshot = {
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
}

test("opens the sign-in sheet immediately when an anonymous reader refreshes after the 5-paper limit", async () => {
  await renderWithSnapshot(blockedSnapshot)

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

test("keeps the 5-paper account gate open after dismissing gestures", async () => {
  await renderWithSnapshot(blockedSnapshot)
  const dialog = page.getByRole("dialog", { name: "Sign in" })
  await expect.element(dialog).toBeVisible()
  await expect
    .element(dialog.getByRole("button", { name: "Close", exact: true }))
    .not
    .toBeInTheDocument()
  await expect
    .element(page.getByRole("button", { name: "Close Sign in", exact: true }))
    .not
    .toBeInTheDocument()

  await userEvent.keyboard("{Escape}")
  await dialog.getByLabelText("Email").fill("reader@example.edu")
  await expect.element(dialog).toBeVisible()

  const scrim = dialog.element().previousElementSibling
  if (!(scrim instanceof HTMLElement)) {
    throw new Error("The account gate's scrim was not rendered")
  }
  await userEvent.click(page.elementLocator(document.body), {
    position: { x: 4, y: 4 },
  })
  await expect.element(dialog).toBeVisible()

  for (let index = 0; index < 6; index += 1) {
    await userEvent.tab()
    expect(dialog.element().contains(document.activeElement)).toBe(true)
    await userEvent.tab({ shift: true })
    expect(dialog.element().contains(document.activeElement)).toBe(true)
  }
})

test("makes the background inert while the required account gate is open", async () => {
  await renderWithSnapshot(blockedSnapshot)
  const dialog = page.getByRole("dialog", { name: "Sign in" })
  await expect.element(dialog).toBeVisible()

  const backgroundSignIn = [...document.querySelectorAll<HTMLButtonElement>(
    "button",
  )]
    .find((button) =>
      button.textContent?.trim() === "Sign in"
      && !dialog.element().contains(button)
    )
  if (backgroundSignIn === undefined) {
    throw new Error("The background sign-in trigger was not rendered")
  }

  await vi.waitFor(() => {
    expect(backgroundSignIn.closest("[inert]")).not.toBeNull()
  })
})

test("opens privacy separately without dismissing the required account gate", async () => {
  await renderWithSnapshot(blockedSnapshot)
  const dialog = page.getByRole("dialog", { name: "Sign in", exact: true })
  await expect.element(dialog).toBeVisible()
  const privacy = dialog.getByRole("link", {
    name: "Privacy and contact",
    exact: true,
  })
  await expect.element(privacy).toHaveAttribute("target", "_blank")
  await expect
    .element(privacy)
    .toHaveAttribute("rel", "noopener noreferrer")
})

test("keeps the feed still while a voluntary sign-in opens and dismisses", async () => {
  rpcState.signedInEmail = null
  rpcState.unlockedItems = []
  recorded.length = 0
  await renderWithSnapshot({
    origin: "pool",
    pinned: false,
    accountRequired: false,
    guestRemaining: anonymousPaperLimit,
    alsoKeptBy: {},
    alsoLikedBy: {},
    profile: { name: "Guest Reader", institution: "Guest", interests: [] },
    query: frontPageQuery,
    items: curatedPapers.slice(0, 2).map((paper) => ({
      paper,
      score: 1,
      accessible: true,
      liked: false,
      bookmarked: false,
      hidden: false,
      exploration: false,
      again: false,
    })),
    nextCursor: null,
    exploration: 0,
  })

  const section = document.querySelector<HTMLElement>(
    "section[aria-label='Academic paper feed']",
  )
  const scroller = section?.querySelector<HTMLElement>(".snap-y")
  const paper = section?.querySelector<HTMLElement>("article")
  const masthead = section?.querySelector<HTMLElement>("header")
  if (
    section === null
    || scroller === null
    || scroller === undefined
    || paper === null
    || paper === undefined
    || masthead === null
    || masthead === undefined
  ) {
    throw new Error("The stable feed fixture did not render its deck")
  }
  const elements = [section, scroller, paper, masthead]
  type Frame = ReturnType<typeof sample>
  const sample = () => ({
    scrollTop: scroller.scrollTop,
    elements: elements.map((element) => {
      const rect = element.getBoundingClientRect()
      return {
        connected: element.isConnected,
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        opacity: getComputedStyle(element).opacity,
      }
    }),
  })
  await vi.waitFor(() => {
    expect(
      sample().elements.every((element) =>
        element.connected && element.opacity === "1"
      ),
    )
      .toBe(true)
  })
  const baseline = sample()
  const frames: Array<Frame> = []
  let recording = true
  const capture = () => {
    if (recording) {
      frames.push(sample())
      requestAnimationFrame(capture)
    }
  }
  const testWindow = window as unknown as {
    stopDeckMotionProbe?: () => void
  }
  testWindow.stopDeckMotionProbe = () => {
    recording = false
  }
  onTestFinished(() => {
    recording = false
    delete testWindow.stopDeckMotionProbe
  })
  capture()

  await page.getByRole("button", { name: "Open menu", exact: true }).click()
  const menu = page.getByRole("dialog", { name: "Menu", exact: true })
  await menu.getByRole("button", { name: "Sign in", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Sign in", exact: true })
  await expect.element(dialog).toBeVisible()
  await expect.element(dialog.getByLabelText("Email")).toBeVisible()
  expect(dialog.element().textContent ?? "").not.toContain(
    "You have read 5 papers",
  )
  await expect.element(menu).not.toBeInTheDocument()
  const menuOpener = document.querySelector<HTMLButtonElement>(
    "button[aria-label=\"Open menu\"]",
  )
  if (menuOpener === null) {
    throw new Error("The menu opener was not rendered")
  }
  menuOpener.click()
  await vi.waitFor(() => {
    expect(document.querySelector("aside[aria-label='Menu']")).toBeNull()
  })
  const closed = page.getByRole("button", {
    name: "Close Sign in",
    exact: true,
  })
  await closed.click({ position: { x: 4, y: 4 } })
  await expect.element(dialog).not.toBeInTheDocument()
  const frameWhenClosed = frames.length
  await vi.waitFor(() => {
    expect(frames.length - frameWhenClosed).toBeGreaterThan(12)
  })
  recording = false

  const unstable = frames.filter((frame) =>
    frame.scrollTop !== baseline.scrollTop
    || frame.elements.some((element, index) =>
      JSON.stringify(element) !== JSON.stringify(baseline.elements[index])
    )
  )
  expect(unstable, JSON.stringify(unstable.slice(0, 4), null, 2)).toEqual([])
})

test("blocks edge touch events while the voluntary sign-in is open", async () => {
  await page.viewport(390, 844)
  onTestFinished(() => page.viewport(1440, 1024))
  await renderWithSnapshot({
    ...blockedSnapshot,
    accountRequired: false,
    guestRemaining: anonymousPaperLimit,
    items: curatedPapers.slice(0, anonymousPaperLimit).map((paper) => ({
      paper,
      score: 1,
      accessible: true,
      liked: false,
      bookmarked: false,
      hidden: false,
      exploration: false,
      again: false,
    })),
  })
  await page.getByRole("button", { name: "Open menu", exact: true }).click()
  const menu = page.getByRole("dialog", { name: "Menu", exact: true })
  await menu.getByRole("button", { name: "Sign in", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Sign in", exact: true })
  await expect.element(dialog).toBeVisible()
  await expect.element(menu).not.toBeInTheDocument()

  let receivedTouchMove = false
  const observeTouchMove = () => {
    receivedTouchMove = true
  }
  window.addEventListener("touchmove", observeTouchMove, {
    capture: true,
    once: true,
  })
  onTestFinished(() => {
    window.removeEventListener("touchmove", observeTouchMove, true)
  })

  await act(() => {
    for (
      const [type, clientX] of [
        ["touchstart", 4],
        ["touchmove", 110],
        ["touchend", 110],
      ] as const
    ) {
      const touch = new Touch({
        identifier: 0,
        target: document.body,
        clientX,
        clientY: 360,
      })
      document.body.dispatchEvent(
        new TouchEvent(type, {
          bubbles: true,
          cancelable: true,
          touches: type === "touchend" ? [] : [touch],
          changedTouches: [touch],
        }),
      )
    }
  })

  expect(receivedTouchMove).toBe(true)
  await expect.element(dialog).toBeVisible()
  await expect.element(menu).not.toBeInTheDocument()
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
  const unlockedNext = page
    .getByRole("article", { name: unlockedPaper.title })
    .getByRole("button", { name: "Next paper" })
  await vi.waitFor(() => {
    expect(unlockedNext.element().closest("[inert]")).toBeNull()
  })
  expect(rpcState.signedInEmail).toBe("reader@example.edu")
})
