/**
 * Design system component registry.
 *
 * Every primitive and component in the design system must be registered here
 * with a justification for its existence. The design-system linter verifies
 * that no unregistered files exist under `src/design-system/`.
 *
 * Before adding a new entry, apply the decision framework in
 * `docs/design-system/rules.md` § "Should this be a component?".
 *
 * @see docs/design-system/rules.md
 */
export const registry = {
  foundation: {
    "foundation/classes.ts":
      "cx() class joiner: shared utility for DS internals",
    "foundation/tokens.ts":
      "Typed spacing scale mapping to Tailwind @theme classes",
    "foundation/useFocusTrap.ts":
      "Focus trap hook: shared by every modal surface so keyboard dismissal and focus restore cannot drift",
    "foundation/useVisualViewport.ts":
      "Visible viewport bounds for fixed modals: keeps sheets and drawers above software keyboards without changing pinch zoom or the server-rendered CSS fallback",
    "foundation/useAppHeight.ts":
      "Visible height of the screen for every full-screen surface (`h-app`): keeps the deck's rail above floating browser toolbars, in-app web views and keyboards that cover the layout viewport without resizing it",
    "foundation/control.ts":
      "The one recipe for every pressable control: 44pt height, caps label, press hook, focus ring and aria-pressed state, so buttons, links and stamps cannot drift apart",
    "foundation/motion.ts":
      "The one motion table: every spring, fade, distance and gesture threshold, so no component carries a number of its own and the interface moves as one thing",
    "foundation/MotionProvider.tsx":
      "Motion layer of one animated surface: LazyMotion (strict) and Reduce Motion, plus the ready/reduce state every animated component reads so nothing server-rendered starts hidden",
    "foundation/motion-engine.ts":
      "Door to the deferred runtime: fetches it once and mounts the press listener; all of motion that the entry bundle carries, so it imports nothing from the library",
    "foundation/motion-runtime.ts":
      "Deferred half of the motion layer: the engine, drag and layout features and the delegated press listener, fetched after hydration so the entry bundle stays inside its budget",
  },

  primitives: {
    "primitives/Stack.tsx":
      "Vertical flex layout: core building block for all vertical composition",
    "primitives/Inline.tsx":
      "Horizontal flex layout: core building block for all horizontal composition",
    "primitives/Grid.tsx":
      "Named responsive grid layouts: cannot be expressed by Stack/Inline",
    "primitives/Expand.tsx":
      "Flex-grow child: enables fluid layouts inside Inline/Stack",
    "primitives/Surface.tsx":
      "Semantic background/border/shadow: visual tone system",
    "primitives/Presence.tsx":
      "Keeps removed children mounted until their exit has played: how application code gets lists whose rows leave, without importing the motion library",
  },

  components: {
    "components/Page.tsx":
      "Full-page wrapper: page-level constraints used by every route",
    "components/Card.tsx":
      "Padded surface: used everywhere for content sections",
    "components/Button.tsx":
      "Interactive control: replaces all native buttons in app code",
    "components/LinkButton.tsx":
      "Interactive anchor control: a link sized and drawn exactly like a Button",
    "components/IconButton.tsx":
      "Square 44pt glyph control, as button or link: replaces every native icon button and requires an accessible label",
    "components/ReactionButton.tsx":
      "Like/save toggle: 44pt glyph that fills with its spot ink and springs when turned on; apart from IconButton so the nameplate's controls ship no motion",
    "components/ChoiceGroup.tsx":
      "Single choice from a set (segmented order, wrapping topic filters): replaces tabs misused as filters",
    "components/PillGroup.tsx":
      "Any number of choices from a set as rounded toggle pills: the multi-select counterpart of ChoiceGroup (topic filters), reporting keys in print order",
    "components/DeckNav.tsx":
      "Line under the deck nameplate: edition tabs, the filter opener and the removable pills of an active filter, so a narrowed deck always says it is narrowed",
    "components/Heading.tsx":
      "Semantic typography: three heading roles (page/section/card)",
    "components/Text.tsx":
      "Semantic typography: five text roles (body/muted/label/caption/danger)",
    "components/TextField.tsx":
      "Labeled input: replaces all native text inputs in app code",
    "components/Checkbox.tsx":
      "Labeled checkbox: replaces all native checkboxes in app code",
    "components/PageHeader.tsx":
      "Composed pattern: title + description + actions, used by every page",
    "components/StatCard.tsx":
      "Composed pattern: dashboard metric card with label/value/helper",
    "components/EmptyState.tsx":
      "State pattern: required for every data surface",
    "components/ErrorState.tsx":
      "State pattern: required for every data surface",
    "components/EdgeDrawer.tsx":
      "Off-canvas control surface: reusable swipe-in drawer for dense filter controls",
    "components/FeedDeck.tsx":
      "Scrollable snap container: reusable short-form feed viewport pattern",
    "components/FeedStateSlide.tsx":
      "Fullscreen feed state wrapper: centers loading, empty, and error states inside the snap feed",
    "components/SwipePager.tsx":
      "Horizontal scroll-snap pager: reusable one-page-per-viewport swipe pattern (onboarding)",
    "components/Masthead.tsx":
      "Nameplate band: shared by the deck and every printed page so the wordmark, back control, desk opener and folio line cannot drift",
    "components/PaperSlide.tsx":
      "Complex feed surface: short-form paper card with byline, venue, tag pills, swipe-to-open and double-tap like gestures and the action rail; also the ruled row of the saved list",
    "components/PaperPick.tsx":
      "Onboarding selection clipping: framed paper candidate with aligned Keep/Skip editorial stamps and three visual states",
    "components/OnboardingSheet.tsx":
      "Scrollable onboarding surface: pinned folio header, single vertically scrollable candidate list, and pinned action bar across all viewport sizes",
    "components/Dialog.tsx":
      "Modal sheet: rises from the bottom edge on a phone, a centred card from sm up; scrim, focus trap, title row with optional Close, scrolling body, pinned footer, drag to dismiss; every pop-up is printed on it. A required sheet also suppresses Escape, scrim and drag dismissal and makes background controls inert.",
    "components/IntroSheet.tsx":
      "Welcome sheet: kicker, large title, numbered points and one action that Escape also takes; opens onboarding before the picks",
    "components/PaperPage.tsx":
      "Canonical permalink surface: full broadsheet clipping with the record of the paper and the link to read it",
    "components/Notice.tsx":
      "Transient notice line: save confirmation, undoable hide and remove; floats above the deck rail so it never covers a control",
    "components/SwipeCoach.tsx":
      "First-visit gesture coach: blurs the page and sweeps a fingertip with a left arrow to show, without words, that a swipe opens the paper; takes no press so the reader's own swipe goes through",
    "components/ShortcutSheet.tsx":
      "Keyboard reference sheet: key/action list on the shared Dialog, rendered from the deck binding table",
    "components/KofiButton.tsx":
      "Ko-fi donation link: wraps Ko-fi's own button image at the 44pt control height with the shared focus ring, so route code never styles a native img or anchor",
  },
} as const

/**
 * All registered file paths relative to `src/design-system/`.
 */
export const registeredPaths: ReadonlyArray<string> = [
  ...Object.keys(registry.foundation),
  ...Object.keys(registry.primitives),
  ...Object.keys(registry.components),
  "registry.ts",
]
