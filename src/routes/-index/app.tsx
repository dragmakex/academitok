import {
  anonymousPaperLimit,
  type FeedItem,
  type FeedQuery,
  frontPageQuery,
  isTopicName,
  maxFeedTags,
} from "@/api/paper-schema"
import { Button } from "@/design-system/components/Button"
import { type DeckFilter, DeckNav } from "@/design-system/components/DeckNav"
import { EdgeDrawer } from "@/design-system/components/EdgeDrawer"
import { EmptyState } from "@/design-system/components/EmptyState"
import { ErrorState } from "@/design-system/components/ErrorState"
import { FeedDeck } from "@/design-system/components/FeedDeck"
import { FeedStateSlide } from "@/design-system/components/FeedStateSlide"
import { IconButton } from "@/design-system/components/IconButton"
import { IntroSheet } from "@/design-system/components/IntroSheet"
import { KofiButton } from "@/design-system/components/KofiButton"
import { LinkButton } from "@/design-system/components/LinkButton"
import type { MastheadMenu } from "@/design-system/components/Masthead"
import { Notice, type NoticeAction } from "@/design-system/components/Notice"
import { OnboardingSheet } from "@/design-system/components/OnboardingSheet"
import { Page } from "@/design-system/components/Page"
import { PaperPick } from "@/design-system/components/PaperPick"
import { PaperSlide } from "@/design-system/components/PaperSlide"
import { ShortcutSheet } from "@/design-system/components/ShortcutSheet"
import { SwipeCoach } from "@/design-system/components/SwipeCoach"
import { Text } from "@/design-system/components/Text"
import { media } from "@/design-system/foundation/motion"
import { useMedia } from "@/design-system/foundation/MotionProvider"
import { Inline } from "@/design-system/primitives/Inline"
import { Stack } from "@/design-system/primitives/Stack"
import { clippingTags, formatByline } from "@/features/papers/labels"
import { reactionFailureNotice, trackFeedPageEvent } from "@/lib/feed-analytics"
import { claimOnce, swipeHintKey } from "@/lib/first-visit"
import { appShare, paperShare, sharePayload } from "@/lib/share"
import type { SharePayload } from "@/lib/share"
import { deckAction, shortcutRows } from "@/lib/shortcuts"
import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { BookMarked } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import {
  dashboardSnapshotAtom,
  filterDraftTopicsAtom,
  loadNextPaperPageAtom,
  loadPaperFeedAtom,
  onboardReaderAtom,
  reactionFailureAtom,
  reactToPaperAtom,
  recordGuestViewAtom,
  restoreHiddenPaperAtom,
  sessionAtom,
  signInOpenAtom,
  signInReasonAtom,
  signOutAtom,
  topicTagsAtom,
  trackPaperViewAtom,
} from "./atoms"
import { FilterSheet, orderChoices } from "./filter-sheet"
import { flushImpressionsOnHide } from "./impression-buffer"
import { SignInSheet } from "./sign-in-sheet"

const introPoints = [
  {
    title: "One paper per screen",
    description: "Swipe through open-access research, set like a newspaper.",
  },
  {
    title: "Like, save or hide",
    description: "Double tap to like. Swipe left to read the paper in full.",
  },
  {
    title: "It learns as you read",
    description: "What you react to and linger on tunes your edition.",
  },
] as const

type VisiblePaperSlideProps = {
  readonly active: boolean
  /** Whether this clipping is the page being read. */
  readonly current: boolean
  /** Whether the reader just hid this clipping. */
  readonly leaving: boolean
  readonly index: number
  readonly item: FeedItem
  readonly total: number
  /** Toggles the like; reports whether it was sent (an account is needed). */
  readonly onLike: () => boolean
  readonly onBookmark: () => void
  readonly onHide: () => void
  readonly onShare: () => void
  readonly onTag: (tag: string) => void
  readonly onNavigate: (index: number) => void
  /** The reader went to the paper's source, by link or by swipe. */
  readonly onOpened: () => void
  readonly onVisible: (index: number) => void
  /** Registers the slide's node at its index; returns how to take it back. */
  readonly registerNode: (index: number, node: HTMLElement) => () => void
}

