import { Duration, Effect, Schedule, Schema } from "effect"

// oxlint-disable-next-line unicorn/throw-new-error -- Schema.TaggedError is a factory for the base class.
class Pending extends Schema.TaggedError<Pending, { readonly brand: unique symbol }>()("Pending", {
  cause: Schema.Unknown,
}) {}

/**
 * Retries an assertion every 10 ms until it passes or `timeout` has passed. When time runs
 * out, the test fails with the assertion's last error.
 */
export const waitFor = (assertion: () => void, timeout: Duration.Input = Duration.seconds(1)) =>
  Effect.try({ try: assertion, catch: (cause) => Pending.make({ cause }) }).pipe(
    Effect.retry(Schedule.spaced("10 millis").pipe(Schedule.upTo({ duration: timeout }))),
    Effect.catchTag("Pending", ({ cause }) => Effect.die(cause)),
  )
