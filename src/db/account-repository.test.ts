// @vitest-environment node

import { makeAccountsRepository } from "@/db/account-repository"
import { ReaderStateRepository } from "@/db/reader-state-repository"
import {
  codeHash,
  magicLinkTtlMs,
  maxCodeAttempts,
  newLinkToken,
  newSignInCode,
  tokenHash,
} from "@/lib/magic-link"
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
  const directory = await mkdtemp(join(tmpdir(), "academitok-accounts-"))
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

const runAs = <A>(
  dataDir: string,
  readerId: string,
  effect: Effect.Effect<A, never, ReaderStateRepository | ReaderId>,
) =>
  Effect.runPromise(
    effect.pipe(
      Effect.provide([
        ReaderStateRepository.layer,
        Layer.succeed(ReaderId, readerId),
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

const accounts = Effect.gen(function*() {
  const repository = yield* ReaderStateRepository
  return repository.accounts
})

const canonicalReader = "reader-canonical-0001"
const secondReader = "reader-second-00000002"
const email = "reader@example.edu"

const requestLink = (
  dataDir: string,
  readerId: string,
  options: { now?: Date; email?: string } = {},
) =>
  Effect
    .gen(function*() {
      const store = yield* accounts
      const now = options.now ?? new Date()
      const targetEmail = options.email ?? email
      const token = newLinkToken()
      const code = newSignInCode()
      const recorded = yield* Effect.promise(() =>
        store.requestLink({
          email: targetEmail,
          readerId,
          tokenHash: tokenHash(token),
          codeHash: codeHash(targetEmail, code),
          now,
          expiresAt: new Date(now.getTime() + magicLinkTtlMs),
        })
      )
      return { recorded, token, code, now }
    })
    .pipe((effect) => runAs(dataDir, readerId, effect))

const consume = (
  dataDir: string,
  readerId: string,
  token: string,
  now?: Date,
) =>
  Effect
    .gen(function*() {
      const store = yield* accounts
      return yield* Effect.promise(() =>
        store.consumeLink({
          tokenHash: tokenHash(token),
          readerId,
          now: now ?? new Date(),
        })
      )
    })
    .pipe((effect) => runAs(dataDir, readerId, effect))

const consumeCode = (
  dataDir: string,
  readerId: string,
  code: string,
  options: { email?: string; now?: Date } = {},
) =>
  Effect
    .gen(function*() {
      const store = yield* accounts
      const targetEmail = options.email ?? email
      return yield* Effect.promise(() =>
        store.consumeCode({
          email: targetEmail,
          codeHash: codeHash(targetEmail, code),
          readerId,
          now: options.now ?? new Date(),
        })
      )
    })
    .pipe((effect) => runAs(dataDir, readerId, effect))

const session = (dataDir: string, readerId: string) =>
  Effect
    .gen(function*() {
      const store = yield* accounts
      return yield* Effect.promise(() => store.session(readerId))
    })
    .pipe((effect) => runAs(dataDir, readerId, effect))

const react = (
  dataDir: string,
  readerId: string,
  paperId: string,
  kind: "bookmark" | "like",
) =>
  runAs(
    dataDir,
    readerId,
    Effect.gen(function*() {
      const repository = yield* ReaderStateRepository
      return yield* repository.react({ paperId, kind })
    }),
  )

const saved = (dataDir: string, readerId: string) =>
  Effect
    .gen(function*() {
      const repository = yield* ReaderStateRepository
      const state = yield* repository.load
      return state
        .reactions
        .filter((reaction) => reaction.kind === "bookmark" && reaction.active)
        .map((reaction) => reaction.paperId)
        .sort()
    })
    .pipe((effect) => runAs(dataDir, readerId, effect))

const canonicalReaderId = (dataDir: string, readerId: string) =>
  Effect
    .gen(function*() {
      const store = yield* accounts
      return yield* Effect.promise(() => store.canonicalReaderId(readerId))
    })
    .pipe((effect) => runAs(dataDir, readerId, effect))

describe("accounts repository", () => {
  it("signs a reader in with a mailed link and reads the session back", async () => {
    const dataDir = await temporaryDirectory()
    const { recorded, token } = await requestLink(dataDir, canonicalReader)
    expect(recorded).toBe(true)
    expect(await session(dataDir, canonicalReader)).toEqual({ email: null })

    expect(await consume(dataDir, canonicalReader, token)).toEqual({ email })
    expect(await session(dataDir, canonicalReader)).toEqual({ email })
  })

  it("spends a link once", async () => {
    const dataDir = await temporaryDirectory()
    const { token } = await requestLink(dataDir, canonicalReader)
    await consume(dataDir, canonicalReader, token)
    expect(await consume(dataDir, secondReader, token)).toBeNull()
  })

  it("refuses an expired link", async () => {
    const dataDir = await temporaryDirectory()
    const past = new Date(Date.now() - 2 * magicLinkTtlMs)
    const { token } = await requestLink(dataDir, canonicalReader, { now: past })
    expect(await consume(dataDir, canonicalReader, token)).toBeNull()
    expect(await session(dataDir, canonicalReader)).toEqual({ email: null })
  })

  it("drops requests past the hourly cap", async () => {
    const dataDir = await temporaryDirectory()
    await requestLink(dataDir, canonicalReader)
    await requestLink(dataDir, canonicalReader)
    await requestLink(dataDir, canonicalReader)
    const fourth = await requestLink(dataDir, canonicalReader)
    expect(fourth.recorded).toBe(false)
  })

  it("folds a second device into the account's own clippings", async () => {
    const dataDir = await temporaryDirectory()
    await react(dataDir, canonicalReader, "paper-canonical", "bookmark")
    await react(dataDir, secondReader, "paper-second", "bookmark")

    const first = await requestLink(dataDir, canonicalReader)
    await consume(dataDir, canonicalReader, first.token)
    const second = await requestLink(dataDir, secondReader)
    expect(await consume(dataDir, secondReader, second.token)).toEqual({
      email,
    })

    expect(await saved(dataDir, canonicalReader)).toEqual([
      "paper-canonical",
      "paper-second",
    ])
    // The claimed id stays an alias: still signed in, and pointing at the
    // account's reader.
    expect(await session(dataDir, secondReader)).toEqual({ email })
    expect(await canonicalReaderId(dataDir, secondReader)).toBe(canonicalReader)
    expect(await canonicalReaderId(dataDir, "reader-stranger-0003")).toBe(
      "reader-stranger-0003",
    )
  })

  it("keeps the newer reaction when both devices touched one paper", async () => {
    const dataDir = await temporaryDirectory()
    const first = await requestLink(dataDir, canonicalReader)
    await consume(dataDir, canonicalReader, first.token)
    // The canonical device files the paper after the second device dropped it,
    // so the newest write has to survive the merge.
    await react(dataDir, secondReader, "paper-shared", "bookmark")
    await react(dataDir, canonicalReader, "paper-shared", "bookmark")

    const second = await requestLink(dataDir, secondReader)
    await consume(dataDir, secondReader, second.token)

    expect(await saved(dataDir, canonicalReader)).toEqual(["paper-shared"])
    // Requests from the second device resolve to the account's reader, which is
    // where its clippings went; the request boundary does that resolution.
    expect(await canonicalReaderId(dataDir, secondReader)).toBe(canonicalReader)
    expect(await saved(dataDir, canonicalReader)).toEqual(["paper-shared"])
  })

  it("signs a reader in with the 6-digit code and spends the paired link", async () => {
    const dataDir = await temporaryDirectory()
    const { code, token } = await requestLink(dataDir, canonicalReader)

    expect(await consumeCode(dataDir, canonicalReader, code)).toEqual({ email })
    expect(await session(dataDir, canonicalReader)).toEqual({ email })
    // Spending the code consumes the same single-use row, so neither code nor link works again.
    expect(await consumeCode(dataDir, secondReader, code)).toBeNull()
    expect(await consume(dataDir, secondReader, token)).toBeNull()
  })

  it("invalidates the 6-digit code once the paired magic link is spent", async () => {
    const dataDir = await temporaryDirectory()
    const { code, token } = await requestLink(dataDir, canonicalReader)

    expect(await consume(dataDir, canonicalReader, token)).toEqual({ email })
    expect(await consumeCode(dataDir, secondReader, code)).toBeNull()
  })

  it("locks a 6-digit code after too many wrong guesses while keeping the link usable", async () => {
    const dataDir = await temporaryDirectory()
    const { code, token } = await requestLink(dataDir, canonicalReader)
    const wrong = code === "000000" ? "000001" : "000000"

    for (let attempt = 0; attempt < maxCodeAttempts; attempt += 1) {
      expect(await consumeCode(dataDir, canonicalReader, wrong)).toBeNull()
    }
    // Even the right code is rejected once the attempt ceiling is reached.
    expect(await consumeCode(dataDir, canonicalReader, code)).toBeNull()
    expect(await session(dataDir, canonicalReader)).toEqual({ email: null })

    // The 256-bit magic link from the same mail still works.
    expect(await consume(dataDir, canonicalReader, token)).toEqual({ email })
  })

  it("refuses a 6-digit code for the wrong email address or after expiry", async () => {
    const dataDir = await temporaryDirectory()
    const { code } = await requestLink(dataDir, canonicalReader)
    expect(
      await consumeCode(dataDir, canonicalReader, code, {
        email: "other@example.edu",
      }),
    )
      .toBeNull()

    const past = new Date(Date.now() - 2 * magicLinkTtlMs)
    const expired = await requestLink(dataDir, secondReader, { now: past })
    expect(await consumeCode(dataDir, secondReader, expired.code)).toBeNull()
  })
})

describe("account store contracts", () => {
  it("rejects a token that never existed", async () => {
    const store = makeAccountsRepository({
      query: async () => [],
    })
    expect(
      await store.consumeLink({
        tokenHash: tokenHash("nope"),
        readerId: canonicalReader,
        now: new Date(),
      }),
    )
      .toBeNull()
  })
})
