import { Effect, Fiber } from "effect"
import { TestClock } from "effect/testing"
import { describe, expect, it } from "vitest"

import { reconnectSnapshotStream } from "@/lib/snapshot-stream"

describe("reconnectSnapshotStream", () => {
  it("opens another stream after a graceful server restart", async () => {
    let connections = 0
    const program = Effect.gen(function* () {
      const fiber = yield* Effect.sync(() => {
        connections += 1
      }).pipe(reconnectSnapshotStream, Effect.forkChild)

      yield* TestClock.adjust("500 millis")
      yield* Fiber.interrupt(fiber)
    })

    await program.pipe(Effect.provide(TestClock.layer()), Effect.runPromise)

    expect(connections).toBe(3)
  })
})
