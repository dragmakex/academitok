import { ApiClient } from "@/api/api-client"
import {
  type SignInRequestInput,
  SignInRequired,
  type VerifySignInCodeInput,
} from "@/api/auth-schema"
import {
  type FeedItem,
  FeedPage as FeedPageSchema,
  type FeedQuery,
  type FeedRequest,
  FeedSnapshot,
  frontPageQuery,
  type OnboardProfileInput,
  type ReactToPaperInput,
  type RecordGuestViewInput,
  type SaveProfileInput,
  type Topic,
  type TrackPaperViewInput,
} from "@/api/paper-schema"
import type { RateLimited } from "@/api/rate-limit-schema"
import { serializable } from "@/lib/atom-utils"
import {
  trackFeedPageEvent,
  trackPaperReactionEvent,
  trackPaperViewEvent,
} from "@/lib/feed-analytics"
import {
  appendPaperPage,
  type RemovedItem,
  removeItemAt,
  restoreItem,
} from "@/lib/feed-items"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { AsyncResult, Atom } from "effect/reactivity"
import { RpcClientError } from "effect/rpc"
import * as Schema from "effect/Schema"
import { bufferImpression } from "./impression-buffer"

const FeedSnapshotAsyncResultSchema = AsyncResult.Schema({
  success: FeedSnapshot,
  error: RpcClientError.RpcClientError,
})

const FeedPageAsyncResultSchema = AsyncResult.Schema({
  success: FeedPageSchema,
  error: RpcClientError.RpcClientError,
})

/** One feed session per page load; the server persists its seen papers. */
const feedSessionId = globalThis.crypto.randomUUID()

/** Reaction the server refused, so the deck can say the write never reached the desk. */
export const reactionFailureAtom = Atom.make<
  ReactToPaperInput["kind"] | null
>(null)

/**
 * Whether the sign-in sheet is open. A like, a save or hitting the 5-paper
 * guest reading limit opens it, and so does the desk's own Sign in.
 */
export const signInOpenAtom = Atom.make(false)

/** Why the sign-in sheet was opened: an account-only action or the guest limit. */
export const signInReasonAtom = Atom.make<"action" | "limit">("action")

const isSignInRequired = Schema.is(SignInRequired)

/**
 * Records a refused reaction while leaving the write's failure in the atom
 * result. A like or save refused for want of an account opens the sign-in
 * sheet instead of reporting a failure: nothing went wrong, a step is missing.
 * @param effect - Reaction write.
 * @param kind - Reaction kind the write carries.
 * @param get - Atom write context.
 * @returns The write, with the refusal recorded.
 */
const recordReactionFailure = <A, E>(
  effect: Effect.Effect<A, E>,
  kind: ReactToPaperInput["kind"],
  get: Atom.FnContext,
): Effect.Effect<A, E> =>
  effect.pipe(
    Effect.tapError((error) =>
      Effect.sync(() =>
        isSignInRequired(error)
          ? get.set(signInOpenAtom, true)
          : get.set(reactionFailureAtom, kind)
      )
    ),
  )

class Api extends Context.Service<Api>()("@app/index/Api", {
  make: Effect.gen(function*() {
    const { rpc } = yield* ApiClient
    const withSession = (request: FeedRequest): FeedRequest => ({
      ...request,
      sessionId: feedSessionId,
    })

    return {
      snapshot: (request: FeedRequest) =>
        rpc.papers_snapshot({ request: withSession(request) }),
      saveProfile: (input: SaveProfileInput, request: FeedRequest) =>
        rpc.papers_saveProfile({ input, request: withSession(request) }),
      onboard: (input: OnboardProfileInput) => rpc.profile_onboard({ input }),
      react: (input: ReactToPaperInput) => rpc.papers_react({ input }),
      trackViews: (inputs: ReadonlyArray<TrackPaperViewInput>) =>
        rpc.papers_trackViews({ inputs }),
      savedList: () => rpc.papers_savedList(),
      topicTags: (topics: ReadonlyArray<Topic>) =>
        rpc.papers_topicTags({ topics }),
      recordGuestView: (input: RecordGuestViewInput) =>
        rpc.papers_recordGuestView({ input }),
      requestSignIn: (input: SignInRequestInput) =>
        rpc.auth_requestSignIn({ input }),
      verifySignInCode: (input: VerifySignInCodeInput) =>
        rpc.auth_verifySignInCode({ input }),
      session: () => rpc.auth_session(),
    } as const
  }),
}) {
  static readonly layer = Layer.effect(this, this.make).pipe(
    Layer.provide(ApiClient.layer),
  )
}