/**
 * Tracks visibility and binds one clipping.
 * @param root0 - Slide props.
 * @param root0.active - Whether full content is mounted.
 * @param root0.current - Whether this clipping is the page being read.
 * @param root0.leaving - Whether its text is sliding away after a hide.
 * @param root0.index - Feed index.
 * @param root0.item - Feed item.
 * @param root0.total - Mounted feed length.
 * @param root0.onLike - Like toggle callback, gated on an account.
 * @param root0.onBookmark - Save toggle callback, gated on an account.
 * @param root0.onShare - Share-sheet callback.
 * @param root0.onHide - Hide reaction callback.
 * @param root0.onTag - Narrows the deck to a pressed tag.
 * @param root0.onNavigate - Navigation callback.
 * @param root0.onVisible - Visibility callback.
 * @param root0.onOpened - Called when the reader opens the source.
 * @param root0.registerNode - Slide registration callback.
 * @returns Tracked paper slide.
 */
function VisiblePaperSlide({
  active,
  current,
  index,
  item,
  leaving,
  onBookmark,
  onHide,
  onLike,
  onShare,
  onTag,
  onNavigate,
  onOpened,
  onVisible,
  registerNode,
  total,
}: VisiblePaperSlideProps) {
  const nodeRef = useRef<HTMLElement | null>(null)
  const trackView = useAtomSet(trackPaperViewAtom)
  const reactToPaper = useAtomSet(reactToPaperAtom)
  const armed = useRef(false)
  const dwellSent = useRef(false)
  const openedAt = useRef<number | null>(null)
  const visibleAt = useRef<number | null>(null)
  const armTimer = useRef<number | null>(null)

  useEffect(() => {
    const node = nodeRef.current
    if (node === null) {
      return
    }

    const clearArmTimer = () => {
      if (armTimer.current !== null) {
        window.clearTimeout(armTimer.current)
        armTimer.current = null
      }
    }
    const takeDwell = () => {
      if (!armed.current || dwellSent.current || visibleAt.current === null) {
        return undefined
      }
      dwellSent.current = true
      return {
        paperId: item.paper.id,
        kind: "dwell" as const,
        dwellMs: Math.max(0, performance.now() - visibleAt.current),
        position: index,
        exploration: item.exploration,
      }
    }
    const sendDwell = () => {
      const event = takeDwell()
      if (event !== undefined) {
        trackView({
          event,
          topics: item.paper.topics,
          readMinutes: item.paper.readMinutes,
        })
      }
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        sendDwell()
      }
    }
    /**
     * Reports a read at the source once the reader returns from it: an open
     * that is actually read outweighs a like (engagement ladder), while a
     * bounce back in seconds does not count. It is its own event, never a
     * dwell, so time on a slide is not mistaken for it.
     */
    const onReturn = () => {
      if (document.visibilityState !== "visible" || openedAt.current === null) {
        return
      }
      const awayMs = Math.max(0, performance.now() - openedAt.current)
      openedAt.current = null
      if (awayMs < 60_000) {
        return
      }
      trackView({
        event: {
          paperId: item.paper.id,
          kind: "read-through",
          dwellMs: awayMs,
          position: index,
          exploration: item.exploration,
        },
        topics: item.paper.topics,
        readMinutes: item.paper.readMinutes,
      })
    }
    document.addEventListener("visibilitychange", onVisibilityChange, true)
    document.addEventListener("visibilitychange", onReturn, true)

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting !== true) {
          clearArmTimer()
          sendDwell()
          visibleAt.current = null
          return
        }

        onVisible(index)
        if (armed.current || armTimer.current !== null) {
          return
        }
        visibleAt.current = performance.now()
        armTimer.current = window.setTimeout(() => {
          armed.current = true
          armTimer.current = null
          trackView({
            event: {
              paperId: item.paper.id,
              kind: "view",
              dwellMs: 0,
              position: index,
              exploration: item.exploration,
            },
            topics: item.paper.topics,
            readMinutes: item.paper.readMinutes,
          })
        }, 400)
      },
      { threshold: 0.6 },
    )

    observer.observe(node)
    return () => {
      clearArmTimer()
      sendDwell()
      document.removeEventListener("visibilitychange", onVisibilityChange, true)
      document.removeEventListener("visibilitychange", onReturn, true)
      observer.disconnect()
    }
  }, [
    index,
    item.exploration,
    item.paper.id,
    item.paper.readMinutes,
    onVisible,
    trackView,
  ])

  const openSite = () => {
    openedAt.current = performance.now()
    reactToPaper({ kind: "open-site", paperId: item.paper.id })
    onOpened()
  }

  return (
    <PaperSlide
      ref={(node) => {
        nodeRef.current = node
        return node === null ? undefined : registerNode(index, node)
      }}
      id={item.paper.id}
      title={item.paper.title}
      byline={formatByline(item.paper)}
      venue={item.paper.venue}
      abstract={item.paper.abstract}
      citations={item.paper.citations}
      readMinutes={item.paper.readMinutes}
      topics={item.paper.topics}
      tags={clippingTags(item.paper)}
      liked={item.liked}
      bookmarked={item.bookmarked}
      externalUrl={item.paper.externalUrl}
      position={index + 1}
      total={total}
      skeleton={!active}
      current={current}
      leaving={leaving}
      // Its text gone, the deck moves on to the next clipping.
      onLeft={() => onNavigate(index + 1)}
      actions={{
        onLike,
        // A double tap only ever likes: tapping twice on a liked paper must
        // not take the like back.
        onDoubleTap: () => item.liked || onLike(),
        onBookmark,
        onShare,
        onHide,
        onTag,
        onOpenSite: openSite,
        onPrevious: () => onNavigate(index - 1),
        onNext: () => onNavigate(index + 1),
      }}
    />
  )
}

