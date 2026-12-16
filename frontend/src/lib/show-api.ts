import { createClient } from "@connectrpc/connect"
import { createGrpcWebTransport } from "@connectrpc/connect-web"
import { Context, Effect, Layer, Schema } from "effect"

import {
  MusicAutoShowService,
  type AudioDevice,
  type BluetoothReceiverStatus,
  type CommandResult,
  type GrandMa2FixtureType,
  type LiveFrame,
  type Recording,
  type RecordingStatus,
  type ShowCommand,
  type ShowConfig,
  type ShowSnapshot,
} from "@/gen/music_auto_show/v1/music_auto_show_pb"

// oxlint-disable-next-line unicorn/throw-new-error -- Schema.TaggedError is a factory for the base class.
class RpcFailure extends Schema.TaggedError<RpcFailure, { readonly brand: unique symbol }>()(
  "RpcFailure",
  {
    operation: Schema.String,
    message: Schema.String,
  },
) {}

type ShowApiShape = {
  readonly getSnapshot: Effect.Effect<ShowSnapshot, RpcFailure>
  readonly getConfig: Effect.Effect<ShowConfig, RpcFailure>
  readonly updateConfig: (config: ShowConfig) => Effect.Effect<ShowConfig, RpcFailure>
  readonly exportConfig: Effect.Effect<
    { readonly json: string; readonly filename: string },
    RpcFailure
  >
  readonly importConfig: (json: string) => Effect.Effect<ShowConfig, RpcFailure>
  readonly resetConfig: Effect.Effect<ShowConfig, RpcFailure>
  readonly listAudioDevices: Effect.Effect<readonly AudioDevice[], RpcFailure>
  readonly getBluetoothReceiverStatus: Effect.Effect<BluetoothReceiverStatus, RpcFailure>
  readonly setBluetoothReceiverPairing: (
    enabled: boolean,
  ) => Effect.Effect<BluetoothReceiverStatus, RpcFailure>
  readonly connectBluetoothReceiverDevice: (
    deviceId: string,
  ) => Effect.Effect<BluetoothReceiverStatus, RpcFailure>
  readonly disconnectBluetoothReceiverDevice: (
    deviceId: string,
  ) => Effect.Effect<BluetoothReceiverStatus, RpcFailure>
  readonly forgetBluetoothReceiverDevice: (
    deviceId: string,
  ) => Effect.Effect<BluetoothReceiverStatus, RpcFailure>
  readonly listGrandMa2FixtureTypes: Effect.Effect<readonly GrandMa2FixtureType[], RpcFailure>
  readonly importGrandMa2Fixture: (
    filename: string,
    xml: Uint8Array,
  ) => Effect.Effect<
    {
      readonly config: ShowConfig
      readonly fixtureTypes: readonly GrandMa2FixtureType[]
    },
    RpcFailure
  >
  readonly controlShow: (command: ShowCommand) => Effect.Effect<CommandResult, RpcFailure>
  readonly setBlackout: (enabled: boolean) => Effect.Effect<CommandResult, RpcFailure>
  readonly startRecording: Effect.Effect<RecordingStatus, RpcFailure>
  readonly stopRecording: Effect.Effect<Recording, RpcFailure>
  readonly clearRecording: Effect.Effect<RecordingStatus, RpcFailure>
  readonly watchSnapshots: (
    onSnapshot: (snapshot: ShowSnapshot) => void,
  ) => Effect.Effect<void, RpcFailure>
  readonly watchLiveFrames: (onFrame: (frame: LiveFrame) => void) => Effect.Effect<void, RpcFailure>
}

export class ShowApi extends Context.Service<ShowApi, ShowApiShape>()(
  "frontend/lib/show-api/ShowApi",
) {}

const transport = createGrpcWebTransport({
  baseUrl: `${globalThis.location.origin}/api`,
  useBinaryFormat: true,
})
const client = createClient(MusicAutoShowService, transport)

function rpcFailure(operation: string, cause: unknown) {
  return RpcFailure.make({
    operation,
    message: cause instanceof Error ? cause.message : String(cause),
  })
}

function rpc<Response, Value>(
  operation: string,
  request: (signal: AbortSignal) => Promise<Response>,
  select: (response: Response) => Value | undefined,
) {
  return Effect.tryPromise({
    try: request,
    catch: (cause) => rpcFailure(operation, cause),
  }).pipe(
    Effect.flatMap((response) => {
      const value = select(response)
      return value === undefined
        ? Effect.fail(
            RpcFailure.make({ operation, message: `${operation} returned an incomplete response` }),
          )
        : Effect.succeed(value)
    }),
  )
}