export const runtime = Atom.runtime(Api.layer)

type ReplaceValue<A> = {
  readonly _tag: "Replace"
  readonly value: A
}

/**
 * Adds controlled replacement writes to a remote atom.
 * @param remoteAtom - Serializable remote atom.
 * @returns Writable atom facade.
 */
function makeWritableAsyncAtom<A>(
  remoteAtom: Atom.Atom<
    AsyncResult.AsyncResult<A, RateLimited | RpcClientError.RpcClientError>
  >,
) {
  return Atom.writable(
    (get) => get(remoteAtom),
    (ctx, update: ReplaceValue<A>) => {
      ctx.setSelf(AsyncResult.success(update.value))
    },
    (refresh) => {
      refresh(remoteAtom)
    },
  )
}

// The page a route rendered is the page the reader sees. Fetching again on
// mount would lay the front page over whichever edition was hydrated: the
// trending deck would open on trending and turn into the front page.
const dashboardSnapshotRemoteAtom = runtime
  .atom(Effect.gen(function*() {
    const api = yield* Api
    return yield* api.snapshot({ query: frontPageQuery, cursor: null })
  }))
  .pipe(
    serializable({
      key: "@app/index/paper-feed",
      schema: Schema.toCodecJson(FeedSnapshotAsyncResultSchema),
      skipInitialRun: true,
    }),
  )

export const dashboardSnapshotAtom = Object.assign(
  makeWritableAsyncAtom(dashboardSnapshotRemoteAtom),
  { remote: dashboardSnapshotRemoteAtom },
)

const savedPageRemoteAtom = runtime
  .atom(Effect.gen(function*() {
    const api = yield* Api
    return yield* api.savedList()
  }))
  .pipe(
    serializable({
      key: "@app/saved/clippings",
      schema: Schema.toCodecJson(FeedPageAsyncResultSchema),
      skipInitialRun: true,
    }),
  )

export const savedPageAtom = Object.assign(
  makeWritableAsyncAtom(savedPageRemoteAtom),
  { remote: savedPageRemoteAtom },
)

/**
 * Flips one paper's saved state from the morgue file and reprints the list:
 * Remove, and the Undo that follows it, are the same toggle.
 */
export const toggleSavedPaperAtom = runtime.fn<string>()(
  Effect.fnUntraced(function*(paperId, get) {
    const api = yield* Api
    const input = { kind: "bookmark", paperId } as const
    const result = yield* recordReactionFailure(
      api.react(input),
      input.kind,
      get,
    )
    trackPaperReactionEvent(input, result.active)
    const page = yield* api.savedList()
    get.set(savedPageAtom, { _tag: "Replace", value: page })
    return page
  }),
)

const sessionRemoteAtom = runtime.atom(
  Effect.gen(function*() {
    const api = yield* Api
    return yield* api.session()
  }),
)

export const sessionAtom = Object.assign(
  makeWritableAsyncAtom(sessionRemoteAtom),
  { remote: sessionRemoteAtom },
)

/** Broad topics currently selected in the open Filters draft. */
export const filterDraftTopicsAtom = Atom.make<ReadonlyArray<Topic>>([])

/** Specific tags subdividing the broad topics currently chosen in Filters. */
export const topicTagsAtom = runtime.atom((get) =>
  Effect.gen(function*() {
    const topics = get(filterDraftTopicsAtom)
    if (topics.length === 0) {
      return [] as ReadonlyArray<string>
    }
    const api = yield* Api
    return yield* api.topicTags(topics)
  })
)

