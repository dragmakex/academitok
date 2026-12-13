import type { MastheadBack } from "@/design-system/components/Masthead"

/**
 * The back control every printed page carries. Its visible label is only "back";
 * the masthead's accessible name preserves the front-page destination.
 */
export const backToFrontPage: MastheadBack = {
  href: "/",
  label: "front page",
}
