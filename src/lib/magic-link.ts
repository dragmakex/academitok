/**
 * Sign-in credentials (SPEC §17.5): each sign-in mail carries both a magic
 * link token and a 6-digit code. Plaintext secrets leave the server once,
 * inside the mail, and only their SHA-256 digests are stored, so a database
 * read never yields a usable link or code.
 */

import { createHash, randomBytes, randomInt } from "node:crypto"

/** Lifetime of a sign-in link and its 6-digit code. */
export const magicLinkTtlMs = 15 * 60 * 1_000

/** Links one address may request per hour before further requests are dropped. */
export const maxLinksPerHour = 3

/** Number of digits in a sign-in code. */
export const signInCodeLength = 6

/** Failed code guesses allowed against one issued sign-in code. */
export const maxCodeAttempts = 5

/** Entropy per token, in bytes. */
const tokenBytes = 32

/** Where a requested link points; the route consumes the token. */
export const verifyPath = "/auth/verify"

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const codePattern = /^\d{6}$/

/**
 * Fresh plaintext token for one sign-in link.
 * @returns URL-safe random token.
 */
export const newLinkToken = (): string =>
  randomBytes(tokenBytes).toString("base64url")

/**
 * Fresh random 6-digit numeric sign-in code.
 * @returns Zero-padded 6-digit string.
 */
export const newSignInCode = (): string =>
  randomInt(0, 10 ** signInCodeLength)
    .toString()
    .padStart(signInCodeLength, "0")

/**
 * Digest stored instead of the plaintext token.
 * @param token - Plaintext token from the link.
 * @returns Hex SHA-256 digest.
 */
export const tokenHash = (token: string): string =>
  createHash("sha256").update(token).digest("hex")

/**
 * Digest stored instead of the plaintext 6-digit code, bound to the address
 * it was mailed to.
 * @param email - Normalised email address.
 * @param code - Normalised 6-digit code.
 * @returns Hex SHA-256 digest.
 */
export const codeHash = (email: string, code: string): string =>
  createHash("sha256").update(`${email}:${code}`).digest("hex")

/**
 * Canonical form of a typed 6-digit sign-in code, or null when malformed.
 * @param raw - Code as typed or pasted by the reader.
 * @returns Six ASCII digits, or null when invalid.
 */
export const normaliseSignInCode = (raw: string): string | null => {
  const digits = raw.replaceAll(/[\s-]+/g, "")
  return codePattern.test(digits) ? digits : null
}

/**
 * Canonical form of an address, or null when it is not one.
 * @param raw - Address as typed by the reader.
 * @returns Trimmed lowercase address, or null when malformed.
 */
export const normaliseEmail = (raw: string): string | null => {
  const email = raw.trim().toLowerCase()
  return email.length <= 254 && emailPattern.test(email) ? email : null
}

/**
 * Absolute sign-in URL carried by the mail.
 * @param baseUrl - Origin the request arrived on.
 * @param token - Plaintext token.
 * @returns Absolute URL to the verify route.
 */
export const signInUrl = (baseUrl: string, token: string): string =>
  `${baseUrl.replace(/\/+$/, "")}${verifyPath}?token=${
    encodeURIComponent(token)
  }`

/**
 * Whether a stored token can still sign a reader in.
 * @param stored - Stored expiry and consumption instant.
 * @param stored.expiresAt - Instant the link stops working.
 * @param stored.consumedAt - Instant the link was used, or null.
 * @param now - Current time.
 * @returns True while the token is unused and unexpired.
 */
export const isTokenLive = (
  stored: { readonly expiresAt: Date; readonly consumedAt: Date | null },
  now: Date,
): boolean =>
  stored.consumedAt === null && stored.expiresAt.getTime() > now.getTime()
