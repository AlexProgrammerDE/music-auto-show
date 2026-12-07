import { queryOptions } from "@tanstack/react-query"
import { Effect } from "effect"

import { ShowApi, runShowApi } from "@/lib/show-api"

export const showQueryKeys = {
  snapshot: ["show", "snapshot"] as const,
  config: ["show", "config"] as const,
  audioDevices: ["show", "audio-devices"] as const,
  bluetoothReceiver: ["show", "bluetooth-receiver"] as const,
  grandMa2FixtureTypes: ["show", "grandma2-fixture-types"] as const,
}

export const snapshotQueryOptions = queryOptions({
  queryKey: showQueryKeys.snapshot,
  queryFn: () =>
    ShowApi.pipe(
      Effect.flatMap((api) => api.getSnapshot),
      runShowApi,
    ),
  refetchInterval: 2000,
})

export const configQueryOptions = queryOptions({
  queryKey: showQueryKeys.config,
  queryFn: () =>
    ShowApi.pipe(
      Effect.flatMap((api) => api.getConfig),
      runShowApi,
    ),
})

export const audioDevicesQueryOptions = queryOptions({
  queryKey: showQueryKeys.audioDevices,
  queryFn: () =>
    ShowApi.pipe(
      Effect.flatMap((api) => api.listAudioDevices),
      runShowApi,
    ),
})

export const bluetoothReceiverQueryOptions = queryOptions({
  queryKey: showQueryKeys.bluetoothReceiver,
  queryFn: () =>
    ShowApi.pipe(
      Effect.flatMap((api) => api.getBluetoothReceiverStatus),
      runShowApi,
    ),
  refetchInterval: 2000,
})

export const grandMa2FixtureTypesQueryOptions = queryOptions({
  queryKey: showQueryKeys.grandMa2FixtureTypes,
  queryFn: () =>
    ShowApi.pipe(
      Effect.flatMap((api) => api.listGrandMa2FixtureTypes),
      runShowApi,
    ),
})
