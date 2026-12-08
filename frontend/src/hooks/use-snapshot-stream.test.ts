import { create } from "@bufbuild/protobuf"
import { Effect } from "effect"
import { AtomRegistry } from "effect/reactivity"
import { afterEach, describe, expect, test, vi } from "vitest"

import { LiveFrameSchema, type LiveFrame } from "@/gen/music_auto_show/v1/music_auto_show_pb"
import { liveFrameStreamAtom } from "@/hooks/use-snapshot-stream"
import { latestLiveFrame, resetLiveFrameStore } from "@/lib/live-frame-store"

const streams = vi.hoisted(() => ({
  watchLiveFrames: undefined as unknown,
}))

vi.mock("@/lib/show-api", async () => {
  const { Context, Layer } = await import("effect")
  class ShowApi extends Context.Service<ShowApi, typeof streams>()(
    "frontend/hooks/use-snapshot-stream.test/ShowApi",
  ) {}
  return { ShowApi, liveApi: streams, showApiLayer: Layer.succeed(ShowApi)(streams) }
})

afterEach(resetLiveFrameStore)

describe("liveFrameStreamAtom", () => {
  test("publishes live frames while mounted and interrupts the stream on unmount", async () => {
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
    await vi.waitFor(() => {
      expect(latestLiveFrame()?.frame.sequence).toBe(7n)
    })
    expect(interrupted.value).toBe(false)

    unmount()
    await vi.waitFor(() => {
      expect(interrupted.value).toBe(true)
    })
  })
})
