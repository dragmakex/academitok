import { describe, expect, it } from "vitest"
import {
  browserAnalytics,
  contentSecurityPolicy,
  documentHeaders,
  mintScriptNonce,
} from "./content-security-policy"

/**
 * Sources of one directive, as a browser would read them.
 * @param policy - Serialised policy.
 * @param name - Directive name.
 * @returns The directive's sources, or undefined when the policy has none.
 */
const sourcesOf = (
  policy: string,
  name: string,
): ReadonlyArray<string> | undefined =>
  policy
    .split("; ")
    .map((directive) => directive.split(" "))
    .find(([directive]) => directive === name)
    ?.slice(1)

describe("script nonce", () => {
  it("encodes the 128 random bits it is given as base64", () => {
    const counted = mintScriptNonce((bytes) => bytes.map((_, index) => index))

    expect(counted).toBe("AAECAwQFBgcICQoLDA0ODw==")
  })

  it("draws 16 bytes from the platform when given no source", () => {
    expect(mintScriptNonce()).toMatch(/^[A-Za-z0-9+/]{22}==$/)
  })
})

describe("content security policy", () => {
  it("lets a build without analytics reach nothing but its own origin", () => {
    expect(contentSecurityPolicy("n0nce")).toBe(
      [
        "default-src 'self'",
        "script-src 'self' 'nonce-n0nce'",
        "style-src 'self' 'unsafe-inline'",
        "connect-src 'self'",
        "frame-ancestors 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "object-src 'none'",
      ]
        .join("; "),
    )
  })

  it("never admits inline or evaluated scripts, whatever is configured", () => {
    const scripts = sourcesOf(
      contentSecurityPolicy("n0nce", {
        posthogHost: "https://eu.i.posthog.com",
        sentryDsn: "https://key@o42.ingest.sentry.io/7",
      }),
      "script-src",
    )

    expect(scripts).not.toContain("'unsafe-inline'")
    expect(scripts).not.toContain("'unsafe-eval'")
    expect(scripts).toContain("'nonce-n0nce'")
  })

  it("names PostHog Cloud's ingestion and asset hosts for either region", () => {
    const us = contentSecurityPolicy("n", {
      posthogHost: "https://app.posthog.com",
    })
    const eu = contentSecurityPolicy("n", {
      posthogHost: "https://eu.i.posthog.com/",
    })

    expect(sourcesOf(us, "connect-src")).toEqual([
      "'self'",
      "https://us.i.posthog.com",
      "https://us-assets.i.posthog.com",
    ])
    expect(sourcesOf(us, "script-src")).toEqual([
      "'self'",
      "'nonce-n'",
      "https://us-assets.i.posthog.com",
    ])
    expect(sourcesOf(eu, "connect-src")).toEqual([
      "'self'",
      "https://eu.i.posthog.com",
      "https://eu-assets.i.posthog.com",
    ])
    expect(sourcesOf(eu, "script-src")).toEqual([
      "'self'",
      "'nonce-n'",
      "https://eu-assets.i.posthog.com",
    ])
  })

  it("names a self-hosted PostHog by its origin, for requests and scripts", () => {
    const policy = contentSecurityPolicy("n", {
      posthogHost: "https://hog.academitok.example:8443/ingest/",
    })

    expect(sourcesOf(policy, "connect-src")).toEqual([
      "'self'",
      "https://hog.academitok.example:8443",
    ])
    expect(sourcesOf(policy, "script-src")).toEqual([
      "'self'",
      "'nonce-n'",
      "https://hog.academitok.example:8443",
    ])
  })

  it("names Sentry's ingest host without its key and loads no script from it", () => {
    const policy = contentSecurityPolicy("n", {
      sentryDsn: "https://publickey@o42.ingest.sentry.io/7",
    })

    expect(sourcesOf(policy, "connect-src")).toEqual([
      "'self'",
      "https://o42.ingest.sentry.io",
    ])
    expect(sourcesOf(policy, "script-src")).toEqual(["'self'", "'nonce-n'"])
    expect(policy).not.toContain("publickey")
  })

  it("allows blob workers only when an analytics client is present", () => {
    expect(sourcesOf(contentSecurityPolicy("n"), "worker-src")).toBeUndefined()
    expect(
      sourcesOf(
        contentSecurityPolicy("n", { sentryDsn: "https://k@sentry.example/1" }),
        "worker-src",
      ),
    )
      .toEqual(["'self'", "blob:"])
    expect(
      sourcesOf(
        contentSecurityPolicy("n", { posthogHost: "/ingest" }),
        "worker-src",
      ),
    )
      .toEqual(["'self'", "blob:"])
  })

  it("lists an origin both clients share once", () => {
    const policy = contentSecurityPolicy("n", {
      posthogHost: "http://localhost:8001",
      sentryDsn: "http://key@localhost:8001/2",
    })

    expect(sourcesOf(policy, "connect-src")).toEqual([
      "'self'",
      "http://localhost:8001",
    ])
  })

  it("adds nothing for a same-origin, malformed, non-http or directive-ending host", () => {
    for (
      const host of [
        "/ingest",
        "not a url",
        "ftp://files.example",
        "https://hog.example; script-src *",
        "https://hog.example;sandbox",
        "https://hog.example,https://evil.example",
      ]
    ) {
      const policy = contentSecurityPolicy("n", {
        posthogHost: host,
        sentryDsn: host,
      })

      expect(sourcesOf(policy, "connect-src")).toEqual(["'self'"])
      expect(sourcesOf(policy, "script-src")).toEqual(["'self'", "'nonce-n'"])
    }
  })
})

