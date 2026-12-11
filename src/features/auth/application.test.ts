// @vitest-environment node

import { ReaderStateRepository } from "@/db/reader-state-repository"
import {
  allowedOrigins,
  Mail,
  readSession,
  requestSignInLink,
  resolveSignInOrigin,
  verifySignInCode,
  verifySignInLink,
} from "@/features/auth/application"
import { ReaderId } from "@/lib/reader-id"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"

const directories: Array<string> = []

const temporaryDirectory = async () => {
  const directory = await mkdtemp(join(tmpdir(), "academitok-auth-app-"))
  directories.push(directory)
  return directory
}

afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) =>
      rm(directory, { force: true, recursive: true })
    ),
  )
})

describe("sign-in origin guard", () => {
  it("reads the allowlist out of configuration", () => {
    expect(allowedOrigins("")).toEqual([])
    expect(allowedOrigins(" https://a.example , https://b.example ,")).toEqual([
      "https://a.example",
      "https://b.example",
    ])
  })

  it("keeps the origin the browser reported when the allowlist is blank", () => {
    expect(resolveSignInOrigin("http://localhost:3000", [])).toBe(
      "http://localhost:3000",
    )
    expect(resolveSignInOrigin("https://academitok.example/", [])).toBeNull()
  })

  it("refuses an origin outside the allowlist", () => {
    const allowed = ["https://academitok.example"]
    expect(resolveSignInOrigin("https://academitok.example", allowed)).toBe(
      "https://academitok.example",
    )
    expect(resolveSignInOrigin("https://phish.example", allowed)).toBeNull()
    expect(resolveSignInOrigin("http://academitok.example", allowed)).toBeNull()
  })

  it("refuses any origin when allowlist is required and blank", () => {
    expect(
      resolveSignInOrigin("https://academitok.example", [], true),
    )
      .toBeNull()
  })

  it("refuses anything that is not a bare origin", () => {
    for (
      const origin of [
        "",
        "javascript:alert(1)",
        "//phish.example",
        "https://phish.example/path",
        "https://phish.example?x=1",
        "https://user:pass@phish.example",
      ]
    ) {
      expect(resolveSignInOrigin(origin, [])).toBeNull()
    }
  })
})

describe("sign-in application flow", () => {
  it("mails a 6-digit code and magic link and lets the reader sign in with the code", async () => {
    const dataDir = await temporaryDirectory()
    const sent: Array<{
      readonly to: string
      readonly token: string
      readonly code: string
      readonly baseUrl: string
    }> = []
    const mailLayer = Layer.succeed(Mail, {
      sendMagicLink: (to, token, code, baseUrl) =>
        Effect.sync(() => {
          sent.push({ to, token, code, baseUrl })
        }),
    })

    const run = <A>(
      effect: Effect.Effect<A, never, ReaderStateRepository | ReaderId | Mail>,
    ) =>
      Effect.runPromise(
        effect.pipe(
          Effect.provide([
            ReaderStateRepository.layer,
            Layer.succeed(ReaderId, "reader-code-flow-0001"),
            mailLayer,
          ]),
          Effect.provide(
            ConfigProvider.layer(
              ConfigProvider.fromEnv({
                env: { PGLITE_READER_STATE_DIR: dataDir },
              }),
            ),
          ),
          Effect.scoped,
        ),
      )

    const requested = await run(
      requestSignInLink({
        email: "  Reader@Example.EDU ",
        origin: "https://academitok.com",
      }),
    )
    expect(requested).toEqual({ sent: true })
    expect(sent).toHaveLength(1)
    expect(sent[0]?.code).toMatch(/^\d{6}$/)
    expect(sent[0]?.to).toBe("reader@example.edu")

    // Rejects malformed code without claiming the session.
    expect(
      await run(
        verifySignInCode({ email: "reader@example.edu", code: "abc" }),
      ),
    )
      .toEqual({ email: null })

    // Accepts the 6-digit code (with optional whitespace) and signs this device in.
    const verified = await run(
      verifySignInCode({
        email: "READER@example.edu",
        code: `${sent[0]?.code.slice(0, 3)} ${sent[0]?.code.slice(3)}`,
      }),
    )
    expect(verified).toEqual({ email: "reader@example.edu" })
    expect(await run(readSession)).toEqual({ email: "reader@example.edu" })

    // The paired magic link is now spent.
    expect(await run(verifySignInLink(sent[0]?.token ?? ""))).toEqual({
      email: null,
    })
  })
})
