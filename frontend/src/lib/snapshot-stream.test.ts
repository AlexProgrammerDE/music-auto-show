import { describe, expect } from "bun:test"

import { Effect, Fiber } from "effect"
import { TestClock } from "effect/testing"

import { reconnectSnapshotStream } from "@/lib/snapshot-stream"
import { effectTest } from "@/tests/effect-test"

describe("reconnectSnapshotStream", () => {
  effectTest(
    "opens another stream after a graceful server restart",
    () =>
      Effect.gen(function* () {
        let connections = 0
        const fiber = yield* Effect.sync(() => {
          connections += 1
        }).pipe(reconnectSnapshotStream, Effect.forkChild)

        yield* TestClock.adjust("500 millis")
        yield* Fiber.interrupt(fiber)

        expect(connections).toBe(3)
      }),
    { testServices: true },
  )
})
