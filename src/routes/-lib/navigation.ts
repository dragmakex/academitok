import type { MastheadBack } from "@/design-system/components/Masthead"

/**
 * The back control every printed page carries: it names the screen it returns
 * to, the way Apple's back buttons do, and that screen is always the deck.
 */
export const backToFrontPage: MastheadBack = {
  href: "/",
  label: "Front page",
}
