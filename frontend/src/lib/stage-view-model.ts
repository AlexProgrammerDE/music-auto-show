import { Number as EffectNumber } from "effect"

import type { FixtureState } from "@/gen/music_auto_show/v1/music_auto_show_pb"

export type StageColor = {
  readonly red: number
  readonly green: number
  readonly blue: number
}

export type StagePoint = {
  readonly x: number
  readonly y: number
  readonly z: number
}

export type StageLightProjection = {
  readonly angleRadians: number
  readonly distance: number
  readonly intensity: number
  readonly penumbra: number
  readonly priority: number
}

function clampChannel(value: number) {
  return EffectNumber.clamp(value, { minimum: 0, maximum: 255 })
}

export function fixtureColor(state: FixtureState): StageColor {
  return {
    red: clampChannel(
      state.red + state.white + state.amber + state.uv * 0.35 + state.magenta + state.yellow,
    ),
    green: clampChannel(state.green + state.white + state.amber * 0.55 + state.cyan + state.yellow),
    blue: clampChannel(state.blue + state.white + state.uv + state.cyan + state.magenta),
  }
}

export function fixtureBrightness(state: FixtureState) {
  const color = fixtureColor(state)
  const emitterLevel = Math.max(color.red, color.green, color.blue) / 255
  return emitterLevel * (state.dimmer / 255)
}

export function physicalAxisValue(coarse: number, fine: number, minimum: number, maximum: number) {
  const coarseValue = EffectNumber.clamp(Math.round(coarse), { minimum: 0, maximum: 255 })
  const fineValue = EffectNumber.clamp(Math.round(fine), { minimum: 0, maximum: 255 })
  const normalized = (coarseValue * 256 + fineValue) / 65_535
  return minimum + (maximum - minimum) * normalized
}

export function stageLightProjection(
  beamAngleDegrees: number,
  beamIntensity: number,
  apertureMeters: number,
  brightness: number,
  reachMeters: number,
): StageLightProjection {
  const angleDegrees = EffectNumber.clamp(beamAngleDegrees > 0 ? beamAngleDegrees : 25, {
    minimum: 1,
    maximum: 178,
  })
  const normalizedBrightness = EffectNumber.clamp(brightness, { minimum: 0, maximum: 1 })
  const normalizedAperture = EffectNumber.clamp(apertureMeters, { minimum: 0, maximum: 0.5 })
  const candela =
    beamIntensity > 0
      ? EffectNumber.clamp(beamIntensity, { minimum: 40, maximum: 4000 })
      : 200 + normalizedAperture * 1000

  return {
    angleRadians: (angleDegrees * Math.PI) / 360,
    distance: EffectNumber.clamp(reachMeters * 1.15, { minimum: 0.5, maximum: 12 }),
    intensity: candela * normalizedBrightness,
    penumbra: EffectNumber.clamp(0.18 + angleDegrees / 120, { minimum: 0.18, maximum: 0.72 }),
    priority: normalizedBrightness * candela,
  }
}

export function beamAngleFromZoom(
  fallbackAngleDegrees: number,
  zoom: number,
  physicalFromDegrees: number,
  physicalToDegrees: number,
) {
  if (
    !Number.isFinite(physicalFromDegrees) ||
    !Number.isFinite(physicalToDegrees) ||
    physicalFromDegrees <= 0 ||
    physicalToDegrees <= 0 ||
    Math.abs(physicalFromDegrees - physicalToDegrees) <= Number.EPSILON
  ) {
    return fallbackAngleDegrees
  }
  const normalizedZoom = EffectNumber.clamp(zoom, { minimum: 0, maximum: 255 }) / 255
  return EffectNumber.clamp(
    physicalFromDegrees + (physicalToDegrees - physicalFromDegrees) * normalizedZoom,
    { minimum: 1, maximum: 170 },
  )
}

export function rotatedEffectDirection(direction: StagePoint, phase: number): StagePoint {
  const magnitude = Math.hypot(direction.x, direction.y, direction.z)
  if (magnitude <= Number.EPSILON) return { x: 0, y: 0, z: 1 }

  const angle = ((phase % 1) + 1) % 1
  const radians = angle * Math.PI * 2
  const cosine = Math.cos(radians)
  const sine = Math.sin(radians)
  return {
    x: (direction.x * cosine - direction.y * sine) / magnitude,
    y: (direction.x * sine + direction.y * cosine) / magnitude,
    z: direction.z / magnitude,
  }
}

export function strobePatternLevel(
  pattern: number,
  emitterIndex: number,
  emitterCount: number,
  elapsedSeconds: number,
  speed: number,
  reducedMotion = false,
) {
  const count = Math.max(0, Math.floor(emitterCount))
  if (count === 0 || pattern <= 0 || emitterIndex < 0 || emitterIndex >= count) return 0
  const selectedPattern = EffectNumber.clamp(Math.round(pattern), { minimum: 1, maximum: 18 })
  if (selectedPattern === 18) {
    if (reducedMotion) return 0.6
    const rate = 1 + EffectNumber.clamp(speed, { minimum: 0, maximum: 1 }) * 15
    return (Math.max(0, elapsedSeconds) * rate) % 1 < 0.48 ? 1 : 0
  }

  const normalizedIndex = Math.floor(emitterIndex)
  const rate = 1 + EffectNumber.clamp(speed, { minimum: 0, maximum: 1 }) * 15
  const step = reducedMotion ? 0 : Math.floor(Math.max(0, elapsedSeconds) * rate)
  if (selectedPattern <= 8) {
    const width = 1 + ((selectedPattern - 1) % 4)
    const direction = selectedPattern <= 4 ? 1 : -1
    const leadingIndex = (((direction * step) % count) + count) % count
    return (normalizedIndex - leadingIndex + count) % count < Math.min(width, count) ? 1 : 0
  }
  if (selectedPattern <= 12) {
    const groupSize = selectedPattern - 7
    return (Math.floor(normalizedIndex / groupSize) + step) % 2 === 0 ? 1 : 0
  }

  const waveCount = 1 + ((selectedPattern - 13) % 3)
  const phase =
    (normalizedIndex / count) * Math.PI * 2 * waveCount +
    (reducedMotion ? 0 : elapsedSeconds * rate * Math.PI * 2)
  const threshold = selectedPattern >= 16 ? -0.35 : 0.25
  return Math.sin(phase) > threshold ? 1 : 0
}

export function beamTargetFromDirection(
  origin: StagePoint,
  direction: StagePoint,
  maxLength = 7,
  floorY = 0,
): StagePoint {
  const magnitude = Math.hypot(direction.x, direction.y, direction.z)
  if (magnitude <= Number.EPSILON) return origin

  const unit = {
    x: direction.x / magnitude,
    y: direction.y / magnitude,
    z: direction.z / magnitude,
  }
  const floorDistance = unit.y < -0.001 ? Math.max(0, origin.y - floorY) / -unit.y : maxLength
  const length = EffectNumber.clamp(floorDistance, { minimum: 0.05, maximum: maxLength })
  return {
    x: origin.x + unit.x * length,
    y: origin.y + unit.y * length,
    z: origin.z + unit.z * length,
  }
}
