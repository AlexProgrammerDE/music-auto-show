import { afterAll, expect, mock } from "bun:test"

import { Effect, Exit, Fiber, Latch } from "effect"

import { effectTest } from "@/tests/effect-test"

const getConfig =
  mock<
    (input: object, options: { signal: AbortSignal }) => Promise<{ config?: { name: string } }>
  >()
const watchSnapshots =
  mock<(input: object, options: { signal: AbortSignal }) => AsyncIterable<object>>()
const connect = await import("@connectrpc/connect")
await mock.module("@connectrpc/connect", () => ({
  ...connect,
  createClient: () => ({ getConfig, watchSnapshots }),
}))
const location = Object.getOwnPropertyDescriptor(globalThis, "location")
Object.defineProperty(globalThis, "location", {
  configurable: true,
  value: { origin: "https://example.com" },
})
const { liveApi } = await import("./show-api")
afterAll(() => {
  if (location === undefined) Reflect.deleteProperty(globalThis, "location")
  else Object.defineProperty(globalThis, "location", location)
})

effectTest("each run starts a fresh request and extracts its payload", () =>
  Effect.gen(function* () {
    getConfig
      .mockResolvedValueOnce({ config: { name: "first" } })
      .mockResolvedValueOnce({ config: { name: "next" } })
    // The mocked client returns plain objects instead of protobuf messages.
    const first: unknown = yield* liveApi.getConfig
    const next: unknown = yield* liveApi.getConfig
    expect(first).toStrictEqual({ name: "first" })
    expect(next).toStrictEqual({ name: "next" })
    expect(getConfig.mock.calls[0]?.[1].signal).toBeInstanceOf(AbortSignal)
  }),
)

effectTest("missing payloads and transport failures retain the operation name", () =>
  Effect.gen(function* () {
    getConfig.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("offline"))
    const failure = Effect.flip(liveApi.getConfig)
    const incomplete = yield* failure
    const offline = yield* failure
    expect(incomplete).toMatchObject({
      _tag: "RpcFailure",
      operation: "GetConfig",
      message: "GetConfig returned an incomplete response",
    })
    expect(offline).toMatchObject({
      _tag: "RpcFailure",
      operation: "GetConfig",
      message: "offline",
    })
  }),
)

effectTest("interrupting a snapshot read aborts the transport before closing its iterator", () =>
  Effect.gen(function* () {
    const started = yield* Latch.make()
    const closed = mock<(aborted: boolean) => void>()
    watchSnapshots.mockImplementationOnce((_, { signal }) => ({
      async *[Symbol.asyncIterator]() {
        try {
          yield {}
          yield { snapshot: { name: "live" } }
          started.openUnsafe()
          await new Promise<void>((resolve) => {
            signal.addEventListener(
              "abort",
              () => {
                resolve()
              },
              { once: true },
            )
          })
        } finally {
          closed(signal.aborted)
        }
      },
    }))
    const receive = mock<(snapshot: unknown) => void>()
    const fiber = yield* Effect.forkChild(liveApi.watchSnapshots(receive))
    yield* started.await
    const exit = yield* Fiber.interrupt(fiber).pipe(Effect.andThen(Fiber.await(fiber)))
    expect(Exit.hasInterrupts(exit)).toBe(true)
    expect(receive).toHaveBeenCalledTimes(1)
    expect(receive).toHaveBeenCalledWith({ name: "live" })
    expect(closed).toHaveBeenCalledTimes(1)
    expect(closed).toHaveBeenCalledWith(true)
  }),
)

effectTest("a failed snapshot read reports the RPC operation", () =>
  Effect.gen(function* () {
    watchSnapshots.mockImplementationOnce(() => ({
      [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(new Error("offline")) }),
    }))
    const failure = yield* Effect.flip(liveApi.watchSnapshots(mock<() => void>()))
    expect(failure).toMatchObject({
      operation: "WatchSnapshots",
      message: "offline",
    })
  }),
)