describe("analytics a build carries", () => {
  it("is none when the build constants are unset or empty", () => {
    expect(browserAnalytics({ MODE: "production" })).toEqual({})
    expect(
      browserAnalytics({
        VITE_POSTHOG_KEY: "",
        VITE_POSTHOG_HOST: "https://eu.i.posthog.com",
        VITE_SENTRY_DSN: "",
      }),
    )
      .toEqual({})
  })

  it("reads PostHog's host only with its key, falling back as the client does", () => {
    expect(
      browserAnalytics({
        VITE_POSTHOG_KEY: "phc_key",
        VITE_POSTHOG_HOST: "https://eu.i.posthog.com",
      }),
    )
      .toEqual({ posthogHost: "https://eu.i.posthog.com" })
    expect(browserAnalytics({ VITE_POSTHOG_KEY: "phc_key" })).toEqual({
      posthogHost: "http://localhost:8001",
    })
  })

  it("reads Sentry's DSN", () => {
    expect(
      browserAnalytics({ VITE_SENTRY_DSN: "https://key@sentry.example/1" }),
    )
      .toEqual({ sentryDsn: "https://key@sentry.example/1" })
  })

  it("is none for an environment it cannot read", () => {
    expect(browserAnalytics(undefined)).toEqual({})
    expect(browserAnalytics({ VITE_SENTRY_DSN: 42 })).toEqual({})
  })
})

describe("document headers", () => {
  const document = {
    nonce: "n0nce",
    production: true,
    buildEnv: { VITE_SENTRY_DSN: "https://key@o42.ingest.sentry.io/7" },
  }

  it("sends the policy for this document's nonce and this build's analytics", () => {
    expect(documentHeaders(document)).toEqual({
      "Content-Security-Policy": contentSecurityPolicy("n0nce", {
        sentryDsn: "https://key@o42.ingest.sentry.io/7",
      }),
    })
  })

  it("sends none from a development build", () => {
    expect(documentHeaders({ ...document, production: false })).toBeUndefined()
  })

  it("sends none for a document whose scripts carry no nonce", () => {
    expect(documentHeaders({ ...document, nonce: undefined })).toBeUndefined()
  })
})
