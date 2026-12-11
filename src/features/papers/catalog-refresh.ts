import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Fiber from "effect/Fiber"
import * as Layer from "effect/Layer"

/** Runtime-owned, single-flight catalog top-ups, never request-owned daemons. */
export class CatalogRefresh extends Context.Service<CatalogRefresh, {
  readonly start: (
    key: string,
    work: Effect.Effect<void>,
  ) => Effect.Effect<void>
  readonly drain: Effect.Effect<void>
}>()("@app/CatalogRefresh") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function*() {
      const scope = yield* Effect.scope
      const pending = new Map<string, Fiber.Fiber<void>>()
      return {
        start: (key: string, work: Effect.Effect<void>) =>
          Effect
            .suspend(() => {
              // Bound work across requests, not merely inside one request.
              if (pending.has(key) || pending.size >= 2) {
                return Effect.void
              }
              const finish = Effect.sync(() => {
                pending.delete(key)
              })
              const guarded = work.pipe(
                Effect.catchCause((cause) =>
                  Effect.logWarning("Catalog top-up failed", cause)
                ),
                Effect.ensuring(finish),
              )
              return Effect.forkIn(guarded, scope).pipe(Effect.map((fiber) => {
                pending.set(key, fiber)
              }))
            })
            .pipe(Effect.uninterruptible),
        // Tests and controlled shutdowns can await writes without sleep/polling.
        drain: Effect.suspend(() =>
          Effect.forEach(
            [...pending.values()],
            (fiber) => Fiber.join(fiber),
            { discard: true },
          )
        ),
      }
    }),
  )
}
