import { afterEach, describe, expect, mock, setSystemTime } from "bun:test"

import { create, fromBinary } from "@bufbuild/protobuf"
import {
  Cause,
  Clock,
  Context,
  Deferred,
  Effect,
  Layer,
  Option,
  Record as EffectRecord,
} from "effect"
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
const {
  importGrandMa2FixtureAtom,
  configAtom,
  controlShowAtom,
  loadAtoms,
  newFixtureIdAtom,
  snapshotAtom,
  updateConfigAtom,
} = await import("@/lib/show-atoms")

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

function snapshot(sequence: bigint, capturedAtUnixMs = 0n) {
  return create(ShowSnapshotSchema, { sequence, capturedAtUnixMs })
}

function config(name: string) {
  return create(ShowConfigSchema, { name })
}

function successValue<A, E>(result: AsyncResult.AsyncResult<A, E>) {
  return AsyncResult.isSuccess(result) ? result.value : undefined
}

describe("snapshotAtom", () => {
  effectTest("a delayed fetch cannot replace a newer frame, even after the server restarts", () =>
    Effect.gen(function* () {
      const initial = yield* Deferred.make<ShowSnapshot>()
      const stream = yield* Deferred.make<(frame: ShowSnapshot) => void>()
      api["getSnapshot"] = Deferred.await(initial)
      api["watchSnapshots"] = (emit: (frame: ShowSnapshot) => void) =>
        Deferred.succeed(stream, emit).pipe(Effect.andThen(Effect.never))
      const registry = makeRegistry()
      registry.mount(snapshotAtom)
      const emit = yield* Deferred.await(stream)
      emit(snapshot(90n, 100n))
      emit(snapshot(1n, 101n))
      expect(successValue(registry.get(snapshotAtom))?.sequence).toBe(1n)
      yield* Deferred.succeed(initial, snapshot(89n, 99n))
      yield* Effect.yieldNow
      expect(successValue(registry.get(snapshotAtom))?.sequence).toBe(1n)
      emit(snapshot(3n, 101n))
      emit(snapshot(2n, 101n))
      expect(successValue(registry.get(snapshotAtom))?.sequence).toBe(3n)
    }),
  )

  effectTest("shows streamed snapshots and stops the stream on dispose", () =>
    Effect.gen(function* () {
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
      yield* waitFor(() => {
        expect(successValue(registry.get(snapshotAtom))?.sequence).toBe(2n)
      })
      expect(fetched.calls.count).toBe(1)

      registry.dispose()
      yield* waitFor(() => {
        expect(interrupted.value).toBe(true)
      })
    }),
  )

  effectTest("fetches again when a mutation invalidates the snapshot", () =>
    Effect.gen(function* () {
      const fetched = counted(() => snapshot(1n))
      api["getSnapshot"] = fetched.effect
      api["watchSnapshots"] = () => Effect.never
      api["controlShow"] = () => Effect.succeed(create(CommandResultSchema, { success: true }))
      const registry = makeRegistry()
      registry.mount(snapshotAtom)
      registry.mount(controlShowAtom)
      yield* waitFor(() => {
        expect(fetched.calls.count).toBe(1)
      })

      registry.set(controlShowAtom, ShowCommand.START)

      yield* waitFor(() => {
        expect(fetched.calls.count).toBe(2)
      })
    }),
  )

  effectTest("fetches again when the snapshot stream cannot decode a frame", () =>
    Effect.gen(function* () {
      const fetched = counted(() => snapshot(1n))
      api["getSnapshot"] = fetched.effect
      api["watchSnapshots"] = () =>
        Effect.sync(() => fromBinary(ShowSnapshotSchema, Uint8Array.of(0x80)))
      const registry = makeRegistry()

      registry.mount(snapshotAtom)

      yield* waitFor(() => {
        expect(fetched.calls.count).toBe(2)
      })
    }),
  )
})

