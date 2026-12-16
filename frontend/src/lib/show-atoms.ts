import {
  Cause,
  Clock,
  DateTime,
  Effect,
  Queue,
  Latch,
  Layer,
  Option,
  Schema,
  Schedule,
} from "effect"
import { SecureRandom } from "effect/crypto"
import { AsyncResult, Atom, AtomRegistry, Reactivity } from "effect/reactivity"

import type {
  BluetoothReceiverStatus,
  ShowCommand,
  ShowConfig,
  ShowSnapshot,
} from "@/gen/music_auto_show/v1/music_auto_show_pb"
import { ShowApi, showApiLayer } from "@/lib/show-api"
import { reconnectSnapshotStream } from "@/lib/snapshot-stream"

/** Reactivity keys that mutations invalidate after they succeed. */
const showKeys = {
  snapshot: "show/snapshot",
  audioDevices: "show/audio-devices",
  grandMa2FixtureTypes: "show/grandma2-fixture-types",
} as const

const showRuntime = Atom.runtime(showApiLayer.pipe(Layer.merge(SecureRandom.layerWebCrypto)))

export const recordingDateAtom = showRuntime.atom(
  DateTime.now.pipe(Effect.map(DateTime.formatIsoDateUtc)),
)

// Each fetch retries twice, after 1 and 2 seconds.
const fetchRetry = { times: 2, schedule: Schedule.exponential("1 second") }
const pollInterval = "2 seconds"
// Loaders show cached data and refresh it in the background after this time.
const staleTimeMs = 15_000
// Unused query data stays cached for this time.
const cacheTime = "5 minutes"

type ResultAtom<A, E> = Atom.Atom<AsyncResult.AsyncResult<A, E>>

function fetchAtom<A, E>(effect: Effect.Effect<A, E, ShowApi | SecureRandom.SecureRandom>) {
  return showRuntime.atom(Effect.retry(effect, fetchRetry))
}

/**
 * Makes a query atom that a mutation can set to a value the server returned.
 * A refresh keeps the newest value on screen until the server responds.
 */
function settable<A, E>(query: ResultAtom<A, E>) {
  return Atom.writable(
    (get): AsyncResult.AsyncResult<A, E> => {
      const result = get(query)
      const current = get.self<AsyncResult.AsyncResult<A, E>>()
      if (Option.isNone(current)) return result
      if (AsyncResult.isFailure(result)) return AsyncResult.replacePrevious(result, current)
      return result.waiting ? AsyncResult.waiting(current.value) : result
    },
    (ctx, value: A) => {
      ctx.setSelf(AsyncResult.success(value))
    },
    (refresh) => {
      refresh(query)
    },
  )
}

/**
 * The latest show snapshot. The snapshot stream updates it while it is connected.
 * The atom also fetches a snapshot every 2 seconds and after mutations that
 * invalidate it. A failed later fetch keeps the current snapshot.
 */
