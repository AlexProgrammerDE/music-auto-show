import { Array as Arr, Number as EffectNumber } from "effect"

const MAGMA_STOPS: Arr.NonEmptyReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 4],
  [28, 16, 68],
  [79, 18, 123],
  [129, 37, 129],
  [181, 54, 122],
  [229, 80, 100],
  [251, 135, 97],
  [254, 194, 135],
  [252, 253, 191],
]

export function magmaColor(value: number) {
  const normalized = EffectNumber.clamp(value, { minimum: 0, maximum: 1 })
  const position = normalized * (MAGMA_STOPS.length - 1)
  const start = Math.min(MAGMA_STOPS.length - 2, Math.floor(position))
  const fraction = position - start
  // start is clamped to 0..length - 2, so both stops exist. The fallbacks only satisfy the index type.
  const from = MAGMA_STOPS[start] ?? Arr.headNonEmpty(MAGMA_STOPS)
  const to = MAGMA_STOPS[start + 1] ?? Arr.lastNonEmpty(MAGMA_STOPS)
  const channel = (index: 0 | 1 | 2) =>
    Math.round(from[index] + (to[index] - from[index]) * fraction)
  return `rgb(${channel(0)} ${channel(1)} ${channel(2)})`
}
