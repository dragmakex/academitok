import { ApiClient } from "@/api/api-client"
import { RateLimited } from "@/api/rate-limit-schema"
import { rateLimits } from "@/lib/rate-limit"
import { expect, it } from "@effect/vitest"
import * as Array from "effect/Array"
import * as Clock from "effect/Clock"
import * as ConfigProvider from "effect/ConfigProvider"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Exit from "effect/Exit"
import { FetchHttpClient, HttpRouter } from "effect/http"
import * as Layer from "effect/Layer"
import { RpcClient, RpcSerialization } from "effect/rpc"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  AllRoutes,
  createRpcLoggerHandler,
  HealthRoute,
  Route,
  RpcLogger,
  RpcLoggerLive,
  RpcRouter,
  serverRuntime,
  ServerRuntimeLive,
} from "./$.ts"

/**
 * Tests for the API router module.
 *
 * This module contains layer definitions and router setup for the API.
 * We test the exported functions and verify the layers are correctly constructed.
 */

it.effect("createRpcLoggerHandler - returns success exit on success", () =>
  Effect.gen(function*() {
    const successEffect = Effect.succeed("test-result")
    const result = yield* createRpcLoggerHandler({
      effect: successEffect,
      rpc: { _tag: "test_rpc" },
      client: { id: "test-client-123" },
    })

    expect(Exit.isSuccess(result)).toBe(true)
    if (Exit.isSuccess(result)) {
      expect(result.value).toBe("test-result")
    }
  }))

it.effect("createRpcLoggerHandler - returns failure exit on failure", () =>
  Effect.gen(function*() {
    const failureEffect = Effect.fail("test-error" as const)
    const result = yield* createRpcLoggerHandler({
      effect: failureEffect,
      rpc: { _tag: "failing_rpc" },
      client: { id: "test-client-456" },
    })

    expect(Exit.isFailure(result)).toBe(true)
  }))

it.effect("RpcLogger - is defined", () =>
  Effect.sync(() => {
    expect(RpcLogger).toBeDefined()
  }))

it.effect("RpcLoggerLive - layer is defined", () =>
  Effect.sync(() => {
    expect(RpcLoggerLive).toBeDefined()
  }))

it.effect("RpcRouter - layer is defined", () =>
  Effect.sync(() => {
    expect(RpcRouter).toBeDefined()
  }))

it.effect("HealthRoute - layer is defined", () =>
  Effect.sync(() => {
    expect(HealthRoute).toBeDefined()
  }))

it.effect("AllRoutes - layer is defined", () =>
  Effect.sync(() => {
    expect(AllRoutes).toBeDefined()
  }))

it.effect("Route - is defined with handlers", () =>
  Effect.sync(() => {
    expect(Route).toBeDefined()
  }))

it.effect("serverRuntime - is defined", () =>
  Effect.sync(() => {
    expect(serverRuntime).toBeDefined()
  }))

it.effect("ServerRuntimeLive - is defined", () =>
  Effect.sync(() => {
    expect(ServerRuntimeLive).toBeDefined()
  }))

it("does not expose the removed /api/sentry-test route", async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "academitok-routes-"))
  const app = HttpRouter.toWebHandler(
    AllRoutes.pipe(
      Layer.provide(
        ConfigProvider.layer(
          ConfigProvider.fromEnv({
            env: { PGLITE_READER_STATE_DIR: dataDir },
          }),
        ),
      ),
    ),
  )

  try {
    const health = await app.handler(new Request("http://localhost/api/health"))
    expect(health.status).toBe(200)
    expect(await health.text()).toBe("OK")

    const ready = await app.handler(new Request("http://localhost/api/ready"))
    expect(ready.status).toBe(200)
    expect(await ready.text()).toBe("OK")

    const getSentry = await app.handler(
      new Request("http://localhost/api/sentry-test"),
    )
    expect(getSentry.status).toBe(404)

    const postSentry = await app.handler(
      new Request("http://localhost/api/sentry-test", { method: "POST" }),
    )
    expect(postSentry.status).toBe(404)
  } finally {
    await app.dispose()
    await rm(dataDir, { recursive: true, force: true })
  }
})

/** Addresses from the documentation ranges, as the proxy would forward them. */
const alice = "203.0.113.7"
const bob = "198.51.100.2"

/** Sign-in input the server answers without a mail or a database write. */
const unmailable = { email: "not an address", origin: "http://localhost" }

const systemClock = Context.get(Context.empty(), Clock.Clock)

/**
 * Boots every API route on a temporary database, with the request ceiling
 * reading a clock the test moves by hand.
 * @returns The web handler, the clock's hand, and the teardown.
 */