export const snapshotAtom = showRuntime
  .atom((get) => {
    // The server timestamps snapshots and resets the sequence on restart.
    // A fetch can finish after the stream has already published a newer frame.
    let latest: ShowSnapshot | undefined
    const accept = (snapshot: ShowSnapshot) => {
      if (
        latest !== undefined &&
        (snapshot.capturedAtUnixMs < latest.capturedAtUnixMs ||
          (snapshot.capturedAtUnixMs === latest.capturedAtUnixMs &&
            snapshot.sequence < latest.sequence))
      )
        return latest
      latest = snapshot
      return snapshot
    }
    const publish = (snapshot: ShowSnapshot) => {
      if (accept(snapshot) === snapshot) get.setSelf(AsyncResult.success(snapshot))
    }
    return Effect.gen(function* () {
      const api = yield* ShowApi
      const reactivity = yield* Reactivity.Reactivity
      // Coalesce invalidations while a fetch is in progress.
      const refetchRequested = yield* Latch.make()
      const fetchSnapshot = Effect.retry(api.getSnapshot, fetchRetry)
      // A scoped query subscribes before returning and emits once on startup.
      // The atom already fetches its initial value, so only forward later invalidations.
      const changes = yield* reactivity.query([showKeys.snapshot], Effect.void)
      yield* Queue.take(changes)
      yield* Queue.take(changes).pipe(
        Effect.andThen(refetchRequested.open),
        Effect.forever,
        Effect.forkScoped,
      )
      // Fetch after each request, or after 2 seconds without one.
      yield* refetchRequested.await.pipe(
        Effect.andThen(refetchRequested.close),
        Effect.timeoutOption(pollInterval),
        Effect.andThen(fetchSnapshot),
        Effect.tap((snapshot) =>
          Effect.sync(() => {
            publish(snapshot)
          }),
        ),
        Effect.catch((error) =>
          Effect.logDebug("Show refresh failed", {
            operation: error.operation,
            showReference: error.showReference,
          }),
        ),
        Effect.forever,
        Effect.forkScoped,
      )
      // The stream reconnects after RPC failures. If it dies, fetch the snapshot at once.
      yield* reconnectSnapshotStream(api.watchSnapshots(publish)).pipe(
        Effect.onError((cause) =>
          Cause.hasInterruptsOnly(cause) ? Effect.void : refetchRequested.open,
        ),
        Effect.forkScoped,
      )
      return yield* fetchSnapshot.pipe(
        Effect.map(accept),
        Effect.catch((error) =>
          latest === undefined ? Effect.fail(error) : Effect.succeed(latest),
        ),
      )
    })
  })
  .pipe(Atom.keepAlive)

export const configAtom = ShowApi.pipe(
  Effect.flatMap((api) => api.getConfig),
  fetchAtom,
  settable,
  Atom.setIdleTTL(cacheTime),
)

export const audioDevicesAtom = ShowApi.pipe(
  Effect.flatMap((api) => api.listAudioDevices),
  fetchAtom,
  Atom.withReactivity([showKeys.audioDevices]),
  Atom.setIdleTTL(cacheTime),
)

export const grandMa2FixtureTypesAtom = ShowApi.pipe(
  Effect.flatMap((api) => api.listGrandMa2FixtureTypes),
  fetchAtom,
  Atom.withReactivity([showKeys.grandMa2FixtureTypes]),
  Atom.setIdleTTL(cacheTime),
)

/** Polls the Bluetooth receiver every 2 seconds while a component reads it. */
export const bluetoothReceiverAtom = ShowApi.pipe(
  Effect.flatMap((api) => api.getBluetoothReceiverStatus),
  fetchAtom,
  Atom.withRefresh(pollInterval),
  settable,
)

export const controlShowAtom = showRuntime.fn(
  (command: ShowCommand) => ShowApi.pipe(Effect.flatMap((api) => api.controlShow(command))),
  { reactivityKeys: [showKeys.snapshot] },
)

export const setBlackoutAtom = showRuntime.fn(
  (enabled: boolean) => ShowApi.pipe(Effect.flatMap((api) => api.setBlackout(enabled))),
  { reactivityKeys: [showKeys.snapshot] },
)

export type RecordingAction = "start" | "stop" | "clear"

/** Runs a recording action. Only `stop` returns the recording. */
export const recordingAtom = showRuntime.fn(
  (action: RecordingAction) =>
    ShowApi.pipe(
      Effect.flatMap((api) => {
        if (action === "stop") return api.stopRecording.pipe(Effect.asSome)
        const run = action === "start" ? api.startRecording : api.clearRecording
        return run.pipe(Effect.as(Option.none()))
      }),
    ),
  { reactivityKeys: [showKeys.snapshot] },
)

export const updateConfigAtom = showRuntime.fn(
  (config: ShowConfig) =>
    ShowApi.pipe(
      Effect.flatMap((api) => api.updateConfig(config)),
      Effect.tap((saved) => Atom.set(configAtom, saved)),
    ),
  { reactivityKeys: [showKeys.snapshot] },
)

