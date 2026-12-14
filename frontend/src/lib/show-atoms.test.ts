import { afterEach, describe, expect, mock, setSystemTime, test } from "bun:test"

import { create } from "@bufbuild/protobuf"
import { Context, Effect, Layer, Option, Record as EffectRecord } from "effect"
import { AsyncResult, AtomRegistry } from "effect/reactivity"

import {
  CommandResultSchema,
  ShowCommand,
  ShowConfigSchema,
  ShowSnapshotSchema,
  type ShowSnapshot,
} from "@/gen/music_auto_show/v1/music_auto_show_pb"
import { effectTest } from "@/tests/effect-test"
import { waitFor } from "@/tests/wait-for"

const api: Record<string, unknown> = {}

class ShowApi extends Context.Service<ShowApi, typeof api>()(
  "frontend/lib/show-atoms.test/ShowApi",
) {}
await mock.module("@/lib/show-api", () => ({ ShowApi, showApiLayer: Layer.succeed(ShowApi)(api) }))
const { configAtom, controlShowAtom, loadAtoms, newFixtureIdAtom, snapshotAtom, updateConfigAtom } =
  await import("@/lib/show-atoms")

const registries: AtomRegistry.AtomRegistry[] = []

function makeRegistry() {
  const registry = AtomRegistry.make()
  registries.push(registry)
  return registry
}

afterEach(() => {
  for (const registry of registries.splice(0)) registry.dispose()
  for (const key of EffectRecord.keys(api)) Reflect.deleteProperty(api, key)
  setSystemTime()
})

function counted<A>(value: () => A) {
  const calls = { count: 0 }
  const effect = Effect.sync(() => {
    calls.count += 1
    return value()
  })
  return { calls, effect }
}

function snapshot(sequence: bigint) {
  return create(ShowSnapshotSchema, { sequence })
}

function config(name: string) {
  return create(ShowConfigSchema, { name })
}

function successValue<A, E>(result: AsyncResult.AsyncResult<A, E>) {
  return AsyncResult.isSuccess(result) ? result.value : undefined
}

describe("snapshotAtom", () => {
  test("shows streamed snapshots and stops the stream on dispose", async () => {
    const fetched = counted(() => snapshot(1n))
    const interrupted = { value: false }
    api["getSnapshot"] = fetched.effect
    api["watchSnapshots"] = (emit: (snapshot: ShowSnapshot) => void) =>
      Effect.sleep(10).pipe(
        Effect.andThen(
          Effect.sync(() => {
            emit(snapshot(2n))
          }),
        ),
        Effect.andThen(Effect.never),
        Effect.onInterrupt(() =>
          Effect.sync(() => {
            interrupted.value = true
          }),
        ),
      )
    const registry = AtomRegistry.make()

    registry.mount(snapshotAtom)
    await waitFor(() => {
      expect(successValue(registry.get(snapshotAtom))?.sequence).toBe(2n)
    })
    expect(fetched.calls.count).toBe(1)

    registry.dispose()
    await waitFor(() => {
      expect(interrupted.value).toBe(true)
    })
  })

  test("fetches again when a mutation invalidates the snapshot", async () => {
    const fetched = counted(() => snapshot(1n))
    api["getSnapshot"] = fetched.effect
    api["watchSnapshots"] = () => Effect.never
    api["controlShow"] = () => Effect.succeed(create(CommandResultSchema, { success: true }))
    const registry = makeRegistry()
    registry.mount(snapshotAtom)
    registry.mount(controlShowAtom)
    await waitFor(() => {
      expect(fetched.calls.count).toBe(1)
    })

    registry.set(controlShowAtom, ShowCommand.START)

    await waitFor(() => {
      expect(fetched.calls.count).toBe(2)
    })
  })

  test("fetches again when the snapshot stream dies", async () => {
    const fetched = counted(() => snapshot(1n))
    api["getSnapshot"] = fetched.effect
    api["watchSnapshots"] = () => Effect.die(new Error("stream broke"))
    const registry = makeRegistry()

    registry.mount(snapshotAtom)

    await waitFor(() => {
      expect(fetched.calls.count).toBe(2)
    })
  })
})

describe("configAtom", () => {
  test("shows the config that an update returns without fetching it again", async () => {
    const fetched = counted(() => config("Fetched"))
    api["getConfig"] = fetched.effect
    api["updateConfig"] = (next: unknown) => Effect.succeed(next)
    const registry = makeRegistry()
    registry.mount(configAtom)
    registry.mount(updateConfigAtom)
    await waitFor(() => {
      expect(successValue(registry.get(configAtom))?.name).toBe("Fetched")
    })

    registry.set(updateConfigAtom, config("Saved"))

    await waitFor(() => {
      expect(successValue(registry.get(configAtom))?.name).toBe("Saved")
    })
    expect(fetched.calls.count).toBe(1)
  })

  test("keeps the newest config when a refresh fails", async () => {
    api["getConfig"] = Effect.succeed(config("Fetched"))
    api["updateConfig"] = (next: unknown) => Effect.succeed(next)
    const registry = makeRegistry()
    registry.mount(configAtom)
    registry.mount(updateConfigAtom)
    registry.set(updateConfigAtom, config("Saved"))
    await waitFor(() => {
      expect(successValue(registry.get(configAtom))?.name).toBe("Saved")
    })
    api["getConfig"] = Effect.die(new Error("offline"))

    registry.refresh(configAtom)

    const result = registry.get(configAtom)
    expect(AsyncResult.isFailure(result)).toBe(true)
    expect(AsyncResult.value(result).pipe(Option.getOrUndefined)?.name).toBe("Saved")
  })
})

describe("loadAtoms", () => {
  test("loads a failed atom again", async () => {
    api["getConfig"] = Effect.die(new Error("offline"))
    const registry = makeRegistry()

    const failure = await loadAtoms(registry, [configAtom]).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(Error)
    expect(failure).toHaveProperty("message", "offline")

    api["getConfig"] = Effect.succeed(config("Recovered"))
    await loadAtoms(registry, [configAtom])
    expect(successValue(registry.get(configAtom))?.name).toBe("Recovered")
  })

  test("refreshes stale data in the background", async () => {
    setSystemTime(Date.now())
    const fetched = counted(() => config("Fetched"))
    api["getConfig"] = fetched.effect
    const registry = makeRegistry()
    await loadAtoms(registry, [configAtom])

    await loadAtoms(registry, [configAtom])
    expect(fetched.calls.count).toBe(1)

    setSystemTime(Date.now() + 16_000)
    await loadAtoms(registry, [configAtom])
    expect(fetched.calls.count).toBe(2)
  })
})

describe("newFixtureIdAtom", () => {
  effectTest("generates a different UUIDv4 for each fixture", () =>
    Effect.gen(function* () {
      const registry = makeRegistry()
      registry.mount(newFixtureIdAtom)
      const next = Effect.suspend(() => {
        registry.set(newFixtureIdAtom, undefined)
        return AtomRegistry.getResult(registry, newFixtureIdAtom)
      })

      const first = yield* next
      const second = yield* next
      expect(first).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/u)
      expect(second).not.toBe(first)
    }),
  )
})