describe("configAtom", () => {
  effectTest("shows the config that an update returns without fetching it again", () =>
    Effect.gen(function* () {
      const fetched = counted(() => config("Fetched"))
      api["getConfig"] = fetched.effect
      api["updateConfig"] = (next: unknown) => Effect.succeed(next)
      const registry = makeRegistry()
      registry.mount(configAtom)
      registry.mount(updateConfigAtom)
      yield* waitFor(() => {
        expect(successValue(registry.get(configAtom))?.name).toBe("Fetched")
      })

      registry.set(updateConfigAtom, config("Saved"))

      yield* waitFor(() => {
        expect(successValue(registry.get(configAtom))?.name).toBe("Saved")
      })
      expect(fetched.calls.count).toBe(1)
    }),
  )

  effectTest("keeps the newest config when a refresh fails", () =>
    Effect.gen(function* () {
      api["getConfig"] = Effect.succeed(config("Fetched"))
      api["updateConfig"] = (next: unknown) => Effect.succeed(next)
      const registry = makeRegistry()
      registry.mount(configAtom)
      registry.mount(updateConfigAtom)
      registry.set(updateConfigAtom, config("Saved"))
      yield* waitFor(() => {
        expect(successValue(registry.get(configAtom))?.name).toBe("Saved")
      })
      api["getConfig"] = Effect.sync(() => fromBinary(ShowConfigSchema, Uint8Array.of(0x80)))

      registry.refresh(configAtom)

      const result = registry.get(configAtom)
      expect(AsyncResult.isFailure(result)).toBe(true)
      expect(AsyncResult.value(result).pipe(Option.getOrUndefined)?.name).toBe("Saved")
    }),
  )
})

describe("loadAtoms", () => {
  effectTest("loads a failed atom again", () =>
    Effect.gen(function* () {
      api["getConfig"] = Effect.sync(() => fromBinary(ShowConfigSchema, Uint8Array.of(0x80)))
      const registry = makeRegistry()

      const failure = yield* Effect.promise(() => loadAtoms(registry, [configAtom])).pipe(
        Effect.sandbox,
        Effect.flip,
        Effect.map(Cause.squash),
      )
      expect(failure).toBeInstanceOf(RangeError)

      api["getConfig"] = Effect.succeed(config("Recovered"))
      yield* Effect.promise(() => loadAtoms(registry, [configAtom]))
      expect(successValue(registry.get(configAtom))?.name).toBe("Recovered")
    }),
  )

  effectTest("refreshes stale data in the background", () =>
    Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis
      setSystemTime(now)
      const fetched = counted(() => config("Fetched"))
      api["getConfig"] = fetched.effect
      const registry = makeRegistry()
      yield* Effect.promise(() => loadAtoms(registry, [configAtom]))

      yield* Effect.promise(() => loadAtoms(registry, [configAtom]))
      expect(fetched.calls.count).toBe(1)

      setSystemTime(now + 16_000)
      yield* Effect.promise(() => loadAtoms(registry, [configAtom]))
      expect(fetched.calls.count).toBe(2)
    }),
  )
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

effectTest("reports an unreadable fixture before calling the show API", () =>
  Effect.gen(function* () {
    const registry = makeRegistry()
    const file = new File([], "broken.xml")
    const unreadable = new Response("spent")
    yield* Effect.tryPromise({
      try: () => unreadable.text(),
      catch: (cause) => new Cause.UnknownError(cause, "Preparing spent body"),
    })
    registry.mount(importGrandMa2FixtureAtom)
    file.arrayBuffer = () => unreadable.arrayBuffer()
    registry.set(importGrandMa2FixtureAtom, file)
    const error = yield* AtomRegistry.getResult(registry, importGrandMa2FixtureAtom).pipe(
      Effect.flip,
    )
    expect(error).toHaveProperty("_tag", "FixtureReadError")
    expect(error).toHaveProperty("message", "Could not read the selected fixture file.")
  }),
)