export const importConfigAtom = showRuntime.fn(
  (json: string) =>
    ShowApi.pipe(
      Effect.flatMap((api) => api.importConfig(json)),
      Effect.tap((saved) => Atom.set(configAtom, saved)),
    ),
  { reactivityKeys: [showKeys.snapshot] },
)

export const resetConfigAtom = showRuntime.fn(
  () =>
    ShowApi.pipe(
      Effect.flatMap((api) => api.resetConfig),
      Effect.tap((saved) => Atom.set(configAtom, saved)),
    ),
  { reactivityKeys: [showKeys.snapshot] },
)

export const exportConfigAtom = showRuntime.fn(() =>
  ShowApi.pipe(Effect.flatMap((api) => api.exportConfig)),
)

// oxlint-disable-next-line unicorn/throw-new-error -- Schema.TaggedError creates the base class.
class FixtureReadError extends Schema.TaggedError<
  FixtureReadError,
  { readonly brand: unique symbol }
>()("FixtureReadError", { message: Schema.String, cause: Schema.Unknown }) {}

export const importGrandMa2FixtureAtom = showRuntime.fn(
  (file: File) =>
    Effect.tryPromise({
      try: () => file.arrayBuffer(),
      catch: (cause) =>
        FixtureReadError.make({ message: "Could not read the selected fixture file.", cause }),
    }).pipe(
      Effect.flatMap((buffer) =>
        ShowApi.pipe(
          Effect.flatMap((api) => api.importGrandMa2Fixture(file.name, new Uint8Array(buffer))),
        ),
      ),
      Effect.tap((result) => Atom.set(configAtom, result.config)),
    ),
  { reactivityKeys: [showKeys.grandMa2FixtureTypes] },
)

/** Generates the ID of a new fixture. */
export const newFixtureIdAtom = showRuntime.fn(() =>
  SecureRandom.SecureRandom.pipe(Effect.flatMap((random) => random.uuidV4())),
)

function bluetoothMutation<Arg, E>(
  run: (arg: Arg) => Effect.Effect<BluetoothReceiverStatus, E, ShowApi>,
) {
  return showRuntime.fn(
    (arg: Arg) => run(arg).pipe(Effect.tap((status) => Atom.set(bluetoothReceiverAtom, status))),
    { reactivityKeys: [showKeys.audioDevices] },
  )
}

export const bluetoothPairingAtom = bluetoothMutation((enabled: boolean) =>
  ShowApi.pipe(Effect.flatMap((api) => api.setBluetoothReceiverPairing(enabled))),
)

export type BluetoothDeviceAction = "connect" | "disconnect" | "forget"

export const bluetoothDeviceAtom = bluetoothMutation(
  ({ action, deviceId }: { readonly action: BluetoothDeviceAction; readonly deviceId: string }) =>
    ShowApi.pipe(
      Effect.flatMap((api) => {
        const actions = {
          connect: () => api.connectBluetoothReceiverDevice(deviceId),
          disconnect: () => api.disconnectBluetoothReceiverDevice(deviceId),
          forget: () => api.forgetBluetoothReceiverDevice(deviceId),
        }
        return actions[action]()
      }),
    ),
)

/**
 * Loads query atoms before a route renders. A failed atom loads again. A stale
 * atom shows its cached value and refreshes in the background.
 */
export function loadAtoms<E>(
  registry: AtomRegistry.AtomRegistry,
  atoms: readonly ResultAtom<unknown, E>[],
) {
  const load = Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis
    yield* Effect.forEach(
      atoms,
      (atom) => {
        const current = registry.get(atom)
        const failed = AsyncResult.isFailure(current)
        const stale =
          AsyncResult.isSuccess(current) &&
          !current.waiting &&
          now - current.timestamp > staleTimeMs
        if (failed || stale) registry.refresh(atom)
        return AtomRegistry.getResult(registry, atom, { suspendOnWaiting: failed })
      },
      { concurrency: "unbounded", discard: true },
    )
  })
  // oxlint-disable-next-line eslint/no-restricted-properties -- TanStack Router loaders are not Effect-aware and must return a Promise. Every route loads its atoms here.
  return Effect.runPromise(load)
}