const bootApi = async () => {
  const dataDir = await mkdtemp(join(tmpdir(), "academitok-ceiling-"))
  const time = { now: 1_750_000_000_000 }
  const millis = () => time.now
  const nanos = () => BigInt(time.now) * BigInt(1_000_000)
  const clock: Clock.Clock = {
    currentTimeMillisUnsafe: millis,
    currentTimeMillis: Effect.sync(millis),
    currentTimeNanosUnsafe: nanos,
    currentTimeNanos: Effect.sync(nanos),
    // Only the wall clock is the test's; waiting and durations stay real.
    monotonicTimeNanosUnsafe: () => systemClock.monotonicTimeNanosUnsafe(),
    monotonicTimeNanos: systemClock.monotonicTimeNanos,
    sleep: (duration) => systemClock.sleep(duration),
  }
  const app = HttpRouter.toWebHandler(
    AllRoutes.pipe(
      Layer.provide(Layer.succeed(Clock.Clock, clock)),
      Layer.provide(
        ConfigProvider.layer(
          ConfigProvider.fromEnv({
            env: { PGLITE_READER_STATE_DIR: dataDir },
          }),
        ),
      ),
    ),
    // Hundreds of requests a test: the access log would bury the report.
    { disableLogger: true },
  )
  const handler = (request: Request) => app.handler(request)

  return {
    time,
    handler,
    /**
     * Fetches a plain HTTP route as the proxy would pass the request on.
     * @param path - Route path and search.
     * @param forwardedFor - `X-Forwarded-For` value; none when omitted.
     * @returns The route's response.
     */
    get: (path: string, forwardedFor?: string) =>
      handler(
        new Request(`http://localhost${path}`, {
          headers: forwardedFor === undefined
            ? {}
            : { "x-forwarded-for": forwardedFor },
        }),
      ),
    dispose: async () => {
      await app.dispose()
      await rm(dataDir, { recursive: true, force: true })
    },
  }
}

/**
 * The app's own RPC client, calling a booted API in-process the way a browser
 * behind the proxy would.
 * @param handler - Web handler of the booted API.
 * @param forwardedFor - Address the proxy vouches for; none when omitted.
 * @returns Layer providing `ApiClient`.
 */
const browserAt = (
  handler: (request: Request) => Promise<Response>,
  forwardedFor?: string,
) =>
  Layer.effect(ApiClient, ApiClient.make).pipe(
    Layer.provide(
      RpcClient.layerProtocolHttp({ url: "http://localhost/api/rpc" }),
    ),
    Layer.provide([RpcSerialization.layerNdjson, FetchHttpClient.layer]),
    Layer.provide(
      Layer.succeed(FetchHttpClient.Fetch, (input, init) => {
        const request = new Request(input, init)
        if (forwardedFor !== undefined) {
          request.headers.set("x-forwarded-for", forwardedFor)
        }
        return handler(request)
      }),
    ),
  )

/**
 * Statuses of a run of identical requests.
 * @param times - How many requests to send, one after another.
 * @param send - Sends one request.
 * @returns The distinct statuses answered.
 */
const statusesOf = async (
  times: number,
  send: () => Promise<Response>,
): Promise<ReadonlyArray<number>> => {
  const statuses = new Set<number>()
  for (let sent = 0; sent < times; sent += 1) {
    statuses.add((await send()).status)
  }
  return [...statuses]
}

/** The cheapest limited call: who the reader is signed in as. */
const session = ApiClient.use(({ rpc }) => rpc.auth_session())

/** A sign-in request the server answers without sending a mail. */
const requestSignIn = ApiClient.use(({ rpc }) =>
  rpc.auth_requestSignIn({ input: unmailable })
)

/**
 * A run of session calls through one client, one after another.
 * @param times - How many calls to make.
 * @returns Every answer, in order; fails on the first refusal.
 */
const sessions = (times: number) =>
  Effect.all(Array.makeBy(times, () => session))

/**
 * What a run of admitted session calls answers a reader with no account.
 * @param times - How many calls were made.
 * @returns One signed-out session per call.
 */
const signedOut = (times: number) =>
  Array.makeBy(times, () => ({ email: null }))

