import { CatalogRefresh } from "@/features/papers/catalog-refresh"
import * as Deferred from "effect/Deferred"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import { describe, expect, it } from "vitest"

describe("catalog refresh lifecycle", () => {
  it("outlives its launching request, coalesces a stream, and bounds work across requests", async () => {
    const writes: Array<string> = []
    await Effect.runPromise(
      Effect
        .gen(function*() {
          const refresh = yield* CatalogRefresh
          const release = yield* Deferred.make<void>()
          const started = yield* Deferred.make<void>()
          const work = (name: string) =>
            Deferred.succeed(started, undefined).pipe(
              Effect.andThen(Deferred.await(release)),
              Effect.map(() => {
                writes.push(name)
              }),
            )
          const request = yield* Effect.forkChild(
            refresh.start("AI", work("first")),
          )
          yield* Fiber.join(request)
          yield* Deferred.await(started)
          yield* refresh.start("AI", work("duplicate"))
          yield* refresh.start("Physics", work("second"))
          yield* refresh.start("Health", work("over-capacity"))
          expect(writes).toEqual([])
          yield* Deferred.succeed(release, undefined)
          yield* refresh.drain
          expect([...writes].sort()).toEqual(["first", "second"])
          yield* refresh.start(
            "AI",
            Effect.sync(() => {
              writes.push("next-page")
            }),
          )
          yield* refresh.drain
        })
        .pipe(Effect.provide(CatalogRefresh.layer)),
    )
    expect(writes).toContain("next-page")
  })

  it("interrupts unfinished top-ups when the runtime closes", async () => {
    let stopped = false
    await Effect.runPromise(
      Effect
        .gen(function*() {
          const refresh = yield* CatalogRefresh
          const started = yield* Deferred.make<void>()
          const release = yield* Deferred.make<void>()
          const onStop = Effect.sync(() => {
            stopped = true
          })
          const work = Deferred.succeed(started, undefined).pipe(
            Effect.andThen(Deferred.await(release)),
            Effect.ensuring(onStop),
          )
          yield* refresh.start("AI", work)
          yield* Deferred.await(started)
        })
        .pipe(Effect.provide(CatalogRefresh.layer)),
    )
    expect(stopped).toBe(true)
  })

  it("releases a failed stream slot so a later request can try it", async () => {
    let completed = false
    await Effect.runPromise(
      Effect
        .gen(function*() {
          const refresh = yield* CatalogRefresh
          yield* refresh.start(
            "AI",
            Effect.die(new Error("source unavailable")),
          )
          yield* refresh.drain
          yield* refresh.start(
            "AI",
            Effect.sync(() => {
              completed = true
            }),
          )
          yield* refresh.drain
        })
        .pipe(Effect.provide(CatalogRefresh.layer)),
    )
    expect(completed).toBe(true)
  })
})
