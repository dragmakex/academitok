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
 * ever written whole: the page prints it spelled out, and the real address
 * exists only for the instant a reader presses the button.
 */
export const contact = {
  name: "xyxlt0fb3",
  host: "mozmail",
  zone: "com",
} as const

/** The address as the page prints it: readable by a person, not by a pattern. */
export const contactLabel =
  `${contact.name} ät ${contact.host} dot ${contact.zone}`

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
 * How long an impression is kept, in days (SPEC §6). The notice prints it
 * twice; the repository's `impressionTtlMs` is what enforces it.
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
            AcademiTok sets one cookie, academitok_reader_id. It holds a random
            id and nothing else, and it names an anonymous reader: reading needs
            no login. The server sets it on your first visit and sends it again
            on every page load, so it lasts one year from your last visit.
            Scripts on the page cannot read it.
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
            days. Reactions are kept. Other readers see them only as counts,
            never with a name or an id.
          </Text>
        </Section>

        <Section title="Accounts">
          <Text>
            Likes and saves need an account, because they are yours to keep and
            to carry between devices. An account is an e-mail address and no
            password. Signing in ties the reader id on your device to that
            address; signing out gives the browser a fresh anonymous reader.
          </Text>
          <Text>
            The sign-in link we mail works once and expires after 15 minutes. We
            store a SHA-256 digest of its token, never the token itself. The
            mail is sent through Resend, which receives your address and the
            link in order to deliver it.
          </Text>
        </Section>

        <Section title="Analytics and error reports">
          <Text>
            Two outside services receive data only when this site is run with
            them configured. PostHog receives page views and feed events (a
            paper shown, the time spent on it, a reaction) under an identifier
            of its own, not the reader cookie. Sentry receives error reports and
            performance traces, and may record a session in the browser to show
            what led to an error.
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

        <Section title="Starting over">
          <Text>
            Clear the cookie and you are a new reader: the new id has no
            history, and nothing leads back to the old one. The old reader's
            impressions age out in {impressionDays}{" "}
            days and its reactions remain only as anonymous counts. What an
            account holds stays with the account until you ask us to delete it.
          </Text>
        </Section>

        <Section title="Contact">
          <Text>
            For feedback, to have your account and what is kept under it
            deleted, or for any other request, write to the address below. It is
            spelled out to keep it from spam robots: “ät” is @ and “dot” is a
            full stop.
          </Text>
          <Text>
            {contactLabel}
          </Text>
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
