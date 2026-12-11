import { anonymousPaperLimit } from "@/api/paper-schema"
import { Button } from "@/design-system/components/Button"
import { Heading } from "@/design-system/components/Heading"
import { Masthead } from "@/design-system/components/Masthead"
import { Page } from "@/design-system/components/Page"
import { PageHeader } from "@/design-system/components/PageHeader"
import { Text } from "@/design-system/components/Text"
import { Stack } from "@/design-system/primitives/Stack"
import type { ReactNode } from "react"
import { backToFrontPage } from "../-lib/navigation"

/**
 * The one address a reader writes to: feedback, deletion and any other
 * request. It is kept in pieces on purpose. An address harvester looks for
 * `name@host.tld` and `mailto:` in the page and in the script, so neither is
 * ever written whole: the real address exists only for the instant a reader
 * presses the button.
 */
export const contact = {
  name: "xyxlt0fb3",
  host: "mozmail",
  zone: "com",
} as const

/**
 * Opens the reader's mail program on a message to the contact address,
 * putting the address together only now.
 */
const writeToContact = () => {
  window.location.href = [
    "mailto:",
    contact.name,
    "@",
    contact.host,
    ".",
    contact.zone,
  ]
    .join("")
}

/**
 * How long an impression is kept, in days (SPEC §6). The repository's
 * `impressionTtlMs` is what enforces it.
 */
const impressionDays = 90

/**
 * One titled section of the notice.
 * @param props - Section props.
 * @param props.title - Section heading.
 * @param props.children - Section paragraphs.
 * @returns A heading over its paragraphs.
 */
function Section(
  { children, title }: {
    readonly children: ReactNode
    readonly title: string
  },
) {
  return (
    <Stack gap="xs">
      <Heading as="h2" tone="display">
        {title}
      </Heading>
      {children}
    </Stack>
  )
}

/**
 * Renders the privacy notice as a printed page: what the app keeps about a
 * reader, for how long, who else receives it, and whom to write to. Static
 * copy, no state; it scrolls inside `Page` like every printed page.
 * @returns Privacy route content.
 */
export function PrivacyPage() {
  return (
    <Page
      header={<Masthead back={backToFrontPage} left="Privacy" right="Notice" />}
    >
      <Stack gap="l">
        <PageHeader
          title="Privacy"
          description="What AcademiTok keeps about a reader, for how long, and how to have it removed."
        />

        <Section title="One cookie">
          <Text>
            AcademiTok sets one cookie. It holds a random id that names you as a
            reader, so we can recognise you between visits and remember how many
            of your {anonymousPaperLimit}{" "}
            free guest papers you have read. It lasts one year from your last
            visit.
          </Text>
        </Section>

        <Section title="What the feed remembers">
          <Text>
            Under that id the feed keeps what it needs to choose your next
            paper: the topics you picked, each paper it showed you and how long
            it stayed on screen, and what you did with it: a like, a save, a
            hide, a visit to the source.
          </Text>
          <Text>
            Impressions, meaning the papers shown and the time spent on them,
            are deleted after {impressionDays}{" "}
            days, along with a one-way digest of your network address kept to
            enforce the{" "}
            {anonymousPaperLimit}-paper guest reading limit even if cookies are
            cleared. Raw IP addresses are never stored. Reactions are kept.
            Other readers see them only as counts, never with a name or an id.
          </Text>
        </Section>

        <Section title="Accounts">
          <Text>
            Likes, saves and reading beyond {anonymousPaperLimit}{" "}
            papers need an account, so your reading list stays yours across
            devices. An account is an e-mail address and no password. To sign
            you in we send you an e-mail with a 6-digit code and a link; either
            works once and expires after 15 minutes.
          </Text>
          <Text>
            We also keep analytics and error reports.
          </Text>
        </Section>

        <Section title="Papers">
          <Text>
            AcademiTok holds metadata (titles, authors, venues and the abstract
            the source publishes openly) and links to open-access copies. It
            never stores or serves a PDF. A link to a paper leads to its
            publisher or repository, which has rules of its own.
          </Text>
        </Section>

        <Section title="Contact">
          <Stack align="start">
            <Button variant="secondary" onClick={writeToContact}>
              Write an e-mail
            </Button>
          </Stack>
        </Section>
      </Stack>
    </Page>
  )
}
