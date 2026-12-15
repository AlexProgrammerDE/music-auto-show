import { afterEach, describe, expect, mock } from "bun:test"

import { create } from "@bufbuild/protobuf"
import { Context, Effect, Layer } from "effect"
import { AtomRegistry } from "effect/reactivity"

import { LiveFrameSchema, type LiveFrame } from "@/gen/music_auto_show/v1/music_auto_show_pb"
import { latestLiveFrame, resetLiveFrameStore } from "@/lib/live-frame-store"
import { effectTest } from "@/tests/effect-test"
import { waitFor } from "@/tests/wait-for"

const streams = {
  watchLiveFrames: undefined as unknown,
}

class ShowApi extends Context.Service<ShowApi, typeof streams>()(
  "frontend/hooks/use-snapshot-stream.test/ShowApi",
) {}
await mock.module("@/lib/show-api", () => ({
  ShowApi,
  liveApi: streams,
  showApiLayer: Layer.succeed(ShowApi)(streams),
}))
const { liveFrameStreamAtom } = await import("@/hooks/use-snapshot-stream")

afterEach(resetLiveFrameStore)

describe("liveFrameStreamAtom", () => {
  effectTest("publishes live frames while mounted and interrupts the stream on unmount", () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make()
      const interrupted = { value: false }
      const frame = create(LiveFrameSchema, { capturedAtUnixMs: 1000n, sequence: 7n })
      streams.watchLiveFrames = (emit: (frame: LiveFrame) => void) =>
        Effect.sync(() => {
          emit(frame)
        }).pipe(
          Effect.andThen(Effect.never),
          Effect.onInterrupt(() =>
            Effect.sync(() => {
              interrupted.value = true
            }),
          ),
        )

      const unmount = registry.mount(liveFrameStreamAtom)
      yield* waitFor(() => {
        expect(latestLiveFrame()?.frame.sequence).toBe(7n)
      })
      expect(interrupted.value).toBe(false)

      unmount()
      yield* waitFor(() => {
        expect(interrupted.value).toBe(true)
      })
    }),
  )
})
