import { Atom } from "effect/reactivity"
import type * as Schema from "effect/Schema"

export interface TypedSerializable<A, I> {
  readonly [Atom.SerializableTypeId]: {
    readonly key: string
    readonly encode: (value: A) => I
    readonly decode: (value: I) => A
  }
}

type SerializableOptions<S> = {
  readonly key: string
  readonly schema: S
  /**
   * Keep a hydrated value instead of running the atom's effect on mount.
   * Without it the hydrated value is only shown until the effect answers.
   */
  readonly skipInitialRun?: boolean
}

export const serializable: {
  <R extends Atom.Atom<unknown>, S extends Schema.Schema<Atom.Type<R>>>(
    options: SerializableOptions<S>,
  ): (self: R) => R & TypedSerializable<Atom.Type<R>, Schema.Codec.Encoded<S>>
  <R extends Atom.Atom<unknown>, S extends Schema.Schema<Atom.Type<R>>>(
    self: R,
    options: SerializableOptions<S>,
  ): R & TypedSerializable<Atom.Type<R>, Schema.Codec.Encoded<S>>
} = Atom.serializable as typeof serializable

export interface DehydratedAtom {
  readonly "~@effect-atom/atom/DehydratedAtom": true
  readonly key: string
  readonly value: object
  readonly dehydratedAt: number
}

/**
 * Encodes a serializable atom value into a stable hydration payload.
 *
 * @param atom - The serializable atom definition that owns the value.
 * @param value - The current atom value to encode.
 * @param dehydratedAt - The timestamp supplied by the caller at the boundary.
 * @returns A DehydratedAtom payload suitable for server-to-client hydration.
 */
export const dehydrate = <A, I>(
  atom: Atom.Atom<A> & TypedSerializable<A, I>,
  value: A,
  dehydratedAt: number,
): DehydratedAtom => ({
  "~@effect-atom/atom/DehydratedAtom": true,
  key: atom[Atom.SerializableTypeId].key,
  value: atom[Atom.SerializableTypeId].encode(value) as object,
  dehydratedAt,
})
