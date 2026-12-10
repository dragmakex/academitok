import { createFileRoute } from "@tanstack/react-router"
import { PrivacyPage } from "./-privacy/privacy"
import { pageHead } from "./__root"

/**
 * Head entries for the privacy notice. The tab keeps the AcademiTok name like
 * every surface; the preview a pasted link shows names the notice itself.
 * @returns The privacy title and preview copy.
 */
export const privacyHead = () => {
  const head = pageHead({
    title: "AcademiTok",
    description:
      "What AcademiTok keeps about a reader: one cookie, reading history for 90 days, an e-mail address if you sign in. And how to have it deleted.",
  })

  return {
    meta: head.meta.map((entry) =>
      "property" in entry && entry.property === "og:title"
        ? { property: "og:title", content: "Privacy · AcademiTok" }
        : entry
    ),
  }
}

export const Route = createFileRoute("/privacy")({
  head: privacyHead,
  component: PrivacyPage,
})