it(
  "refuses a client that has spent its calls, on every procedure and no probe",
  {
    timeout: 30_000,
  },
  async () => {
    const api = await bootApi()
    const { calls } = rateLimits
    const asAlice = Effect.provide(browserAt(api.handler, alice))

    try {
      // Inside the budget nothing is refused.
      expect(await Effect.runPromise(sessions(calls.capacity).pipe(asAlice)))
        .toEqual(signedOut(calls.capacity))

      const refusal = await Effect.runPromise(
        Effect.flip(session).pipe(asAlice),
      )
      expect(refusal).toBeInstanceOf(RateLimited)
      expect(refusal).toMatchObject({ retryAfterSeconds: 1 })

      // The same budget covers every procedure: the wait is the call
      // budget's second, not the sign-in budget's six minutes.
      const other = await Effect.runPromise(
        Effect.flip(requestSignIn).pipe(asAlice),
      )
      expect(other).toBeInstanceOf(RateLimited)
      expect(other).toMatchObject({ retryAfterSeconds: 1 })

      // Neither a forged list nor a header inside the RPC message buys a new key.
      expect(
        await Effect.runPromise(
          Effect.flip(session).pipe(
            Effect.provide(browserAt(api.handler, `${bob}, ${alice}`)),
          ),
        ),
      )
        .toBeInstanceOf(RateLimited)
      const forged = await Effect.runPromise(
        Effect.flip(session).pipe(
          RpcClient.withHeaders({ "x-forwarded-for": bob }),
          asAlice,
        ),
      )
      expect(forged).toBeInstanceOf(RateLimited)

      // Another client's budget is untouched, and so are the probes.
      expect(
        await Effect.runPromise(
          session.pipe(Effect.provide(browserAt(api.handler, bob))),
        ),
      )
        .toEqual({ email: null })
      expect((await api.get("/api/health", alice)).status).toBe(200)
      expect((await api.get("/api/ready", alice)).status).toBe(200)

      // One token comes back after a 240th of a minute, and not before.
      const tokenMs = calls.intervalMs / calls.capacity
      api.time.now += tokenMs - 1
      expect(await Effect.runPromise(Effect.flip(session).pipe(asAlice)))
        .toBeInstanceOf(RateLimited)
      api.time.now += 1
      expect(await Effect.runPromise(session.pipe(asAlice)))
        .toEqual({ email: null })
      expect(await Effect.runPromise(Effect.flip(session).pipe(asAlice)))
        .toBeInstanceOf(RateLimited)
    } finally {
      await api.dispose()
    }
  },
)

it("runs out of sign-in requests long before it runs out of calls", {
  timeout: 30_000,
}, async () => {
  const api = await bootApi()
  const { signIn } = rateLimits
  const asAlice = Effect.provide(browserAt(api.handler, alice))

  try {
    for (let asked = 0; asked < signIn.capacity; asked += 1) {
      expect(await Effect.runPromise(requestSignIn.pipe(asAlice)))
        .toEqual({ sent: false })
    }

    const refusal = await Effect.runPromise(
      Effect.flip(requestSignIn).pipe(asAlice),
    )
    expect(refusal).toBeInstanceOf(RateLimited)
    expect(refusal).toMatchObject({ retryAfterSeconds: 360 })

    // Every other call is still hers to make, and another client may sign in.
    expect(await Effect.runPromise(session.pipe(asAlice)))
      .toEqual({ email: null })
    expect(
      await Effect.runPromise(
        requestSignIn.pipe(Effect.provide(browserAt(api.handler, bob))),
      ),
    )
      .toEqual({ sent: false })

    // A tenth of an hour later one request has come back.
    api.time.now += signIn.intervalMs / signIn.capacity
    expect(await Effect.runPromise(requestSignIn.pipe(asAlice)))
      .toEqual({ sent: false })
    expect(await Effect.runPromise(Effect.flip(requestSignIn).pipe(asAlice)))
      .toBeInstanceOf(RateLimited)
  } finally {
    await api.dispose()
  }
})

it("counts callers no proxy vouches for as one client, and never the probes", {
  timeout: 30_000,
}, async () => {
  const api = await bootApi()
  const { calls } = rateLimits

  try {
    // Probes are free: more of them than the budget holds spend none of it.
    expect(
      await statusesOf(calls.capacity + 10, () => api.get("/api/health")),
    )
      .toEqual([200])
    expect(await statusesOf(calls.capacity + 10, () => api.get("/api/ready")))
      .toEqual([200])

    const unvouched = Effect.provide(browserAt(api.handler))
    expect(await Effect.runPromise(sessions(calls.capacity).pipe(unvouched)))
      .toEqual(signedOut(calls.capacity))

    // The budget is spent for everyone without a forwarded address, on
    // every procedure.
    expect(await Effect.runPromise(Effect.flip(session).pipe(unvouched)))
      .toBeInstanceOf(RateLimited)
    expect(await Effect.runPromise(Effect.flip(requestSignIn).pipe(unvouched)))
      .toBeInstanceOf(RateLimited)

    // A client the proxy names has its own, and the probes still answer.
    expect(
      await Effect.runPromise(
        session.pipe(Effect.provide(browserAt(api.handler, alice))),
      ),
    )
      .toEqual({ email: null })
    expect((await api.get("/api/health")).status).toBe(200)
    expect((await api.get("/api/ready")).status).toBe(200)
  } finally {
    await api.dispose()
  }
})
