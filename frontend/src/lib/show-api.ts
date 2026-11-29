import { createClient } from "@connectrpc/connect"
import { createGrpcWebTransport } from "@connectrpc/connect-web"
import { Context, Effect, Layer, ManagedRuntime, Schema } from "effect"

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

function requireMessage<T>(operation: string, value: T | undefined): T {
  if (value === undefined) {
    throw new Error(`${operation} returned an incomplete response`)
  }
  return value
}

const liveApi: ShowApiShape = {
  getSnapshot: Effect.tryPromise({
    try: async (signal) =>
      requireMessage("GetSnapshot", (await client.getSnapshot({}, { signal })).snapshot),
    catch: (cause) => rpcFailure("GetSnapshot", cause),
  }),
  getConfig: Effect.tryPromise({
    try: async (signal) =>
      requireMessage("GetConfig", (await client.getConfig({}, { signal })).config),
    catch: (cause) => rpcFailure("GetConfig", cause),
  }),
  updateConfig: (config) =>
    Effect.tryPromise({
      try: async (signal) =>
        requireMessage("UpdateConfig", (await client.updateConfig({ config }, { signal })).config),
      catch: (cause) => rpcFailure("UpdateConfig", cause),
    }),
  exportConfig: Effect.tryPromise({
    try: async (signal) => {
      const response = await client.exportConfig({}, { signal })
      return { json: response.json, filename: response.filename }
    },
    catch: (cause) => rpcFailure("ExportConfig", cause),
  }),
  importConfig: (json) =>
    Effect.tryPromise({
      try: async (signal) =>
        requireMessage("ImportConfig", (await client.importConfig({ json }, { signal })).config),
      catch: (cause) => rpcFailure("ImportConfig", cause),
    }),
  resetConfig: Effect.tryPromise({
    try: async (signal) =>
      requireMessage("ResetConfig", (await client.resetConfig({}, { signal })).config),
    catch: (cause) => rpcFailure("ResetConfig", cause),
  }),
  listAudioDevices: Effect.tryPromise({
    try: async (signal) => (await client.listAudioDevices({}, { signal })).devices,
    catch: (cause) => rpcFailure("ListAudioDevices", cause),
  }),
  getBluetoothReceiverStatus: Effect.tryPromise({
    try: async (signal) =>
      requireMessage(
        "GetBluetoothReceiverStatus",
        (await client.getBluetoothReceiverStatus({}, { signal })).status,
      ),
    catch: (cause) => rpcFailure("GetBluetoothReceiverStatus", cause),
  }),
  setBluetoothReceiverPairing: (enabled) =>
    Effect.tryPromise({
      try: async (signal) =>
        requireMessage(
          "SetBluetoothReceiverPairing",
          (await client.setBluetoothReceiverPairing({ enabled, timeoutSeconds: 120 }, { signal }))
            .status,
        ),
      catch: (cause) => rpcFailure("SetBluetoothReceiverPairing", cause),
    }),
  connectBluetoothReceiverDevice: (deviceId) =>
    Effect.tryPromise({
      try: async (signal) =>
        requireMessage(
          "ConnectBluetoothReceiverDevice",
          (await client.connectBluetoothReceiverDevice({ deviceId }, { signal })).status,
        ),
      catch: (cause) => rpcFailure("ConnectBluetoothReceiverDevice", cause),
    }),
  disconnectBluetoothReceiverDevice: (deviceId) =>
    Effect.tryPromise({
      try: async (signal) =>
        requireMessage(
          "DisconnectBluetoothReceiverDevice",
          (await client.disconnectBluetoothReceiverDevice({ deviceId }, { signal })).status,
        ),
      catch: (cause) => rpcFailure("DisconnectBluetoothReceiverDevice", cause),
    }),
  forgetBluetoothReceiverDevice: (deviceId) =>
    Effect.tryPromise({
      try: async (signal) =>
        requireMessage(
          "ForgetBluetoothReceiverDevice",
          (await client.forgetBluetoothReceiverDevice({ deviceId }, { signal })).status,
        ),
      catch: (cause) => rpcFailure("ForgetBluetoothReceiverDevice", cause),
    }),
  listGrandMa2FixtureTypes: Effect.tryPromise({
    try: async (signal) => (await client.listGrandMa2FixtureTypes({}, { signal })).fixtureTypes,
    catch: (cause) => rpcFailure("ListGrandMa2FixtureTypes", cause),
  }),
  importGrandMa2Fixture: (filename, xml) =>
    Effect.tryPromise({
      try: async (signal) => {
        const response = await client.importGrandMa2Fixture({ filename, xml }, { signal })
        return {
          config: requireMessage("ImportGrandMa2Fixture", response.config),
          fixtureTypes: response.fixtureTypes,
        }
      },
      catch: (cause) => rpcFailure("ImportGrandMa2Fixture", cause),
    }),
  controlShow: (command) =>
    Effect.tryPromise({
      try: async (signal) =>
        requireMessage("ControlShow", (await client.controlShow({ command }, { signal })).result),
      catch: (cause) => rpcFailure("ControlShow", cause),
    }),
  setBlackout: (enabled) =>
    Effect.tryPromise({
      try: async (signal) =>
        requireMessage("SetBlackout", (await client.setBlackout({ enabled }, { signal })).result),
      catch: (cause) => rpcFailure("SetBlackout", cause),
    }),
  startRecording: Effect.tryPromise({
    try: async (signal) =>
      requireMessage("StartRecording", (await client.startRecording({}, { signal })).status),
    catch: (cause) => rpcFailure("StartRecording", cause),
  }),
  stopRecording: Effect.tryPromise({
    try: async (signal) =>
      requireMessage("StopRecording", (await client.stopRecording({}, { signal })).recording),
    catch: (cause) => rpcFailure("StopRecording", cause),
  }),
  clearRecording: Effect.tryPromise({
    try: async (signal) =>
      requireMessage("ClearRecording", (await client.clearRecording({}, { signal })).status),
    catch: (cause) => rpcFailure("ClearRecording", cause),
  }),
  watchSnapshots: (onSnapshot) =>
    Effect.tryPromise({
      try: async (signal) => {
        for await (const response of client.watchSnapshots({ intervalMs: 100 }, { signal })) {
          if (response.snapshot !== undefined) {
            onSnapshot(response.snapshot)
          }
        }
      },
      catch: (cause) => rpcFailure("WatchSnapshots", cause),
    }),
  watchLiveFrames: (onFrame) =>
    Effect.tryPromise({
      try: async (signal) => {
        for await (const response of client.watchLiveFrames({ intervalMs: 25 }, { signal })) {
          if (response.frame !== undefined) {
            onFrame(response.frame)
          }
        }
      },
      catch: (cause) => rpcFailure("WatchLiveFrames", cause),
    }),
}

export const showApiLayer = Layer.succeed(ShowApi)(liveApi)

const showApiRuntime = ManagedRuntime.make(showApiLayer)

export function runShowApi<A, E>(
  effect: Effect.Effect<A, E, ShowApi>,
  options?: Effect.RunOptions,
) {
  return showApiRuntime.runPromise(effect, options)
}
