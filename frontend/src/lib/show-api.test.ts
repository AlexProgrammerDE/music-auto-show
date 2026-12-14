import { Effect, Exit, Latch } from "effect"
import { afterAll, expect, test, vi } from "vitest"

const getConfig =
  vi.fn<
    (input: object, options: { signal: AbortSignal }) => Promise<{ config?: { name: string } }>
  >()
const watchSnapshots =
  vi.fn<(input: object, options: { signal: AbortSignal }) => AsyncIterable<object>>()
vi.mock("@connectrpc/connect", () => ({ createClient: () => ({ getConfig, watchSnapshots }) }))
vi.stubGlobal("location", { origin: "https://example.com" })
const { liveApi } = await import("./show-api")
afterAll(() => {
  vi.unstubAllGlobals()
})

test("each run starts a fresh request and extracts its payload", async () => {
  getConfig
    .mockResolvedValueOnce({ config: { name: "first" } })
    .mockResolvedValueOnce({ config: { name: "next" } })
  expect(await Effect.runPromise(liveApi.getConfig)).toStrictEqual({ name: "first" })
  expect(await Effect.runPromise(liveApi.getConfig)).toStrictEqual({ name: "next" })
  expect(getConfig.mock.calls[0]?.[1].signal).toBeInstanceOf(AbortSignal)
})

test("missing payloads and transport failures retain the operation name", async () => {
  getConfig.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("offline"))
  const failure = Effect.flip(liveApi.getConfig)
  expect(await Effect.runPromise(failure)).toMatchObject({
    _tag: "RpcFailure",
    operation: "GetConfig",
    message: "GetConfig returned an incomplete response",
  })
  expect(await Effect.runPromise(failure)).toMatchObject({
    _tag: "RpcFailure",
    operation: "GetConfig",
    message: "offline",
  })
})

test("interrupting a snapshot read aborts the transport before closing its iterator", async () => {
  const started = Latch.makeUnsafe()
  const closed = vi.fn<(aborted: boolean) => void>()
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
  const receive = vi.fn<(snapshot: unknown) => void>()
  const controller = new AbortController()
  const result = Effect.runPromiseExit(liveApi.watchSnapshots(receive), {
    signal: controller.signal,
  })
  await Effect.runPromise(started.await)
  controller.abort()
  expect(Exit.hasInterrupts(await result)).toBe(true)
  expect(receive).toHaveBeenCalledExactlyOnceWith({ name: "live" })
  expect(closed).toHaveBeenCalledExactlyOnceWith(true)
})

test("a failed snapshot read reports the RPC operation", async () => {
  watchSnapshots.mockImplementationOnce(() => ({
    [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(new Error("offline")) }),
  }))
  expect(
    await liveApi.watchSnapshots(vi.fn<() => void>()).pipe(Effect.flip, Effect.runPromise),
  ).toMatchObject({
    operation: "WatchSnapshots",
    message: "offline",
  })
})
