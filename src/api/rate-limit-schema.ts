/**
 * Request-ceiling contract (SPEC §9): the refusal a client meets once it has
 * spent its budget of calls.
 */

import * as Schema from "effect/Schema"

/**
 * A call refused because its client has asked too much, too fast. Nothing is
 * broken and nothing was done: the same call is admitted once
 * `retryAfterSeconds` have passed.
 */
export class RateLimited extends Schema.TaggedError<RateLimited>()(
  "RateLimited",
  {
    retryAfterSeconds: Schema.Number,
  },
) {}