type OnboardingPicksProps = {
  readonly candidates: ReadonlyArray<FeedItem>
  readonly onSubmit: (
    input:
      | {
        readonly keptPaperIds: ReadonlyArray<string>
        readonly rejectedPaperIds: ReadonlyArray<string>
        readonly skipped: false
      }
      | {
        readonly keptPaperIds: readonly []
        readonly rejectedPaperIds: readonly []
        readonly skipped: true
      },
  ) => void
  /** Edition name for the nameplate when this is not the front page. */
  readonly edition?: string | undefined
  /** Desk opener for the nameplate. */
  readonly menu?: MastheadMenu | undefined
}

/**
 * Opens on a one-card introduction, then collects cold-start paper picks in
 * one vertically scrollable broadsheet list.
 * @param root0 - Onboarding props.
 * @param root0.candidates - Candidate papers.
 * @param root0.edition - Edition name printed under the nameplate.
 * @param root0.menu - Desk opener state and toggle.
 * @param root0.onSubmit - Completed selection callback.
 * @returns Onboarding selection surface.
 */
export function OnboardingPicks(
  { candidates, edition, menu, onSubmit }: OnboardingPicksProps,
) {
  const [decisions, setDecisions] = useState<
    Readonly<Record<string, "keep" | "discard">>
  >({})
  const [submitting, setSubmitting] = useState(false)
  const [introOpen, setIntroOpen] = useState(true)

  const pool = candidates.slice(0, 15)
  const keptPaperIds = pool
    .filter((item) => decisions[item.paper.id] === "keep")
    .map((item) => item.paper.id)
  // The onboarding contract takes all 15 decisions. Keep what you like;
  // every paper left undecided is submitted as a rejection so the ranker
  // receives a complete 15-paper seed.
  const rejectedPaperIds = pool
    .filter((item) => decisions[item.paper.id] !== "keep")
    .map((item) => item.paper.id)
  const keptCount = keptPaperIds.length
  const ready = keptCount >= 5

  const print = () => {
    setSubmitting(true)
    onSubmit({ keptPaperIds, rejectedPaperIds, skipped: false })
  }

  const skipAll = () => {
    setSubmitting(true)
    onSubmit({ keptPaperIds: [], rejectedPaperIds: [], skipped: true })
  }

  return (
    <>
      <IntroSheet
        open={introOpen}
        kicker="How it works"
        title="Welcome to AcademiTok"
        items={introPoints}
        actionLabel="Continue"
        onAction={() => setIntroOpen(false)}
      />
      <FeedDeck snap={false} edition={edition} menu={menu}>
        <OnboardingSheet
          header={
            <Stack gap="2xs">
              <Inline gap="s" align="between" wrap>
                <Text tone="label" as="span">
                  Set your front page
                </Text>
                <Text tone="label" as="span">
                  {ready
                    ? `${keptCount} kept · Ready`
                    : `${keptCount} of 5 kept`}
                </Text>
              </Inline>
              <Text tone="muted">
                Keep at least five papers to tune your first edition. Scroll the
                list and stamp Keep or Skip.
              </Text>
            </Stack>
          }
          footer={
            <Inline gap="s" align="between" wrap>
              <Button
                variant="secondary"
                disabled={submitting}
                onClick={skipAll}
              >
                Skip this
              </Button>
              <Button
                disabled={!ready}
                loading={submitting}
                onClick={print}
              >
                Print edition
              </Button>
            </Inline>
          }
        >
          <Stack gap="s">
            {pool.map((item) => (
              <PaperPick
                key={item.paper.id}
                topic={item.paper.topics[0] ?? "Research"}
                title={item.paper.title}
                decision={decisions[item.paper.id]}
                onKeep={() =>
                  setDecisions((current) => ({
                    ...current,
                    [item.paper.id]: "keep",
                  }))}
                onSkip={() =>
                  setDecisions((current) => ({
                    ...current,
                    [item.paper.id]: "discard",
                  }))}
              />
            ))}
          </Stack>
        </OnboardingSheet>
      </FeedDeck>
    </>
  )
}

