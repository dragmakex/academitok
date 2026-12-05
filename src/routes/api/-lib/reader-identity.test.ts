// @vitest-environment node

import {
  claimReader,
  readerIdCookieName,
  readerIdFromCookieHeader,
} from "@/lib/reader-id"
import { describe, expect, it, vi } from "vitest"
import { withReaderCookie } from "./reader-identity"

const rpcRequest = (cookie?: string) =>
  new Request("https://academitok.example/api/rpc", {
    method: "POST",
    body: "{}",
    headers: cookie === undefined ? {} : { cookie },
  })

/** A handler that answers with the reader it was asked to act for. */
const echoReader = vi.fn((request: Request) =>
  Promise.resolve(
    new Response(
      readerIdFromCookieHeader(request.headers.get("cookie") ?? undefined),
      { status: 201, headers: { "x-handled": "yes" } },
    ),
  )
)

describe("reader cookie", () => {
  it("keeps the reader a cookie names and mints one for a browser without", () => {
    const known = claimReader(`${readerIdCookieName}=reader-0001`)
    const first = claimReader(undefined)
    const second = claimReader("theme=dark")

    expect(known).toEqual({ readerId: "reader-0001", minted: false })
    expect(first.minted).toBe(true)
    expect(readerIdFromCookieHeader(`${readerIdCookieName}=${first.readerId}`))
      .toBe(first.readerId)
    // Clearing the cookie is starting over: no two browsers share a mint.
    expect(second.readerId).not.toBe(first.readerId)
  })

  it("passes a request that carries a reader through untouched", async () => {
    const request = rpcRequest(`${readerIdCookieName}=reader-0001`)

    const response = await withReaderCookie(echoReader)(request)

    expect(echoReader).toHaveBeenLastCalledWith(request)
    expect(await response.text()).toBe("reader-0001")
    expect(response.headers.has("set-cookie")).toBe(false)
  })

  it("gives a cookie-less call a reader before it is handled, and the cookie after", async () => {
    const response = await withReaderCookie(echoReader)(rpcRequest())
    const actedAs = await response.text()
    const cookie = response.headers.get("set-cookie") ?? ""

    // The handler saw the same reader the browser is told to keep.
    expect(actedAs).toMatch(/^[A-Za-z0-9-]{8,64}$/)
    expect(cookie).toContain(`${readerIdCookieName}=${actedAs}`)
    expect(cookie).toContain("HttpOnly")
    expect(cookie).toContain("SameSite=Lax")
    // The handler's own answer is kept as it was.
    expect(response.status).toBe(201)
    expect(response.headers.get("x-handled")).toBe("yes")
  })

  it("replaces a malformed reader cookie and keeps the browser's other cookies", async () => {
    await withReaderCookie(echoReader)(
      rpcRequest(`theme=dark; ${readerIdCookieName}=<script>; consent=yes`),
    )
    const seen = echoReader.mock.lastCall?.[0].headers.get("cookie") ?? ""

    expect(seen).toContain("theme=dark")
    expect(seen).toContain("consent=yes")
    expect(seen).not.toContain("<script>")
    expect(readerIdFromCookieHeader(seen)).toMatch(/^[A-Za-z0-9-]{8,64}$/)
  })

  it("forwards the body of a call it re-addresses", async () => {
    const readBody = vi.fn(async (request: Request) =>
      new Response(await request.text())
    )

    const response = await withReaderCookie(readBody)(rpcRequest())

    expect(await response.text()).toBe("{}")
  })
})