/** Progress of a sign-in request this device is holding open. */
export const signInStatusAtom = Atom.make<
  "idle" | "sending" | "sent" | "failed"
>("idle")

/** Progress of verifying a 6-digit sign-in code on this device. */
export const signInCodeStatusAtom = Atom.make<
  "idle" | "verifying" | "invalid" | "failed"
>("idle")

/** Mails a sign-in code and link to the address the reader typed. */
export const requestSignInAtom = runtime.fn<{ email: string }>()(
  Effect.fnUntraced(function*(input, get) {
    get.set(signInCodeStatusAtom, "idle")
    get.set(signInStatusAtom, "sending")
    const api = yield* Api
    const result = yield* api
      .requestSignIn({
        email: input.email,
        origin: globalThis.location.origin,
      })
      .pipe(
        Effect.tapError((cause) =>
          Effect.logWarning(`sign-in request failed`, cause)
        ),
        Effect.result,
      )
    get.set(
      signInStatusAtom,
      result._tag === "Success" && result.success.sent ? "sent" : "failed",
    )
  }),
)

/**
 * Verifies a 6-digit sign-in code on this device, updates the session, closes
 * the sign-in sheet and reloads the feed so any anonymous limit unlocks at once.
 */
export const verifySignInCodeAtom = runtime.fn<VerifySignInCodeInput>()(
  Effect.fnUntraced(function*(input, get) {
    get.set(signInCodeStatusAtom, "verifying")
    const api = yield* Api
    const result = yield* api
      .verifySignInCode(input)
      .pipe(
        Effect.tapError((cause) =>
          Effect.logWarning(`sign-in code verification failed`, cause)
        ),
        Effect.result,
      )
    if (result._tag !== "Success") {
      get.set(signInCodeStatusAtom, "failed")
      return { email: null }
    }
    if (result.success.email === null) {
      get.set(signInCodeStatusAtom, "invalid")
      return result.success
    }

    get.set(sessionAtom, { _tag: "Replace", value: result.success })
    get.set(signInCodeStatusAtom, "idle")
    get.set(signInStatusAtom, "idle")
    get.set(signInReasonAtom, "action")
    get.set(signInOpenAtom, false)

    const current = get(dashboardSnapshotAtom)
    const query = current._tag === "Success"
      ? current.value.query
      : frontPageQuery
    const snapshotResult = yield* api
      .snapshot({ query, cursor: null })
      .pipe(Effect.result)
    if (snapshotResult._tag === "Success") {
      replaceDashboardSnapshot(get, snapshotResult.success)
      trackFeedPageEvent(snapshotResult.success, null)
    }
    return result.success
  }),
)

/** Signs this browser out: a document request mints a fresh anonymous reader. */
export const signOutAtom = runtime.fn<void>()(
  Effect.fnUntraced(function*(_input, _get) {
    yield* Effect.sync(() => globalThis.location.assign("/auth/sign-out"))
  }),
)

const replaceDashboardSnapshot = (
  get: Atom.FnContext,
  snapshot: typeof FeedSnapshot.Type,
) => {
  get.set(dashboardSnapshotAtom, { _tag: "Replace", value: snapshot })
}

export const loadPaperFeedAtom = runtime.fn<FeedQuery>()(
  Effect.fnUntraced(function*(query, get) {
    const api = yield* Api
    const snapshot = yield* api.snapshot({ query, cursor: null })
    replaceDashboardSnapshot(get, snapshot)
    trackFeedPageEvent(snapshot, null)
    return snapshot
  }),
)

export const loadNextPaperPageAtom = runtime.fn<FeedRequest>()(
  Effect.fnUntraced(function*(request, get) {
    const api = yield* Api
    const page = yield* api.snapshot(request)
    trackFeedPageEvent(page, request.cursor)
    const current = get(dashboardSnapshotAtom)
    if (current._tag !== "Success") {
      replaceDashboardSnapshot(get, page)
      return page
    }

    const snapshot = appendPaperPage(current.value, page)
    replaceDashboardSnapshot(get, snapshot)
    return snapshot
  }),
)

