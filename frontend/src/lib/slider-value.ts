import { Number as EffectNumber } from "effect"

export function snapSliderValue(value: number, minimum: number, maximum: number, step: number) {
  const clamped = EffectNumber.clamp(value, { minimum, maximum })
  const steps = Math.round((clamped - minimum) / step)
  return Number((minimum + steps * step).toFixed(10))
}
