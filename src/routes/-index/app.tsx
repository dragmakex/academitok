import {
  type FeedItem,
  type FeedQuery,
  Topic,
  type TopicFilter,
} from "@/api/paper-schema"
import { Button } from "@/design-system/components/Button"
import { Card } from "@/design-system/components/Card"
import { ChoiceGroup } from "@/design-system/components/ChoiceGroup"
import { CopyBlock } from "@/design-system/components/CopyBlock"
import { EdgeDrawer } from "@/design-system/components/EdgeDrawer"
import { EmptyState } from "@/design-system/components/EmptyState"
import { ErrorState } from "@/design-system/components/ErrorState"
import { FeedDeck } from "@/design-system/components/FeedDeck"
import { FeedStateSlide } from "@/design-system/components/FeedStateSlide"
import { IconButton } from "@/design-system/components/IconButton"
import { IntroSheet } from "@/design-system/components/IntroSheet"
import { LinkButton } from "@/design-system/components/LinkButton"
import type { MastheadMenu } from "@/design-system/components/Masthead"
import { Notice, type NoticeAction } from "@/design-system/components/Notice"
import { OnboardingSheet } from "@/design-system/components/OnboardingSheet"
import { Page } from "@/design-system/components/Page"
import { PaperPick } from "@/design-system/components/PaperPick"
import { PaperSlide } from "@/design-system/components/PaperSlide"
import { ShortcutSheet } from "@/design-system/components/ShortcutSheet"
import { Text } from "@/design-system/components/Text"
import { TextField } from "@/design-system/components/TextField"
import { Inline } from "@/design-system/primitives/Inline"
import { Stack } from "@/design-system/primitives/Stack"
import { clippingTags, formatByline } from "@/features/papers/labels"
import { reactionFailureNotice, trackFeedPageEvent } from "@/lib/feed-analytics"
import { appShare, paperShare, sharePayload } from "@/lib/share"
import type { SharePayload } from "@/lib/share"
import { deckAction, shortcutRows } from "@/lib/shortcuts"
import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { Library } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import {
  dashboardSnapshotAtom,
  loadNextPaperPageAtom,
  loadPaperFeedAtom,
  onboardReaderAtom,
  reactionFailureAtom,
  reactToPaperAtom,
  requestSignInAtom,
  restoreHiddenPaperAtom,
  sessionAtom,
  signInStatusAtom,
  signOutAtom,
  trackPaperViewAtom,
} from "./atoms"
import { flushImpressionsOnHide } from "./impression-buffer"

const topicChoices: ReadonlyArray<
  { readonly key: TopicFilter; readonly label: string }
> = ["All" as const, ...Topic.literals].map((topic) => ({
  key: topic,
  label: topic,
}))
const sortChoices: ReadonlyArray<
  { readonly key: FeedQuery["sort"]; readonly label: string }
> = [
  { key: "recommended", label: "For you" },
  { key: "latest", label: "Latest" },
  { key: "citations", label: "Most cited" },
]
const introPoints = [
  {
    title: "One paper per screen",
    description: "Swipe through open-access research, set like a newspaper.",
  },
  {
    title: "Like, save or hide",
    description: "Or open the source to read the paper in full.",
  },
  {
    title: "It learns as you read",
    description: "What you react to and linger on tunes your edition.",
  },
] as const

type VisiblePaperSlideProps = {
  readonly active: boolean
  readonly index: number
  readonly item: FeedItem
  readonly total: number
  readonly onBookmark: () => void
  readonly onHide: () => void
  readonly onShare: () => void
  readonly onNavigate: (index: number) => void
  readonly onVisible: (index: number) => void
  readonly registerNode: (index: number, node: HTMLElement | null) => void
}

