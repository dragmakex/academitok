import type { Transition } from "motion/react"

/*
 * The one motion table. Every spring, fade, distance and threshold an
 * animated component uses is read from here, so the interface moves as one
 * thing. Apple's rules decide the values: motion is brief, never waits on the
 * reader, and a surface arrives without overshoot. Only what a reader gave a
 * paper — a like, a save, the double-tap heart — is allowed to bounce.
 *
 * When to use which is written down in `docs/design-system/patterns.md`.
 */

/** Springs, by what moves. `duration` is seconds, `bounce` 0 means no overshoot. */
export const spring = {
  /** Sheets, the desk, the deck sliding under its line, rows closing a gap. */
  surface: { type: "spring", duration: 0.4, bounce: 0 },
  /** Text settling as a clipping becomes the page, a notice, a pill. */
  settle: { type: "spring", duration: 0.3, bounce: 0 },
  /** A control going down under the finger: there within a frame or two. */
  press: { type: "spring", duration: 0.12, bounce: 0 },
  /** The same control let go. */
  release: { type: "spring", duration: 0.25, bounce: 0 },
  /** The one spring that overshoots: a like or save glyph, the double-tap heart. */
  playful: { type: "spring", duration: 0.45, bounce: 0.45 },
} as const satisfies Record<string, Transition>

/** Opacity-only changes, and what every animation becomes under Reduce Motion. */
export const fade = {
  /** Something small swapping in place: a label, a pill, a scrim leaving. */
  quick: { duration: 0.12, ease: "easeOut" },
  /** A sheet of the deck replacing another. */
  calm: { duration: 0.2, ease: "easeOut" },
  /** A veil over the whole page arriving or lifting: slower, so it never flashes. */
  veil: { duration: 0.35, ease: "easeOut" },
} as const satisfies Record<string, Transition>

/** Distances in rem, so they grow with the root size on a 4K panel. */
export const travel = {
  /** A clipping's text below its resting line while it is not the page. */
  settle: 0.5,
  /** A notice, a swapped label, a card: the short rise into place. */
  nudge: 0.75,
  /** How far a hidden clipping's text slides before the deck moves on. */
  leave: 4,
  /** How far a sheet must be dragged to be let go of as closed. */
  dismiss: 5,
} as const

/** Scales. Nothing shrinks below 0.6 or grows past the playful overshoot. */
export const scale = {
  /** A pressed control. */
  press: 0.97,
  /** Where a glyph or the heart starts before it springs to size. */
  pop: 0.6,
  /** Where a pill or a card starts before it settles. */
  enter: 0.96,
} as const

/** Opacity of a clipping's text while another clipping is the page. */
export const dimmed = 0.5

/** Milliseconds the double-tap heart stays before it fades. */
export const heartHoldMs = 550

/**
 * Milliseconds the swipe coach stays under Reduce Motion, where the fingertip
 * rests instead of sweeping; it lasts about as long as one sweep would.
 */
export const coachStillMs = 2400

/** Gesture thresholds and the rubber band of a dragged surface. */
export const drag = {
  /** Pointer speed, px/s, that closes a surface whatever the distance. */
  flick: 500,
  /** Share of the finger's travel a clipping follows on a swipe to its source. */
  pull: 0.35,
  /** The pull back to rest when a dragged surface is let go of. */
  release: { bounceStiffness: 500, bounceDamping: 45 },
} as const

/** Media queries the motion layer reads. `wide` is Tailwind's `sm:` breakpoint. */
export const media = {
  reduce: "(prefers-reduced-motion: reduce)",
  wide: "(min-width: 40rem)",
  /** A finger, not a mouse: the screen is swiped. */
  coarse: "(pointer: coarse)",
} as const

/**
 * Writes a distance from the table as a CSS length.
 * @param distance - Distance in rem.
 * @returns The distance as a `rem` string a transform accepts.
 */
export const rem = (distance: number): string => `${distance}rem`

/**
 * Converts a distance from the table to CSS pixels at the current root size,
 * for comparing against pointer travel.
 * @param distance - Distance in rem.
 * @returns The distance in CSS pixels.
 */
export const remToPx = (distance: number): number =>
  distance
  * Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