export const saveReaderProfileAtom = runtime.fn<{
  readonly input: SaveProfileInput
  readonly query: FeedQuery
}>()(
  Effect.fnUntraced(function*({ input, query }, get) {
    const api = yield* Api
    const snapshot = yield* api.saveProfile(input, { query, cursor: null })
    replaceDashboardSnapshot(get, snapshot)
    trackFeedPageEvent(snapshot, null)
    return snapshot
  }),
)

export const onboardReaderAtom = runtime.fn<OnboardProfileInput>()(
  Effect.fnUntraced(function*(input, get) {
    const api = yield* Api
    const result = yield* api.onboard(input)
    // Print the edition the reader onboarded on, not always the front page.
    const current = get(dashboardSnapshotAtom)
    const query = current._tag === "Success"
      ? current.value.query
      : frontPageQuery
    const snapshot = yield* api.snapshot({ query, cursor: null })
    replaceDashboardSnapshot(get, snapshot)
    trackFeedPageEvent(snapshot, null)
    return result
  }),
)

export const reactToPaperAtom = runtime.fn<ReactToPaperInput>()(
  Effect.fnUntraced(function*(input, get) {
    const api = yield* Api
    const result = yield* recordReactionFailure(
      api.react(input),
      input.kind,
      get,
    )
    trackPaperReactionEvent(input, result.active)
    const current = get(dashboardSnapshotAtom)
    if (current._tag !== "Success") {
      return result
    }

    const items = current.value.items.map((item) =>
      item.paper.id !== result.paperId
        ? item
        : result.kind === "like"
        ? { ...item, liked: result.active }
        : result.kind === "bookmark"
        ? { ...item, bookmarked: result.active }
        : item
    )
    const hiddenIndex = result.kind === "hide" && result.active
      ? items.findIndex((item) => item.paper.id === result.paperId)
      : -1

    replaceDashboardSnapshot(get, {
      ...current.value,
      items: hiddenIndex < 0 ? items : removeItemAt(items, hiddenIndex).items,
    })
    return result
  }),
)

export const restoreHiddenPaperAtom = runtime.fn<RemovedItem<FeedItem>>()(
  Effect.fnUntraced(function*(removed, get) {
    const api = yield* Api
    const input = { kind: "hide", paperId: removed.item.paper.id } as const
    const result = yield* recordReactionFailure(
      api.react(input),
      input.kind,
      get,
    )
    trackPaperReactionEvent(input, result.active)
    const current = get(dashboardSnapshotAtom)
    if (current._tag !== "Success") {
      return result
    }

    replaceDashboardSnapshot(get, {
      ...current.value,
      items: restoreItem(current.value.items, removed),
    })
    return result
  }),
)

/** Records one paper scrolled by an anonymous reader against their 5-paper allowance. */
export const recordGuestViewAtom = runtime.fn<RecordGuestViewInput>()(
  Effect.fnUntraced(function*(input) {
    const api = yield* Api
    return yield* api.recordGuestView(input).pipe(
      Effect.catch(() => Effect.succeed({ count: 0, limitReached: false })),
    )
  }),
)

const impressionQueueAtom = Atom.make<ReadonlyArray<TrackPaperViewInput>>([])

type TrackPaperViewCommand = {
  readonly event?: TrackPaperViewInput
  readonly topics?: ReadonlyArray<Topic>
  readonly readMinutes?: number | null
  readonly flush?: boolean
}

export const trackPaperViewAtom = runtime.fn<TrackPaperViewCommand>()(
  Effect.fnUntraced(function*(command, get) {
    if (command.event !== undefined) {
      trackPaperViewEvent(
        command.event,
        command.topics ?? [],
        command.readMinutes,
      )
    }
    const { batch, queued } = bufferImpression(
      get(impressionQueueAtom),
      command.event,
      command.flush === true,
    )
    get.set(impressionQueueAtom, queued)
    if (batch.length === 0) {
      return
    }

    const api = yield* Api
    yield* api.trackViews(batch)
  }),
)
