import { Duration, Effect, Schedule } from "effect"

const retrySchedule = Schedule.exponential("250 millis", 1.5).pipe(
  Schedule.modifyDelay(({ duration }) =>
    duration.pipe(Duration.min(Duration.seconds(5)), Effect.succeed),
  ),
)
const reconnectSchedule = Schedule.spaced(250)

export function reconnectSnapshotStream<E>(stream: Effect.Effect<void, E>) {
  return stream.pipe(Effect.retry(retrySchedule), Effect.repeat(reconnectSchedule))
}
