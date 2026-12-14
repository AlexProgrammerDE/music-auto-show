import { Effect } from "effect"
import { afterAll, expect, test, vi } from "vitest"

const getConfig =
  vi.fn<
    (input: object, options: { signal: AbortSignal }) => Promise<{ config?: { name: string } }>
  >()
vi.mock("@connectrpc/connect", () => ({ createClient: () => ({ getConfig }) }))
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
