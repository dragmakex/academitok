import type {
  SignInRequestInput,
  VerifySignInCodeInput,
} from "@/api/auth-schema"
import type {
  FeedRequest,
  OnboardProfileInput,
  ReactToPaperInput,
  RecordGuestViewInput,
  SaveProfileInput,
  Topic,
  TrackPaperViewsInput,
} from "@/api/paper-schema"
import {
  readSession,
  requestSignInLink,
  verifySignInCode,
  verifySignInLink,
} from "@/features/auth/application"
import {
  getRequestedFeedSnapshot,
  getSavedPapers,
  getTopicTags,
  onboardReader,
  reactToPaper,
  recordGuestView,
  saveReaderProfile,
  trackPaperViews,
} from "@/features/papers/application"
import * as Effect from "effect/Effect"

export const createPaperRpcHandlers = Effect.succeed({
  papers_snapshot: ({ request }: { request: FeedRequest }) =>
    getRequestedFeedSnapshot(request),
  papers_saveProfile: (
    { input, request }: { input: SaveProfileInput; request: FeedRequest },
  ) => saveReaderProfile(input, request),
  papers_react: ({ input }: { input: ReactToPaperInput }) =>
    reactToPaper(input),
  papers_trackViews: ({ inputs }: { inputs: TrackPaperViewsInput }) =>
    trackPaperViews(inputs),
  papers_savedList: () => getSavedPapers,
  papers_topicTags: ({ topics }: { topics: ReadonlyArray<Topic> }) =>
    getTopicTags(topics),
  papers_recordGuestView: ({ input }: { input: RecordGuestViewInput }) =>
    recordGuestView(input),
  profile_onboard: ({ input }: { input: OnboardProfileInput }) =>
    onboardReader(input),
  auth_requestSignIn: ({ input }: { input: SignInRequestInput }) =>
    requestSignInLink(input),
  auth_session: () => readSession,
  auth_verifySignIn: ({ token }: { token: string }) => verifySignInLink(token),
  auth_verifySignInCode: ({ input }: { input: VerifySignInCodeInput }) =>
    verifySignInCode(input),
})
