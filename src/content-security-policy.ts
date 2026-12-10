/**
 * The document's content policy: which scripts may run on a page and which
 * hosts it may reach.
 *
 * Pattern: pure policy builder
 * Purpose: The app, not the proxy, sends `Content-Security-Policy`, because
 * only the renderer knows the nonce it printed on the scripts it inlined for
 * hydration. `src/router.tsx` mints that nonce per request and
 * `src/routes/__root.tsx` sends the header built here.
 */

import * as Schema from "effect/Schema"

/** Bytes in a nonce: the 128 bits the CSP specification asks for. */
const nonceBytes = 16

/**
 * Mints the nonce one document names its inline scripts with.
 * @param fill - Source of random bytes; the platform's by default.
 * @returns 128 random bits in base64.
 */
export const mintScriptNonce = (
  fill: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> = (
    bytes,
  ) => crypto.getRandomValues(bytes),
): string => btoa(String.fromCodePoint(...fill(new Uint8Array(nonceBytes))))

/**
 * Analytics clients compiled into the browser bundle. Both are optional, and
 * a page may only reach the hosts of the ones that are present.
 */
export interface BrowserAnalytics {
  /** PostHog `api_host`, when the bundle carries a PostHog key. */
  readonly posthogHost?: string | undefined
  /** Sentry DSN, when the bundle carries one. */
  readonly sentryDsn?: string | undefined
}

/** Hosts one analytics client needs, by what the page does with them. */
interface AnalyticsSources {
  /** Origins the client sends requests to. */
  readonly connect: ReadonlyArray<string>
  /** Origins the client loads further scripts from. */
  readonly script: ReadonlyArray<string>
}

/**
 * An origin a directive may name: scheme, plain host, optional port. A host
 * carrying `;` or `,` parses as a URL and would end the directive it is in.
 */
const namedOrigin = /^https?:\/\/[a-z0-9.-]+(:\d+)?$/

/**
 * Origin of an absolute http(s) URL, as the sources it adds to a directive.
 * @param url - Candidate URL.
 * @returns The origin without credentials or path; nothing for a relative
 * (same-origin) URL, a malformed one, or one whose host is not a plain name.
 */
const originsOf = (url: string): ReadonlyArray<string> => {
  try {
    const { origin } = new URL(url)
    return namedOrigin.test(origin) ? [origin] : []
  } catch {
    return []
  }
}

const posthogCloudRegions = [
  ["us", /https:\/\/(app|us|us-assets)(\.i)?\.posthog\.com/i],
  ["eu", /https:\/\/(eu|eu-assets)(\.i)?\.posthog\.com/i],
] as const

/**
 * Hosts posthog-js calls for one `api_host`, following its own request router
 * (`posthog-js/lib/src/utils/request-router.js`): PostHog Cloud ingests on
 * `<region>.i.posthog.com` and serves the scripts and remote config the client
 * loads after start-up from `<region>-assets.i.posthog.com`; any other host
 * (self-hosted, or a reverse proxy) does both itself.
 * @param apiHost - `api_host` the client was initialised with.
 * @returns The hosts to allow; none for a same-origin or malformed host.
 */
const posthogSources = (apiHost: string): AnalyticsSources => {
  const region = posthogCloudRegions.find(([, hosts]) => hosts.test(apiHost))
  if (region !== undefined) {
    const assets = `https://${region[0]}-assets.i.posthog.com`
    return {
      connect: [`https://${region[0]}.i.posthog.com`, assets],
      script: [assets],
    }
  }
  const origins = originsOf(apiHost)
  return { connect: origins, script: origins }
}

/**
 * Builds the `Content-Security-Policy` of one document.
 *
 * Scripts are the strict part: same-origin files, the inline scripts carrying
 * this document's nonce, and nothing else — no `'unsafe-inline'`, no
 * `'unsafe-eval'`. Styles allow inline declarations because the interface
 * animations write them. Images, fonts and the manifest are same-origin files
 * and fall under `default-src`.
 *
 * An analytics client adds exactly the hosts it calls: PostHog the ones its
 * request router names, Sentry the origin of its DSN (envelopes are posted
 * there, and the public key stays out of the header). Either one also allows
 * `blob:` workers, which both the Sentry replay and the PostHog recorder build
 * theirs from.
 * @param nonce - Nonce printed on this document's inline scripts.
 * @param analytics - Analytics clients present in the browser bundle.
 * @returns The serialised policy.
 */
export const contentSecurityPolicy = (
  nonce: string,
  analytics: BrowserAnalytics = {},
): string => {
  const posthog = analytics.posthogHost === undefined
    ? undefined
    : posthogSources(analytics.posthogHost)
  const sentry = analytics.sentryDsn === undefined
    ? []
    : originsOf(analytics.sentryDsn)
  const connect = new Set([...(posthog?.connect ?? []), ...sentry])
  const workers = posthog === undefined && analytics.sentryDsn === undefined
    ? []
    : [["worker-src", "'self'", "blob:"]]

  return [
    ["default-src", "'self'"],
    ["script-src", "'self'", `'nonce-${nonce}'`, ...(posthog?.script ?? [])],
    ["style-src", "'self'", "'unsafe-inline'"],
    ["connect-src", "'self'", ...connect],
    ...workers,
    ["frame-ancestors", "'none'"],
    ["base-uri", "'none'"],
    ["form-action", "'self'"],
    ["object-src", "'none'"],
  ]
    .map((directive) => directive.join(" "))
    .join("; ")
}

/** PostHog host the browser client falls back to (`src/lib/client-init.ts`). */
const defaultPosthogHost = "http://localhost:8001"

const BrowserBuildEnv = Schema.Struct({
  VITE_POSTHOG_KEY: Schema.optional(Schema.String),
  VITE_POSTHOG_HOST: Schema.optional(Schema.String),
  VITE_SENTRY_DSN: Schema.optional(Schema.String),
})

/**
 * Reads which analytics clients a build carries from the same `VITE_*`
 * constants `src/lib/client-init.ts` starts them from, so the policy names a
 * host exactly when the bundle will call it. An empty value is an unset one.
 * @param buildEnv - `import.meta.env` of the build.
 * @returns The configured clients; none when the environment is unreadable.
 */
export const browserAnalytics = (buildEnv: unknown): BrowserAnalytics => {
  const decoded = Schema.decodeUnknownOption(BrowserBuildEnv)(buildEnv)
  if (decoded._tag === "None") {
    return {}
  }
  const env = decoded.value
  return {
    posthogHost: env.VITE_POSTHOG_KEY
      ? env.VITE_POSTHOG_HOST ?? defaultPosthogHost
      : undefined,
    sentryDsn: env.VITE_SENTRY_DSN || undefined,
  }
}

/**
 * Response headers of one rendered document.
 *
 * A policy only goes out with a document whose scripts carry its nonce, and
 * only from a production build: `vite dev` injects its own inline scripts and
 * talks to its own sockets, so development sends none.
 * @param document - The document being answered.
 * @param document.nonce - Nonce the renderer printed on its inline scripts.
 * @param document.production - Whether this is a production build.
 * @param document.buildEnv - `import.meta.env` of the build.
 * @returns The headers to add, or undefined when no policy applies.
 */
export const documentHeaders = (
  document: {
    readonly nonce: string | undefined
    readonly production: boolean
    readonly buildEnv: unknown
  },
): Record<string, string> | undefined =>
  document.nonce === undefined || !document.production
    ? undefined
    : {
      "Content-Security-Policy": contentSecurityPolicy(
        document.nonce,
        browserAnalytics(document.buildEnv),
      ),
    }