function watch<Response>(
  operation: string,
  connect: (signal: AbortSignal) => AsyncIterable<Response>,
  receive: (response: Response) => void,
) {
  const failure = (cause: unknown) => rpcFailure(operation, cause)
  return Effect.acquireUseRelease(
    Effect.try({
      try: () => {
        const controller = new AbortController()
        const iterator = connect(controller.signal)[Symbol.asyncIterator]()
        return { controller, iterator }
      },
      catch: failure,
    }),
    ({ iterator }) =>
      Effect.gen(function* () {
        const read = Effect.tryPromise({ try: () => iterator.next(), catch: failure })
        for (let next = yield* read; !next.done; next = yield* read) {
          const { value } = next
          yield* Effect.try({
            try: () => {
              receive(value)
            },
            catch: failure,
          })
        }
      }),
    ({ controller, iterator }) =>
      Effect.gen(function* () {
        // Abort first so an outstanding read cannot block iterator cleanup.
        controller.abort()
        if (iterator.return) {
          const close = iterator.return.bind(iterator)
          yield* Effect.tryPromise({ try: () => close(), catch: failure }).pipe(
            Effect.catch(() => Effect.logDebug("Show stream close failed")),
          )
        }
      }),
  )
}

export const liveApi: ShowApiShape = {
  getSnapshot: rpc(
    "GetSnapshot",
    (signal) => client.getSnapshot({}, { signal }),
    (response) => response.snapshot,
  ),
  getConfig: rpc(
    "GetConfig",
    (signal) => client.getConfig({}, { signal }),
    (response) => response.config,
  ),
  updateConfig: (config) =>
    rpc(
      "UpdateConfig",
      (signal) => client.updateConfig({ config }, { signal }),
      (response) => response.config,
    ),
  exportConfig: rpc(
    "ExportConfig",
    (signal) => client.exportConfig({}, { signal }),
    ({ json, filename }) => ({ json, filename }),
  ),
  importConfig: (json) =>
    rpc(
      "ImportConfig",
      (signal) => client.importConfig({ json }, { signal }),
      (response) => response.config,
    ),
  resetConfig: rpc(
    "ResetConfig",
    (signal) => client.resetConfig({}, { signal }),
    (response) => response.config,
  ),
  listAudioDevices: rpc(
    "ListAudioDevices",
    (signal) => client.listAudioDevices({}, { signal }),
    (response) => response.devices,
  ),
  getBluetoothReceiverStatus: rpc(
    "GetBluetoothReceiverStatus",
    (signal) => client.getBluetoothReceiverStatus({}, { signal }),
    (response) => response.status,
  ),
  setBluetoothReceiverPairing: (enabled) =>
    rpc(
      "SetBluetoothReceiverPairing",
      (signal) => client.setBluetoothReceiverPairing({ enabled, timeoutSeconds: 120 }, { signal }),
      (response) => response.status,
    ),
  connectBluetoothReceiverDevice: (deviceId) =>
    rpc(
      "ConnectBluetoothReceiverDevice",
      (signal) => client.connectBluetoothReceiverDevice({ deviceId }, { signal }),
      (response) => response.status,
    ),
  disconnectBluetoothReceiverDevice: (deviceId) =>
    rpc(
      "DisconnectBluetoothReceiverDevice",
      (signal) => client.disconnectBluetoothReceiverDevice({ deviceId }, { signal }),
      (response) => response.status,
    ),
  forgetBluetoothReceiverDevice: (deviceId) =>
    rpc(
      "ForgetBluetoothReceiverDevice",
      (signal) => client.forgetBluetoothReceiverDevice({ deviceId }, { signal }),
      (response) => response.status,
    ),
  listGrandMa2FixtureTypes: rpc(
    "ListGrandMa2FixtureTypes",
    (signal) => client.listGrandMa2FixtureTypes({}, { signal }),
    (response) => response.fixtureTypes,
  ),
  importGrandMa2Fixture: (filename, xml) =>
    rpc(
      "ImportGrandMa2Fixture",
      (signal) => client.importGrandMa2Fixture({ filename, xml }, { signal }),
      (response) =>
        response.config === undefined
          ? undefined
          : { config: response.config, fixtureTypes: response.fixtureTypes },
    ),
  controlShow: (command) =>
    rpc(
      "ControlShow",
      (signal) => client.controlShow({ command }, { signal }),
      (response) => response.result,
    ),
  setBlackout: (enabled) =>
    rpc(
      "SetBlackout",
      (signal) => client.setBlackout({ enabled }, { signal }),
      (response) => response.result,
    ),
  startRecording: rpc(
    "StartRecording",
    (signal) => client.startRecording({}, { signal }),
    (response) => response.status,
  ),
  stopRecording: rpc(
    "StopRecording",
    (signal) => client.stopRecording({}, { signal }),
    (response) => response.recording,
  ),
  clearRecording: rpc(
    "ClearRecording",
    (signal) => client.clearRecording({}, { signal }),
    (response) => response.status,
  ),
  watchSnapshots: (onSnapshot) =>
    watch(
      "WatchSnapshots",
      (signal) => client.watchSnapshots({ intervalMs: 100 }, { signal }),
      ({ snapshot }) => {
        if (snapshot !== undefined) onSnapshot(snapshot)
      },
    ),
  watchLiveFrames: (onFrame) =>
    watch(
      "WatchLiveFrames",
      (signal) => client.watchLiveFrames({ intervalMs: 25 }, { signal }),
      ({ frame }) => {
        if (frame !== undefined) onFrame(frame)
      },
    ),
}

export const showApiLayer = Layer.succeed(ShowApi)(liveApi)
