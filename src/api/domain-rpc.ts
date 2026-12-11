/**
 * Pattern: RpcGroup API Definition
 * Purpose: Type-safe RPC contract using effect/rpc
 * See: docs/architecture/effect-simple-made-easy-mapping.md
 */

import { Rpc, RpcGroup, RpcMiddleware } from "effect/rpc"
import * as Schema from "effect/Schema"
import {
  SessionInfo,
  SignInRequestInput,
  SignInRequestResult,
  SignInRequired,
  VerifySignInCodeInput,
} from "./auth-schema"
import {
  FeedPage,
  FeedRequest,
  FeedSnapshot,
  FeedTag,
  FeedTopics,
  GuestViewStatus,
  OnboardingResult,
  OnboardProfileInput,
  ReactionResult,
  ReactToPaperInput,
  RecordGuestViewInput,
  SaveProfileInput,
  TrackPaperViewsInput,
} from "./paper-schema"
import { RateLimited } from "./rate-limit-schema"
export class PapersRpc extends RpcGroup
  .make(
    Rpc.make("snapshot", {
      success: FeedSnapshot,
      payload: { request: FeedRequest },
    }),
    Rpc.make("saveProfile", {
      success: FeedSnapshot,
      payload: { input: SaveProfileInput, request: FeedRequest },
    }),
    Rpc.make("react", {
      success: ReactionResult,
      error: SignInRequired,
      payload: { input: ReactToPaperInput },
    }),
    Rpc.make("trackViews", {
      success: Schema.Void,
      payload: { inputs: TrackPaperViewsInput },
    }),
    Rpc.make("savedList", {
      success: FeedPage,
    }),
    Rpc.make("topicTags", {
      success: Schema.Array(FeedTag),
      payload: { topics: FeedTopics },
    }),
    Rpc.make("recordGuestView", {
      success: GuestViewStatus,
      payload: { input: RecordGuestViewInput },
    }),
  )
  .prefix("papers_")
{}

export class ProfileRpc extends RpcGroup
  .make(
    Rpc.make("onboard", {
      success: OnboardingResult,
      payload: { input: OnboardProfileInput },
    }),
  )
  .prefix("profile_")
{}

export class AuthRpc extends RpcGroup
  .make(
    Rpc.make("requestSignIn", {
      success: SignInRequestResult,
      payload: { input: SignInRequestInput },
    }),
    Rpc.make("session", {
      success: SessionInfo,
    }),
    Rpc.make("verifySignIn", {
      success: SessionInfo,
      payload: { token: Schema.String },
    }),
    Rpc.make("verifySignInCode", {
      success: SessionInfo,
      payload: { input: VerifySignInCodeInput },
    }),
  )
  .prefix("auth_")
{}

/**
 * The refusal any procedure may meet (SPEC §9). It is declared here so both
 * sides agree on it: the server supplies the check, and a client that adds it
 * to the group decodes `RateLimited` as a typed failure, not a broken answer.
 */
export class RpcRateLimit extends RpcMiddleware.Service<RpcRateLimit>()(
  "RpcRateLimit",
  { error: RateLimited },
) {}

export class DomainRpc extends PapersRpc.merge(ProfileRpc).merge(AuthRpc) {}
