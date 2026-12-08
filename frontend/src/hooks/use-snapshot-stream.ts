import { useAtomMount } from "@effect/atom-react"
import { Effect } from "effect"
import { Atom } from "effect/reactivity"

import { publishLiveFrame, resetLiveFrameStore } from "@/lib/live-frame-store"
import { liveApi, ShowApi } from "@/lib/show-api"
import { snapshotAtom } from "@/lib/show-atoms"
import { reconnectSnapshotStream } from "@/lib/snapshot-stream"

/** Streams live frames into the frame store while mounted. */
export const liveFrameStreamAtom = Atom.make(
  Effect.sync(resetLiveFrameStore).pipe(
    Effect.andThen(ShowApi),
    Effect.flatMap((api) => reconnectSnapshotStream(api.watchLiveFrames(publishLiveFrame))),
    Effect.ignoreCause,
    Effect.provideService(ShowApi, liveApi),
  ),
).pipe(Atom.withLabel("live-frame-stream"))

/** Keeps the snapshot and live frame streams connected while mounted. */
export function useSnapshotStream() {
  useAtomMount(snapshotAtom)
  useAtomMount(liveFrameStreamAtom)
}