/**
 * Final snap slide shown to an anonymous reader once their five-paper
 * allowance ends. Scrolling onto it opens the sign-in sheet automatically.
 * @param props - Gate slide props.
 * @param props.index - Slide slot registered with the deck pager.
 * @param props.onReached - Called when the gate enters the viewport or its button is pressed.
 * @param props.registerNode - Deck slide registration callback.
 * @returns Full-screen sign-in gate slide.
 */
function GuestGateSlide({
  index,
  onReached,
  registerNode,
}: {
  readonly index: number
  readonly onReached: () => void
  readonly registerNode: (index: number, node: HTMLElement) => () => void
}) {
  const nodeRef = useRef<HTMLElement | null>(null)
  const onReachedRef = useRef(onReached)
  onReachedRef.current = onReached

  useEffect(() => {
    const node = nodeRef.current
    if (node === null) {
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting === true) {
          onReachedRef.current()
        }
      },
      { threshold: 0.6 },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return (
    <FeedStateSlide
      ref={(node) => {
        nodeRef.current = node
        return node === null ? undefined : registerNode(index, node)
      }}
    >
      <EmptyState
        title="Create an account to keep reading"
        description={`You have read ${anonymousPaperLimit} papers without an account. Sign in with your email to read without limits.`}
        action={
          <Button onClick={onReached}>
            Sign in
          </Button>
        }
      />
    </FeedStateSlide>
  )
}

/**
 * Renders the AcademiTok feed and menu drawer.
 * @returns Full-screen feed application.
 */
export function App() {
  const snapshotAsync = useAtomValue(dashboardSnapshotAtom)
  const loadPaperFeed = useAtomSet(loadPaperFeedAtom)
  const loadNextPage = useAtomSet(loadNextPaperPageAtom)
  const onboardReader = useAtomSet(onboardReaderAtom)
  const trackView = useAtomSet(trackPaperViewAtom)
  const snapshot = snapshotAsync._tag === "Success"
    ? snapshotAsync.value
    : undefined
  const reactionFailure = useAtomValue(reactionFailureAtom)
  const setReactionFailure = useAtomSet(reactionFailureAtom)
  const sessionAsync = useAtomValue(sessionAtom)
  const signInOpen = useAtomValue(signInOpenAtom)
  const signInOpenRef = useRef(signInOpen)
  signInOpenRef.current = signInOpen
  const openSignIn = useAtomSet(signInOpenAtom)
  const setSignInReason = useAtomSet(signInReasonAtom)
  const signOut = useAtomSet(signOutAtom)
  const recordGuestView = useAtomSet(recordGuestViewAtom)
  const openSignInSheet = useCallback(
    (reason: "action" | "limit" = "action") => {
      setSignInReason(reason)
      openSignIn(true)
    },
    [openSignIn, setSignInReason],
  )
  const topicTagsAsync = useAtomValue(topicTagsAtom)
  const setFilterDraftTopics = useAtomSet(filterDraftTopicsAtom)
  const suggestedTags = topicTagsAsync._tag === "Success"
    ? topicTagsAsync.value
    : []
  const loadingTags = topicTagsAsync._tag === "Initial"
    || topicTagsAsync.waiting
  const email = sessionAsync._tag === "Success"
    ? sessionAsync.value.email
    : null
  // Only a session known to be anonymous is stopped here; while it is still
  // loading the server decides, and its refusal opens the same sheet.
  const anonymous = sessionAsync._tag === "Success"
    && sessionAsync.value.email === null

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const changeDrawerOpen = useCallback((open: boolean) => {
    // Window gestures keep one callback: consult the current modal owner at event time.
    if (open && signInOpenRef.current) {
      return
    }
    setDrawerOpen(open)
  }, [])
  const [notice, setNotice] = useState<
    {
      readonly label: string
      readonly action?: NoticeAction | undefined
    } | null
  >(null)
  const [activeIndex, setActiveIndex] = useState(0)
  // The clipping the reader just hid, while its text slides away.
  const [leaving, setLeaving] = useState<string | null>(null)
  // A fresh reader's first look at the deck on a touch screen: how a swipe
  // opens the paper. `arrivedFresh` remembers that this page load began with
  // the onboarding picks (a browser with no reader cookie, or one that never
  // set its front page), which a returning reader or an account never sees.
  const [swipeCoach, setSwipeCoach] = useState(false)
  const [arrivedFresh, setArrivedFresh] = useState(false)
  const endSwipeCoach = useCallback(() => setSwipeCoach(false), [])
  const touch = useMedia(media.coarse)
  const [origin, setOrigin] = useState("")
  const [query, setQuery] = useState<FeedQuery>(
    snapshot?.query ?? frontPageQuery,
  )
  const trending = query.sort === "trending"
  const menu: MastheadMenu = {
    open: drawerOpen,
    onToggle: () => changeDrawerOpen(!drawerOpen),
  }
  const deckRef = useRef<HTMLElement | null>(null)
  const slideNodes = useRef(new Map<number, HTMLElement>())
  const requestedCursors = useRef(new Set<string>())
  const recordedGuestPapers = useRef(new Set<string>())
  const initialFeedTracked = useRef(false)

  useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  useEffect(() => {
    if (snapshot !== undefined && !initialFeedTracked.current) {
      initialFeedTracked.current = true
      trackFeedPageEvent(snapshot, null)
    }
  }, [snapshot])

  useEffect(
    () =>
      flushImpressionsOnHide(document, () => {
        trackView({ flush: true })
      }),
    [trackView],
  )

  const registerNode = useCallback(
    (index: number, node: HTMLElement) => {
      slideNodes.current.set(index, node)
      return () => {
        // A hidden clipping leaves after its neighbour has taken its index.
        if (slideNodes.current.get(index) === node) {
          slideNodes.current.delete(index)
        }
      }
    },
    [],
  )

  const accountRequired = snapshot?.accountRequired === true
  // The picks own the screen until the reader has set the front page: deck
  // shortcuts would otherwise react to candidates nobody is reading yet.
  const onboarding = !accountRequired
    && snapshot?.profile === null
    && snapshot.items.length === 15
  const hasGuestGate = !onboarding
    && !accountRequired
    && email === null
    && snapshot !== undefined
    && !snapshot.pinned
    && snapshot.guestRemaining !== null
    && snapshot.items.length >= snapshot.guestRemaining
    && snapshot.items.length > 0

  const navigate = useCallback((index: number) => {
    const items = snapshot?.items ?? []
    if (items.length === 0) {
      return
    }
    const maxIndex = hasGuestGate ? items.length : items.length - 1
    const nextIndex = Math.max(0, Math.min(maxIndex, index))
    slideNodes.current.get(nextIndex)?.scrollIntoView({ block: "start" })
    if (hasGuestGate && nextIndex === items.length) {
      openSignInSheet("limit")
    }
  }, [hasGuestGate, openSignInSheet, snapshot?.items])

  const onVisible = useCallback((index: number) => {
    setActiveIndex(index)
    const paperId = snapshot?.items[index]?.paper.id
    if (
      email === null
      && !onboarding
      && snapshot?.pinned !== true
      && paperId !== undefined
      && !recordedGuestPapers.current.has(paperId)
    ) {
      recordedGuestPapers.current.add(paperId)
      recordGuestView({ paperId })
    }
    const cursor = snapshot?.nextCursor
    if (
      cursor !== null
      && cursor !== undefined
      && (snapshot?.items.length ?? 0) - index <= 4
      && !requestedCursors.current.has(cursor)
    ) {
      requestedCursors.current.add(cursor)
      loadNextPage({ query, cursor })
    }
  }, [
    email,
    loadNextPage,
    onboarding,
    query,
    recordGuestView,
    snapshot?.items,
    snapshot?.nextCursor,
    snapshot?.pinned,
  ])

  const reactToPaper = useAtomSet(reactToPaperAtom)
  const restorePaper = useAtomSet(restoreHiddenPaperAtom)

  useEffect(() => {
    if (notice === null) {
      return
    }
    const timer = window.setTimeout(() => setNotice(null), 5000)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (reactionFailure === null) {
      return
    }
    setNotice(null)
    // A hide the desk refused: the clipping is still there, so print it again.
    setLeaving(null)
    const timer = window.setTimeout(() => setReactionFailure(null), 5000)
    return () => window.clearTimeout(timer)
  }, [reactionFailure, setReactionFailure])

  /**
   * Hide acts at once and offers Undo. The clipping's text slides away
   * first; the slide then moves the deck on (`onLeft`).
   */
  const hideClipping = useCallback((index: number) => {
    const item = snapshot?.items[index]
    if (item === undefined) {
      return
    }
    setLeaving(item.paper.id)
    reactToPaper({ kind: "hide", paperId: item.paper.id })
    setNotice({
      label: "Hidden",
      action: {
        label: "Undo",
        onAction: () => {
          setNotice(null)
          setLeaving(null)
          restorePaper({ item, index })
          navigate(index)
        },
      },
    })
  }, [navigate, reactToPaper, restorePaper, snapshot?.items])

  /**
   * Likes and saves need an account. The button's colour is the whole
   * answer to a toggle: no notice follows it. Returns whether the reaction
   * was sent, so a double tap prints its heart only for a like that was.
   */
  const toggleReaction = useCallback(
    (kind: "like" | "bookmark", item: FeedItem) => {
      if (anonymous) {
        openSignInSheet("action")
        return false
      }
      reactToPaper({ kind, paperId: item.paper.id })
      return true
    },
    [anonymous, openSignInSheet, reactToPaper],
  )

  useEffect(() => {
    if (accountRequired) {
      openSignInSheet("limit")
    }
  }, [accountRequired, openSignInSheet])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return
      }

      if (event.key === "Escape") {
        if (notice !== null && !drawerOpen && !sheetOpen) {
          setNotice(null)
        }
        return
      }

      if (onboarding) {
        return
      }

      const formField = target instanceof HTMLInputElement
        || target instanceof HTMLTextAreaElement
        || target instanceof HTMLSelectElement
      const control = target instanceof HTMLButtonElement
        || target instanceof HTMLAnchorElement
      const action = deckAction(
        event.key,
        formField ? "form" : control ? "control" : "deck",
        sheetOpen
          ? "sheet"
          : drawerOpen || filtersOpen || signInOpen
          ? "desk"
          : "none",
      )
      if (action === undefined) {
        return
      }
      event.preventDefault()

      if (action === "help") {
        setSheetOpen((current) => !current)
        return
      }

      const item = snapshot?.items[activeIndex]
      switch (action) {
        case "next":
          navigate(activeIndex + 1)
          return
        case "previous":
          navigate(activeIndex - 1)
          return
        case "desk":
          setDrawerOpen(true)
          return
        default:
          if (item === undefined) {
            return
          }
          if (
            action === "open-site"
            && item.paper.externalUrl !== undefined
          ) {
            window.open(item.paper.externalUrl, "_blank", "noopener,noreferrer")
          }
          if (action === "hide") {
            hideClipping(activeIndex)
            return
          }
          if (action === "like" || action === "bookmark") {
            toggleReaction(action, item)
            return
          }
          reactToPaper({ kind: action, paperId: item.paper.id })
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [
    activeIndex,
    drawerOpen,
    filtersOpen,
    hideClipping,
    navigate,
    notice,
    onboarding,
    reactToPaper,
    sheetOpen,
    signInOpen,
    snapshot?.items,
    toggleReaction,
  ])

  const loading = snapshotAsync._tag === "Initial" || snapshotAsync.waiting
  const error = snapshotAsync._tag === "Failure" ? snapshotAsync.cause : null
  // What the deck holds: one of four state slides, or the papers.
  const deckState = error !== null
    ? "error"
    : loading && snapshot === undefined
    ? "loading"
    : accountRequired
    ? "gate"
    : snapshot === undefined || snapshot.items.length === 0
    ? "empty"
    : "papers"
  const deck = deckState === "papers" ? snapshot : undefined
  const deckShown = deck !== undefined && !onboarding

  useEffect(() => {
    if (onboarding) {
      setArrivedFresh(true)
    }
  }, [onboarding])

  // Once per browser as well: a reader who signs out here is handed a fresh
  // reader and onboards again, and is not taught the swipe twice.
  useEffect(() => {
    if (
      deckShown
      && arrivedFresh
      && anonymous
      && touch
      && claimOnce(() => window.localStorage, swipeHintKey)
    ) {
      setSwipeCoach(true)
    }
  }, [anonymous, arrivedFresh, deckShown, touch])

  const activeItem = snapshot?.items[activeIndex]
  const announcement = activeItem === undefined
    ? undefined
    : `${activeItem.paper.title}, ${activeItem.paper.venue} ${activeItem.paper.year}, ${
      activeIndex + 1
    } of ${snapshot?.items.length ?? 0}`

  const share = useCallback(async (payload: SharePayload) => {
    const outcome = await sharePayload(payload, navigator)
    if (outcome === "copied") {
      setNotice({ label: "Link copied" })
    }
    if (outcome === "failed") {
      setNotice({ label: "The link could not be shared" })
    }
  }, [])

  const changeQuery = (next: FeedQuery) => {
    setQuery(next)
    setActiveIndex(0)
    requestedCursors.current.clear()
    setDrawerOpen(false)
    setFiltersOpen(false)
    loadPaperFeed(next)
  }

  // Pressing a tag pill on a slide narrows by tag only, never by topic.
  const narrowTo = (tag: string) => {
    const trimmed = tag.trim()
    if (trimmed.length === 0 || isTopicName(trimmed)) {
      return
    }
    const known = query.tags.some((chosen) =>
      chosen.toLowerCase() === trimmed.toLowerCase()
    )
    if (!known && query.tags.length < maxFeedTags) {
      changeQuery({ ...query, tags: [...query.tags, trimmed] })
    }
  }

  const order = orderChoices.find((choice) =>
    choice.key === query.sort && choice.key !== frontPageQuery.sort
  )
  const filters: ReadonlyArray<DeckFilter> = [
    ...(order === undefined ? [] : [{
      key: `sort:${order.key}`,
      label: order.label,
      onRemove: () => changeQuery({ ...query, sort: frontPageQuery.sort }),
    }]),
    ...query.topics.map((topic) => ({
      key: `topic:${topic}`,
      label: topic,
      ink: "blue" as const,
      onRemove: () =>
        changeQuery({
          ...query,
          topics: query.topics.filter((chosen) => chosen !== topic),
        }),
    })),
    ...query.excludedTopics.map((topic) => ({
      key: `excluded:${topic}`,
      label: `No ${topic}`,
      ink: "red" as const,
      onRemove: () =>
        changeQuery({
          ...query,
          excludedTopics: query.excludedTopics.filter((hidden) =>
            hidden !== topic
          ),
        }),
    })),
    ...query.tags.map((tag) => ({
      key: `tag:${tag}`,
      label: tag,
      ink: "blue" as const,
      onRemove: () =>
        changeQuery({
          ...query,
          tags: query.tags.filter((chosen) => chosen !== tag),
        }),
    })),
    ...(query.fromYear === null && query.toYear === null ? [] : [{
      key: "years",
      label: query.toYear === null
        ? `Since ${query.fromYear}`
        : query.fromYear === null
        ? `Until ${query.toYear}`
        : query.fromYear === query.toYear
        ? `${query.fromYear}`
        : `${query.fromYear}-${query.toYear}`,
      onRemove: () => changeQuery({ ...query, fromYear: null, toYear: null }),
    }]),
  ]
  const unfiltered: FeedQuery = {
    ...frontPageQuery,
    sort: trending ? "trending" : frontPageQuery.sort,
  }

  const nav = (
    <DeckNav
      sections={[
        { label: "For you", href: "/", current: !trending },
        { label: "Trending", href: "/trending", current: trending },
      ]}
      filters={filters}
      onOpenFilters={() => setFiltersOpen(true)}
      onClearFilters={() => changeQuery(unfiltered)}
    />
  )
  const savedLink = (
    <IconButton
      href="/saved"
      icon={BookMarked}
      label="Saved papers"
      variant="blue"
    />
  )

  return (
    <Page fullBleed>
      <EdgeDrawer
        open={drawerOpen}
        onOpenChange={changeDrawerOpen}
        title="Menu"
      >
        <Stack gap="s">
          {email === null
            ? (
              <Button
                block
                variant="secondary"
                onClick={() => {
                  setDrawerOpen(false)
                  openSignInSheet("action")
                }}
              >
                Sign in
              </Button>
            )
            : (
              <Button block variant="secondary" onClick={() => signOut()}>
                Sign out
              </Button>
            )}
          <Button
            block
            variant="secondary"
            onClick={() => {
              void share(appShare(origin))
            }}
          >
            Share AcademiTok
          </Button>
          {email === null ? null : (
            <Text tone="muted" align="center">
              {email}
            </Text>
          )}
          <KofiButton href="https://ko-fi.com/godsticky" />
          <LinkButton block variant="ghost" href="/privacy">
            Privacy and contact
          </LinkButton>
        </Stack>
      </EdgeDrawer>

      <FilterSheet
        open={filtersOpen}
        query={query}
        trending={trending}
        suggestedTags={suggestedTags}
        loadingTags={loadingTags}
        onDraftTopicsChange={setFilterDraftTopics}
        onApply={changeQuery}
        onClose={() => setFiltersOpen(false)}
      />

      <SignInSheet />

      <ShortcutSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title="Keyboard shortcuts"
        items={shortcutRows}
      />

      <SwipeCoach open={swipeCoach} onDone={endSwipeCoach} />

      <Notice
        placement="rail"
        label={reactionFailure === null
          ? notice?.label
          : reactionFailureNotice(reactionFailure)}
        action={reactionFailure === null ? notice?.action : undefined}
      />

      {error === null && onboarding
        ? (
          <OnboardingPicks
            candidates={snapshot.items}
            edition={trending ? "Trending" : undefined}
            menu={menu}
            onSubmit={onboardReader}
          />
        )
        : (
          // One deck for every state: the nameplate and the line stay put
          // while what they head cross-fades. A new filter or order is a new
          // `deckKey`, so it opens on its first clipping, not wherever the
          // reader had scrolled the last one.
          <FeedDeck
            ref={deckRef}
            deckKey={deck === undefined
              ? deckState
              : `${deckState}\n${JSON.stringify(deck.query)}`}
            announcement={deck === undefined ? undefined : announcement}
            menu={menu}
            nav={nav}
            trailing={savedLink}
          >
            {deck !== undefined
              ? (
                <>
                  {deck.items.map((item, index) => (
                    <VisiblePaperSlide
                      key={item.paper.id}
                      item={item}
                      index={index}
                      total={deck.items.length}
                      active={Math.abs(index - activeIndex) <= 1}
                      current={index === activeIndex}
                      leaving={item.paper.id === leaving}
                      onOpened={endSwipeCoach}
                      onShare={() => {
                        void share(paperShare({
                          authors: item.paper.authors[0] ?? "Unknown",
                          permalink: `${origin}/paper/${
                            encodeURIComponent(item.paper.id)
                          }`,
                          title: item.paper.title,
                          year: item.paper.year,
                        }))
                      }}
                      onLike={() => toggleReaction("like", item)}
                      onBookmark={() => {
                        toggleReaction("bookmark", item)
                      }}
                      onHide={() => hideClipping(index)}
                      onTag={narrowTo}
                      onNavigate={navigate}
                      onVisible={onVisible}
                      registerNode={registerNode}
                    />
                  ))}
                  {hasGuestGate
                    ? (
                      <GuestGateSlide
                        index={deck.items.length}
                        onReached={() => openSignInSheet("limit")}
                        registerNode={registerNode}
                      />
                    )
                    : null}
                </>
              )
              : (
                <FeedStateSlide>
                  {deckState === "error"
                    ? (
                      <ErrorState
                        title="The wire service faltered"
                        description="The edition could not be printed. Please try again."
                        actionLabel="Reload edition"
                        onAction={() => loadPaperFeed(query)}
                      />
                    )
                    : deckState === "loading"
                    ? (
                      <Text tone="label" align="center">
                        {trending
                          ? "Printing the trending edition…"
                          : "Printing the front page…"}
                      </Text>
                    )
                    : deckState === "gate"
                    ? (
                      <EmptyState
                        title="Create an account to keep reading"
                        description={`You have read ${anonymousPaperLimit} papers without an account. Sign in with your email to read without limits.`}
                        action={
                          <Button onClick={() => openSignInSheet("limit")}>
                            Sign in
                          </Button>
                        }
                      />
                    )
                    : filters.length > 0
                    ? (
                      <EmptyState
                        title="No papers match these filters"
                        description="Drop a filter or clear them all to read the whole edition."
                        action={
                          <Button
                            variant="secondary"
                            onClick={() => changeQuery(unfiltered)}
                          >
                            Clear filters
                          </Button>
                        }
                      />
                    )
                    : (
                      <EmptyState
                        title="No papers in this edition yet"
                        description="The wire has nothing new for you. Try again shortly."
                        action={
                          <Button
                            variant="secondary"
                            onClick={() => loadPaperFeed(query)}
                          >
                            Reload edition
                          </Button>
                        }
                      />
                    )}
                </FeedStateSlide>
              )}
          </FeedDeck>
        )}
    </Page>
  )
}