/**
 * Tracks visibility and binds one clipping.
 * @param root0 - Slide props.
 * @param root0.active - Whether full content is mounted.
 * @param root0.index - Feed index.
 * @param root0.item - Feed item.
 * @param root0.total - Mounted feed length.
 * @param root0.onBookmark - Save reaction callback.
 * @param root0.onShare - Share-sheet callback.
 * @param root0.onHide - Hide reaction callback.
 * @param root0.onNavigate - Navigation callback.
 * @param root0.onVisible - Visibility callback.
 * @param root0.registerNode - Slide registration callback.
 * @returns Tracked paper slide.
 */
function VisiblePaperSlide({
  active,
  index,
  item,
  onBookmark,
  onHide,
  onShare,
  onNavigate,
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
     * Reads away time back as a dwell impression once the reader returns from
     * the source: an open that is actually read outweighs a like (engagement
     * ladder), while a bounce back in seconds does not count.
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
          kind: "dwell",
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

  const react = (kind: "like" | "open-site") => {
    if (kind === "open-site") {
      openedAt.current = performance.now()
    }
    reactToPaper({ kind, paperId: item.paper.id })
  }

  return (
    <PaperSlide
      ref={(node) => {
        nodeRef.current = node
        registerNode(index, node)
      }}
      id={item.paper.id}
      title={item.paper.title}
      byline={formatByline(item.paper)}
      venue={item.paper.venue}
      establishedJournal={item.paper.establishedJournal}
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
      actions={{
        onLike: () => react("like"),
        onBookmark,
        onShare,
        onHide,
        onOpenSite: () => react("open-site"),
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
            <Inline gap="s" align="between">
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
 * Renders the AcademiTok feed and reading desk.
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
  const signInStatus = useAtomValue(signInStatusAtom)
  const requestSignIn = useAtomSet(requestSignInAtom)
  const signOut = useAtomSet(signOutAtom)
  const email = sessionAsync._tag === "Success"
    ? sessionAsync.value.email
    : null
  const [signInEmail, setSignInEmail] = useState("")

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [notice, setNotice] = useState<
    {
      readonly label: string
      readonly action?: NoticeAction | undefined
    } | null
  >(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const [origin, setOrigin] = useState("")
  const [query, setQuery] = useState<FeedQuery>({
    topic: snapshot?.selectedTopic ?? "All",
    sort: snapshot?.selectedSort ?? "recommended",
  })
  const trending = query.sort === "trending"
  const edition = trending ? "Trending" : undefined
  const menu: MastheadMenu = {
    open: drawerOpen,
    onToggle: () => setDrawerOpen((current) => !current),
  }
  const deckRef = useRef<HTMLElement | null>(null)
  const slideNodes = useRef(new Map<number, HTMLElement>())
  const requestedCursors = useRef(new Set<string>())
  const initialFeedTracked = useRef(false)

  useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  useEffect(() => {
    setCanShare(typeof navigator.share === "function")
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
    (index: number, node: HTMLElement | null) => {
      if (node === null) {
        slideNodes.current.delete(index)
      } else {
        slideNodes.current.set(index, node)
      }
    },
    [],
  )

  const navigate = useCallback((index: number) => {
    const items = snapshot?.items ?? []
    if (items.length === 0) {
      return
    }
    const nextIndex = Math.max(0, Math.min(items.length - 1, index))
    slideNodes.current.get(nextIndex)?.scrollIntoView({ block: "start" })
  }, [snapshot?.items])

  const onVisible = useCallback((index: number) => {
    setActiveIndex(index)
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
  }, [loadNextPage, query, snapshot?.items.length, snapshot?.nextCursor])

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
    const timer = window.setTimeout(() => setReactionFailure(null), 5000)
    return () => window.clearTimeout(timer)
  }, [reactionFailure, setReactionFailure])

  const hideClipping = useCallback((index: number) => {
    const item = snapshot?.items[index]
    if (item === undefined) {
      return
    }
    navigate(index + 1)
    reactToPaper({ kind: "hide", paperId: item.paper.id })
    setNotice({
      label: "Clipped out",
      action: {
        label: "Undo",
        onAction: () => {
          setNotice(null)
          restorePaper({ item, index })
          navigate(index)
        },
      },
    })
  }, [navigate, reactToPaper, restorePaper, snapshot?.items])

  const toggleSave = useCallback((item: FeedItem) => {
    reactToPaper({ kind: "bookmark", paperId: item.paper.id })
    setNotice(
      item.bookmarked
        ? { label: "Removed from saved" }
        : { label: "Saved", action: { label: "View", href: "/saved" } },
    )
  }, [reactToPaper])

  // The picks own the screen until the reader has set the front page: deck
  // shortcuts would otherwise react to candidates nobody is reading yet.
  const onboarding = snapshot?.profile === null
    && snapshot.items.length === 15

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
        sheetOpen ? "sheet" : drawerOpen ? "desk" : "none",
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
          if (action === "bookmark") {
            toggleSave(item)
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
    hideClipping,
    navigate,
    notice,
    onboarding,
    reactToPaper,
    sheetOpen,
    snapshot?.items,
    toggleSave,
  ])

  const loading = snapshotAsync._tag === "Initial" || snapshotAsync.waiting
  const error = snapshotAsync._tag === "Failure" ? snapshotAsync.cause : null
  const activeItem = snapshot?.items[activeIndex]
  const announcement = activeItem === undefined
    ? undefined
    : `${activeItem.paper.title}, ${activeItem.paper.venue} ${activeItem.paper.year}, ${
      activeIndex + 1
    } of ${snapshot?.items.length ?? 0}`
  const [canShare, setCanShare] = useState(false)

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
    loadPaperFeed(next)
  }

  const savedLink = (
    <IconButton href="/saved" icon={Library} label="Saved clippings" />
  )

  return (
    <Page fullBleed>
      <EdgeDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        title="Reading desk"
        description={
          <Text tone="muted">
            Choose what the edition prints and in what order.
          </Text>
        }
      >
        <Stack gap="l">
          <Card>
            <Stack gap="m">
              <Text tone="label" as="span">
                Topic
              </Text>
              <ChoiceGroup
                label="Topic"
                value={query.topic}
                items={topicChoices}
                onChange={(topic) => changeQuery({ ...query, topic })}
              />
              {trending ? null : (
                <>
                  <Text tone="label" as="span">
                    Order
                  </Text>
                  <ChoiceGroup
                    label="Order"
                    layout="segmented"
                    value={query.sort}
                    items={sortChoices}
                    onChange={(sort) => changeQuery({ ...query, sort })}
                  />
                </>
              )}
            </Stack>
          </Card>

          <Card>
            <Stack gap="m">
              <Text tone="label" as="span">
                Sections
              </Text>
              <Text tone="muted">
                {trending
                  ? "Your own edition is ranked by what you read."
                  : "Trending prints what the literature and other readers are picking up fastest."}
              </Text>
              <Stack gap="xs">
                <LinkButton
                  block
                  variant="secondary"
                  href={trending ? "/" : "/trending"}
                >
                  {trending ? "Front page" : "Trending"}
                </LinkButton>
                <LinkButton block variant="secondary" href="/saved">
                  Saved clippings
                </LinkButton>
              </Stack>
            </Stack>
          </Card>

          <Card>
            <Stack gap="m">
              <Text tone="label" as="span">
                Account
              </Text>
              {email === null
                ? (
                  <>
                    <Text tone="muted">
                      Your topics live in this browser. A link in your mail
                      carries them to every device you read on. No password.
                    </Text>
                    <TextField
                      label="Email"
                      type="email"
                      autoComplete="email"
                      inputMode="email"
                      value={signInEmail}
                      onChange={(event) =>
                        setSignInEmail(event.currentTarget.value)}
                    />
                    <Button
                      block
                      disabled={signInEmail.trim() === ""}
                      loading={signInStatus === "sending"}
                      onClick={() => requestSignIn({ email: signInEmail })}
                    >
                      Send me a link
                    </Button>
                    {signInStatus === "sent"
                      ? (
                        <Text tone="muted">
                          If that address can sign in, the link is on its way.
                          It works once and expires in fifteen minutes.
                        </Text>
                      )
                      : null}
                    {signInStatus === "failed"
                      ? (
                        <Text tone="muted">
                          That request did not go through. Check the address and
                          try again.
                        </Text>
                      )
                      : null}
                  </>
                )
                : (
                  <>
                    <Text tone="muted">
                      {`Signed in as ${email}. Ask for a link on another device to fold it into this desk.`}
                    </Text>
                    <Button block variant="secondary" onClick={() => signOut()}>
                      Sign out
                    </Button>
                  </>
                )}
            </Stack>
          </Card>

          <Card>
            <Stack gap="m">
              <Text tone="label" as="span">
                Pass it on
              </Text>
              <Text tone="muted">
                Send AcademiTok, not the papers: the reader who opens it gets
                their own edition.
              </Text>
              {canShare
                ? (
                  <Button
                    block
                    variant="secondary"
                    onClick={() => {
                      void share(appShare(origin))
                    }}
                  >
                    Share AcademiTok
                  </Button>
                )
                : null}
              <CopyBlock
                actionLabel="Copy link"
                announcement="Link copied to the clipboard"
                label="Link"
                text={origin}
              />
            </Stack>
          </Card>
        </Stack>
      </EdgeDrawer>

      <ShortcutSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title="Keyboard shortcuts"
        items={shortcutRows}
      />

      {reactionFailure === null
        ? notice === null
          ? null
          : (
            <Notice
              placement="rail"
              label={notice.label}
              action={notice.action}
            />
          )
        : (
          <Notice
            placement="rail"
            label={reactionFailureNotice(reactionFailure)}
          />
        )}

      {error !== null
        ? (
          <FeedDeck edition={edition} menu={menu} trailing={savedLink}>
            <FeedStateSlide>
              <ErrorState
                title="The wire service faltered"
                description="The edition could not be printed. Please try again."
                actionLabel="Reload edition"
                onAction={() => loadPaperFeed(query)}
              />
            </FeedStateSlide>
          </FeedDeck>
        )
        : onboarding
        ? (
          <OnboardingPicks
            candidates={snapshot.items}
            edition={edition}
            menu={menu}
            onSubmit={onboardReader}
          />
        )
        : loading && snapshot === undefined
        ? (
          <FeedDeck edition={edition} menu={menu} trailing={savedLink}>
            <FeedStateSlide>
              <Text tone="label" align="center">
                {trending
                  ? "Printing the trending edition…"
                  : "Printing the front page…"}
              </Text>
            </FeedStateSlide>
          </FeedDeck>
        )
        : snapshot === undefined || snapshot.items.length === 0
        ? (
          <FeedDeck edition={edition} menu={menu} trailing={savedLink}>
            <FeedStateSlide>
              <EmptyState
                title="No papers match this edition"
                description="Choose a broader topic on the reading desk."
                action={
                  <Button
                    variant="secondary"
                    onClick={() => setDrawerOpen(true)}
                  >
                    Open the desk
                  </Button>
                }
              />
            </FeedStateSlide>
          </FeedDeck>
        )
        : (
          // A new topic or order is a new deck: it opens on its first
          // clipping, not wherever the reader had scrolled the last one.
          <FeedDeck
            key={`${snapshot.selectedTopic}\n${snapshot.selectedSort}`}
            ref={deckRef}
            announcement={announcement}
            edition={edition}
            menu={menu}
            trailing={savedLink}
          >
            {snapshot.items.map((item, index) => (
              <VisiblePaperSlide
                key={item.paper.id}
                item={item}
                index={index}
                total={snapshot.items.length}
                active={Math.abs(index - activeIndex) <= 1}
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
                onBookmark={() => toggleSave(item)}
                onHide={() => hideClipping(index)}
                onNavigate={navigate}
                onVisible={onVisible}
                registerNode={registerNode}
              />
            ))}
          </FeedDeck>
        )}
    </Page>
  )
}
