/**
 * Sign-in mail delivery (SPEC §17.5). Production posts to Resend over plain
 * `fetch`, so the feature adds no dependency; without a key the code and link
 * are logged to the server console, which is all a local run needs.
 */

import { signInUrl } from "@/lib/magic-link"
import * as Effect from "effect/Effect"

const resendEndpoint = "https://api.resend.com/emails"

/** Subject line of the sign-in mail. */
export const mailSubject = "Your AcademiTok sign-in code"

const escapeHtml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#39;")

/**
 * Absolute URL of the AcademiTok logo embedded at the top of sign-in emails.
 * @param baseUrl - Origin the sign-in request arrived on.
 * @returns Absolute URL to the PNG brand mark.
 */
export const mailLogoUrl = (baseUrl: string): string =>
  `${baseUrl.replace(/\/+$/, "")}/icon-192.png`

/**
 * Plain-text body of the sign-in mail.
 * @param url - Absolute sign-in URL.
 * @param code - Six-digit numeric sign-in code.
 * @returns Mail body.
 */
export const mailBody = (url: string, code: string): string =>
  [
    "Enter this 6-digit code on your device to sign in to AcademiTok:",
    "",
    code,
    "",
    "Or open this link on your device instead:",
    "",
    url,
    "",
    "The code and link work once and expire in 15 minutes.",
    "If you did not ask to sign in, ignore this mail. Nothing changes.",
  ]
    .join("\n")

/**
 * HTML body of the sign-in mail, printed in AcademiTok's ink-on-white
 * newspaper style with the logo at the top, the 6-digit code and the link.
 * @param url - Absolute sign-in URL.
 * @param code - Six-digit numeric sign-in code.
 * @param baseUrl - Origin used to resolve the hosted logo image.
 * @returns HTML document string for Resend.
 */
export const mailHtml = (
  url: string,
  code: string,
  baseUrl: string,
): string => {
  const safeUrl = escapeHtml(url)
  const safeCode = escapeHtml(code)
  const safeLogo = escapeHtml(mailLogoUrl(baseUrl))
  const serif = "'Times New Roman', Times, Georgia, serif"
  const mono =
    "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"

  return [
    "<!doctype html>",
    "<html lang=\"en\">",
    "<head>",
    "<meta charset=\"utf-8\">",
    "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">",
    `<title>${escapeHtml(mailSubject)}</title>`,
    "</head>",
    `<body style="margin:0;padding:24px 16px;background-color:#ffffff;color:#0b0b0b;font-family:${serif};">`,
    "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"max-width:520px;margin:0 auto;border:2px solid #0b0b0b;background-color:#ffffff;\">",
    "<tr>",
    "<td style=\"padding:24px 28px 18px 28px;border-bottom:2px solid #0b0b0b;text-align:center;\">",
    `<img src="${safeLogo}" alt="AcademiTok" width="48" height="48" style="display:block;margin:0 auto 10px auto;border:0;width:48px;height:48px;">`,
    `<div style="font-family:${serif};font-size:26px;font-weight:700;line-height:1.1;letter-spacing:-0.02em;color:#0b0b0b;">AcademiTok</div>`,
    "</td>",
    "</tr>",
    "<tr>",
    "<td style=\"padding:24px 28px;\">",
    `<p style="margin:0 0 16px 0;font-family:${serif};font-size:16px;line-height:1.5;color:#0b0b0b;">Enter this 6-digit code on your device to sign in, or open the link below:</p>`,
    `<div style="margin:0 0 20px 0;padding:16px 12px;border:2px solid #0b0b0b;text-align:center;font-family:${mono};font-size:32px;font-weight:700;letter-spacing:0.28em;color:#0b0b0b;">${safeCode}</div>`,
    "<table role=\"presentation\" width=\"100%\" cellpadding=\"0\" cellspacing=\"0\" style=\"margin:0 0 18px 0;\">",
    "<tr>",
    "<td align=\"center\">",
    `<a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background-color:#0b0b0b;color:#ffffff;text-decoration:none;font-family:${serif};font-size:13px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;">Sign in on this device</a>`,
    "</td>",
    "</tr>",
    "</table>",
    `<p style="margin:0 0 18px 0;font-family:${serif};font-size:13px;line-height:1.45;color:#4f4f4f;word-break:break-all;">Or open this link on your device:<br><a href="${safeUrl}" style="color:#0b0b0b;">${safeUrl}</a></p>`,
    `<p style="margin:0;padding-top:14px;border-top:1px solid #6b6b6b;font-family:${serif};font-size:13px;line-height:1.45;color:#4f4f4f;">The code and link work once and expire in 15 minutes. If you did not ask to sign in, ignore this mail. Nothing changes.</p>`,
    "</td>",
    "</tr>",
    "</table>",
    "</body>",
    "</html>",
  ]
    .join("")
}

export type MailerConfig = {
  readonly apiKey: string | undefined
  readonly from: string | undefined
  readonly fetchImpl: typeof fetch
}

export interface Mailer {
  /**
   * Sends the sign-in code and link.
   * @param to - Address that asked to sign in.
   * @param token - Plaintext link token.
   * @param code - Six-digit numeric sign-in code.
   * @param baseUrl - Origin the request arrived on.
   * @returns Delivery effect; a non-2xx answer fails.
   */
  readonly sendMagicLink: (
    to: string,
    token: string,
    code: string,
    baseUrl: string,
  ) => Effect.Effect<void, Error>
}

/**
 * Resolves mail configuration from the environment.
 * @param env - Environment to read.
 * @returns Mailer configuration.
 */
export const mailerConfigFromEnv = (
  env: Record<string, string | undefined>,
): MailerConfig => ({
  apiKey: env.RESEND_API_KEY,
  from: env.MAIL_FROM,
  fetchImpl: fetch,
})

/**
 * Builds the mailer for one configuration.
 * @param config - Provider key, sender and fetch implementation.
 * @returns The mailer.
 */
export const makeMailer = (config: MailerConfig): Mailer => ({
  sendMagicLink: (to, token, code, baseUrl) => {
    const url = signInUrl(baseUrl, token)
    if (config.apiKey === undefined || config.from === undefined) {
      return Effect.logInfo(`sign-in for ${to}: code ${code}, link ${url}`)
    }
    return Effect.tryPromise({
      try: async () => {
        const response = await config.fetchImpl(resendEndpoint, {
          method: "POST",
          headers: {
            authorization: `Bearer ${config.apiKey}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            from: config.from,
            to,
            subject: mailSubject,
            text: mailBody(url, code),
            html: mailHtml(url, code, baseUrl),
          }),
        })
        if (!response.ok) {
          throw new Error(`mail provider answered ${response.status}`)
        }
      },
      catch: (cause) =>
        cause instanceof Error ? cause : new Error(String(cause)),
    })
  },
})

/**
 * Mailer for the process environment.
 * @returns The mailer.
 */
export const MailerLive: Mailer = makeMailer(mailerConfigFromEnv(process.env))
