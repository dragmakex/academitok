// @vitest-environment node

import {
  mailBody,
  mailHtml,
  mailLogoUrl,
  mailSubject,
  makeMailer,
} from "@/lib/mailer"
import * as Effect from "effect/Effect"
import { describe, expect, it, vi } from "vitest"

describe("sign-in mail", () => {
  const baseUrl = "https://academitok.com"
  const token = "tok_abc123"
  const code = "042819"
  const url = `${baseUrl}/auth/verify?token=${token}`

  it("builds the logo URL on the requesting origin", () => {
    expect(mailLogoUrl("https://academitok.com/")).toBe(
      "https://academitok.com/icon-192.png",
    )
  })

  it("includes the 6-digit code, link and device wording in plain text without mentioning reading desk", () => {
    const text = mailBody(url, code)
    expect(text).toContain(code)
    expect(text).toContain(url)
    expect(text.toLowerCase()).toContain("device")
    expect(text.toLowerCase()).not.toContain("reading desk")
    expect(text.toLowerCase()).not.toContain("desk")
  })

  it("renders the logo at the top of the HTML email with the 6-digit code and link", () => {
    const html = mailHtml(url, code, baseUrl)
    const logoIndex = html.indexOf(`src="${baseUrl}/icon-192.png"`)
    const codeIndex = html.indexOf(code)
    const linkIndex = html.indexOf(`href="${url}"`)

    expect(logoIndex).toBeGreaterThan(-1)
    expect(codeIndex).toBeGreaterThan(logoIndex)
    expect(linkIndex).toBeGreaterThan(codeIndex)
    expect(html).toContain("alt=\"AcademiTok\"")
    expect(html.toLowerCase()).toContain("device")
    expect(html.toLowerCase()).not.toContain("reading desk")
    expect(html.toLowerCase()).not.toContain("desk")
  })

  it("posts both HTML and plain text to Resend when configured", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ id: "em_1" }), { status: 200 }),
    )
    const mailer = makeMailer({
      apiKey: "re_test_key",
      from: "AcademiTok <login@academitok.com>",
      fetchImpl,
    })

    await Effect.runPromise(
      mailer.sendMagicLink("reader@example.edu", token, code, baseUrl),
    )

    expect(fetchImpl).toHaveBeenCalledOnce()
    const [endpoint, init] = fetchImpl.mock.calls[0] ?? []
    expect(endpoint).toBe("https://api.resend.com/emails")
    expect(typeof init?.body).toBe("string")
    const payload = JSON.parse(
      typeof init?.body === "string" ? init.body : "{}",
    ) as Record<string, string>
    expect(payload.to).toBe("reader@example.edu")
    expect(payload.subject).toBe(mailSubject)
    expect(payload.text).toContain(code)
    expect(payload.text).toContain(url)
    expect(payload.html).toContain(`${baseUrl}/icon-192.png`)
    expect(payload.html).toContain(code)
    expect(payload.html).toContain(url)
  })
})
