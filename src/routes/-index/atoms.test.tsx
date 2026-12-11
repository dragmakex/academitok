import {
  type FeedItem,
  type FeedSnapshot,
  frontPageQuery,
} from "@/api/paper-schema"
import { curatedPapers } from "@/data/papers"
import { Notice } from "@/design-system/components/Notice"
import { reactionFailureNotice } from "@/lib/feed-analytics"
import type { RemovedItem } from "@/lib/feed-items"
import { AsyncResult, Atom, AtomRegistry } from "effect/reactivity"
import { expect, test, vi } from "vitest"
import { render } from "vitest-browser-react"
import { page } from "vitest/browser"
import {
  dashboardSnapshotAtom,
  filterDraftTopicsAtom,
  reactionFailureAtom,
  reactToPaperAtom,
  recordGuestViewAtom,
  restoreHiddenPaperAtom,
  toggleSavedPaperAtom,
  topicTagsAtom,
} from "./atoms"

const { rpc } = vi.hoisted(() => ({
  rpc: { refuse: true, snapshots: 0, topicTagCalls: 0, guestViews: 0 },
}))

vi.mock("@/api/api-client", async () => {
  const Context = await import("effect/Context")
  const Effect = await import("effect/Effect")
  const Layer = await import("effect/Layer")
  const answer = () =>
    rpc.refuse
      ? Effect.fail(new Error("refused"))
      : Effect.succeed({ paperId: "p", kind: "like", active: true })
  const api = {
    rpc: {
      papers_snapshot: () => {
        rpc.snapshots += 1
        return answer()
      },
      papers_saveProfile: answer,
      profile_onboard: answer,
      papers_react: answer,
      papers_trackViews: answer,
      papers_savedList: answer,
      papers_topicTags: ({ topics }: { topics: ReadonlyArray<string> }) => {
        rpc.topicTagCalls += 1
        return Effect.succeed(
          topics.includes("Computer Science")
            ? ["Artificial Intelligence", "Large Language Models"]
            : ["Cancer Incidence"],
        )
      },
      papers_recordGuestView: () => {
        rpc.guestViews += 1
        return Effect.succeed({
          count: rpc.guestViews,
          limitReached: rpc.guestViews >= 5,
        })
      },
    },
  }
  const ApiClient = Context.Service<typeof api>("ApiClient")
  return {
    ApiClient: Object.assign(ApiClient, {
      layer: Layer.succeed(ApiClient)(api),
    }),
  }
})

const settled = async (
  registry: AtomRegistry.AtomRegistry,
  atom: typeof reactToPaperAtom,
) => {
  await vi.waitFor(() => expect(registry.get(atom)._tag).not.toBe("Initial"))
}

test("the edition a page was rendered with is kept, not fetched over", async () => {
  rpc.refuse = false
  rpc.snapshots = 0
  const registry = AtomRegistry.make()
  const trending: FeedSnapshot = {
    origin: "pool",
    pinned: false,
    accountRequired: false,
    guestRemaining: null,
    alsoKeptBy: {},
    alsoLikedBy: {},
    profile: { name: "Guest Reader", institution: "Guest", interests: [] },
    query: { ...frontPageQuery, sort: "trending" },
    items: [],
    nextCursor: null,
    exploration: 0,
  }

  registry.setSerializable(
    "@app/index/paper-feed",
    dashboardSnapshotAtom.remote[Atom.SerializableTypeId].encode(
      AsyncResult.success(trending),
    ),
  )
  const unmount = registry.mount(dashboardSnapshotAtom)
  await new Promise((resolve) => setTimeout(resolve, 50))
  const shown = registry.get(dashboardSnapshotAtom)
  unmount()

  // Fetching on mount would replace the trending deck with the front page.
  expect(rpc.snapshots).toBe(0)
  expect(shown._tag === "Success" ? shown.value.query.sort : shown._tag)
    .toBe("trending")
})

test("a refused reaction records the kind the desk never received", async () => {
  rpc.refuse = true
  const registry = AtomRegistry.make()

  registry.set(reactToPaperAtom, { kind: "like", paperId: "p" })
  await settled(registry, reactToPaperAtom)
  expect(registry.get(reactionFailureAtom)).toBe("like")

  registry.set(reactionFailureAtom, null)
  registry.set(toggleSavedPaperAtom, "p")
  await vi.waitFor(() =>
    expect(registry.get(reactionFailureAtom)).toBe("bookmark")
  )

  registry.set(reactionFailureAtom, null)
  const removed: RemovedItem<FeedItem> = {
    item: {
      paper: curatedPapers[0],
      score: 0,
      accessible: true,
      liked: false,
      bookmarked: false,
      hidden: false,
      exploration: false,
      again: false,
    },
    index: 0,
  }
  registry.set(restoreHiddenPaperAtom, removed)
  await vi.waitFor(() => expect(registry.get(reactionFailureAtom)).toBe("hide"))
})

test("a successful reaction records no failure", async () => {
  rpc.refuse = false
  const registry = AtomRegistry.make()

  registry.set(reactToPaperAtom, { kind: "bookmark", paperId: "p" })
  await settled(registry, reactToPaperAtom)
  expect(registry.get(reactionFailureAtom)).toBeNull()
})

test("the refusal is announced as a status line with no action", async () => {
  await render(<Notice label={reactionFailureNotice("hide")} />)

  await expect.element(page.getByRole("status")).toHaveTextContent(
    "Could not hide the paper",
  )
  expect(document.querySelector("button")).toBeNull()
})

test("selecting filter topics loads their specific tags and clears without a request", async () => {
  rpc.topicTagCalls = 0
  const registry = AtomRegistry.make()
  const unmount = registry.mount(topicTagsAtom)

  try {
    await vi.waitFor(() => {
      const empty = registry.get(topicTagsAtom)
      expect(empty._tag === "Success" ? empty.value : null).toEqual([])
    })
    expect(rpc.topicTagCalls).toBe(0)

    registry.set(filterDraftTopicsAtom, ["Computer Science"])
    await vi.waitFor(() => {
      const loaded = registry.get(topicTagsAtom)
      expect(loaded._tag === "Success" ? loaded.value : null).toEqual([
        "Artificial Intelligence",
        "Large Language Models",
      ])
    })
    expect(rpc.topicTagCalls).toBe(1)

    registry.set(filterDraftTopicsAtom, [])
    await vi.waitFor(() => {
      const cleared = registry.get(topicTagsAtom)
      expect(cleared._tag === "Success" ? cleared.value : null).toEqual([])
    })
    expect(rpc.topicTagCalls).toBe(1)
  } finally {
    unmount()
  }
})

test("recording a guest view reports count and limit status", async () => {
  rpc.guestViews = 0
  const registry = AtomRegistry.make()

  registry.set(recordGuestViewAtom, { paperId: "paper-1" })
  await vi.waitFor(() =>
    expect(registry.get(recordGuestViewAtom)._tag).toBe("Success")
  )
  const result = registry.get(recordGuestViewAtom)
  expect(result._tag === "Success" ? result.value : null).toEqual({
    count: 1,
    limitReached: false,
  })
})
