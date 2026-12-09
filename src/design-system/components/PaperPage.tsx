import { CopyBlock } from "./CopyBlock"
import { LinkButton } from "./LinkButton"

type PaperPageProps = {
  readonly abstract: string
  readonly accessLabel: string
  readonly authors: ReadonlyArray<string>
  readonly bibtexHref: string
  readonly citation: string
  readonly citations: number
  /** Prints "Established journal" under the venue in the record. */
  readonly establishedJournal: boolean
  readonly externalUrl: string | undefined
  readonly hiddenByReaders: number
  readonly likedByReaders: number
  readonly openedByReaders: number
  readonly readMinutes: number
  readonly savedByReaders: number
  readonly siteLabel: string
  /** Source keywords, printed under the byline. */
  readonly tags: ReadonlyArray<string>
  readonly title: string
  readonly topics: ReadonlyArray<string>
  readonly venue: string
  readonly year: number
}

const factLabelClass =
  "m-0 font-label text-meta font-bold uppercase tracking-[0.16em] text-ink-muted"
const factValueClass = "m-0 font-body text-[0.9rem] leading-[1.3]"

/**
 * Renders the canonical broadsheet clipping for one paper: headline, byline
 * and the one action the page exists for (read the paper), the abstract, then
 * the record and the citation tools in the side column. The nameplate and the
 * way back belong to the page around it.
 * @param props - Paper metadata and the prepared citation.
 * @param props.citation - Plain-text citation copied to the clipboard.
 * @param props.bibtexHref - Download URL for the clipping's BibTeX entry.
 * @returns Full clipping with metadata and citation.
 */
export function PaperPage(props: PaperPageProps) {
  return (
    <article className="w-full bg-paper text-ink">
      <div className="grid gap-l md:grid-cols-[minmax(0,1fr)_16rem] md:gap-xl">
        <div className="min-w-0">
          <p className="m-0 border-y border-rule-soft py-2xs text-center font-label text-meta font-bold uppercase tracking-[0.22em] text-ink">
            {props.topics.join(" / ") || "Research"}
          </p>
          <h1 className="mt-s m-0 text-center font-display text-[clamp(2rem,4.6vw,3.1rem)] leading-[1.03] font-bold tracking-[-0.025em]">
            {props.title}
          </h1>
          <p className="mt-s m-0 text-center font-body text-[0.95rem] font-bold">
            By {props.authors.join(", ")}
          </p>
          {props.tags.length === 0
            ? null
            : (
              <p className="mt-xs m-0 text-center font-label text-meta font-bold uppercase tracking-[0.16em] text-ink-muted">
                {props.tags.join(" · ")}
              </p>
            )}
          {props.externalUrl === undefined
            ? null
            : (
              <div className="mt-m flex justify-center">
                <LinkButton href={props.externalUrl} target="_blank">
                  Read the paper
                </LinkButton>
              </div>
            )}
          <div className="mx-auto mt-m h-px w-16 bg-ink" />
          <p className="mx-auto mt-m mb-0 max-w-[62ch] font-body text-[1.0625rem] leading-[1.5] md:hyphens-auto md:text-justify">
            {props.abstract}
          </p>
        </div>

        <aside className="border-t-[0.125rem] border-ink pt-s md:border-t-0 md:border-l md:border-l-rule-soft md:pl-l">
          <p className="m-0 font-label text-meta font-bold uppercase tracking-[0.16em]">
            The record
          </p>
          <dl className="mt-xs m-0 grid grid-cols-2 gap-x-s gap-y-xs">
            <div>
              <dt className={factLabelClass}>
                Filed under
              </dt>
              <dd className={factValueClass}>
                {props.topics.join(", ") || "Research"}
              </dd>
            </div>
            <div>
              <dt className={factLabelClass}>
                Published in
              </dt>
              <dd className={factValueClass}>
                {props.venue}
                {props.establishedJournal
                  ? (
                    <span className="mt-2xs block font-label text-meta font-bold uppercase">
                      Established journal
                    </span>
                  )
                  : null}
              </dd>
            </div>
            <div>
              <dt className={factLabelClass}>
                Access
              </dt>
              <dd className={factValueClass}>
                {props.accessLabel}
              </dd>
            </div>
            <div>
              <dt className={factLabelClass}>
                Source
              </dt>
              <dd className={factValueClass}>
                {props.siteLabel}
              </dd>
            </div>
            <div>
              <dt className={factLabelClass}>
                Citations
              </dt>
              <dd className={factValueClass}>
                {props.citations}
              </dd>
            </div>
            {props.savedByReaders === 0 ? null : (
              <div>
                <dt className={factLabelClass}>
                  Filed by
                </dt>
                <dd className={factValueClass}>
                  {`${props.savedByReaders} ${
                    props.savedByReaders === 1 ? "reader" : "readers"
                  }`}
                </dd>
              </div>
            )}
            {props.openedByReaders === 0 ? null : (
              <div>
                <dt className={factLabelClass}>
                  Opened by
                </dt>
                <dd className={factValueClass}>
                  {`${props.openedByReaders} ${
                    props.openedByReaders === 1 ? "reader" : "readers"
                  }`}
                </dd>
              </div>
            )}
            {props.likedByReaders === 0 ? null : (
              <div>
                <dt className={factLabelClass}>
                  Liked by
                </dt>
                <dd className={factValueClass}>
                  {`${props.likedByReaders} ${
                    props.likedByReaders === 1 ? "reader" : "readers"
                  }`}
                </dd>
              </div>
            )}
            {props.hiddenByReaders === 0 ? null : (
              <div>
                <dt className={factLabelClass}>
                  Hidden by
                </dt>
                <dd className={factValueClass}>
                  {`${props.hiddenByReaders} ${
                    props.hiddenByReaders === 1 ? "reader" : "readers"
                  }`}
                </dd>
              </div>
            )}
            <div>
              <dt className={factLabelClass}>
                Abstract read time
              </dt>
              <dd className={factValueClass}>
                {props.readMinutes} min
              </dd>
            </div>
            <div>
              <dt className={factLabelClass}>
                Year
              </dt>
              <dd className={factValueClass}>
                {props.year}
              </dd>
            </div>
          </dl>

          <div className="mt-l flex flex-col gap-s">
            <CopyBlock
              actionLabel="Copy citation"
              announcement="Citation copied to the clipboard"
              label="Cite this"
              text={props.citation}
            />
            <LinkButton
              block
              href={props.bibtexHref}
              variant="secondary"
              download="academitok-clipping.bib"
            >
              Export BibTeX
            </LinkButton>
          </div>
        </aside>
      </div>
    </article>
  )
}
