import { Meter } from "@base-ui/react/meter"
import { Progress } from "@base-ui/react/progress"

import { cn } from "@/lib/utils"

// These bars follow the shadcn Progress styles and add a tone for the indicator color.
const indicatorTones = {
  primary: "bg-primary",
  destructive: "bg-destructive",
  "chart-1": "bg-chart-1",
  "chart-2": "bg-chart-2",
  "chart-3": "bg-chart-3",
  "chart-4": "bg-chart-4",
  "chart-5": "bg-chart-5",
} as const

type Tone = keyof typeof indicatorTones

const rootClassName = "flex flex-wrap gap-3"
const trackClassName =
  "relative flex h-1 w-full items-center overflow-x-hidden rounded-full bg-muted"
const indicatorClassName = "h-full transition-all"
const labelClassName = "text-sm font-medium"
const valueClassName = "ml-auto text-sm text-muted-foreground tabular-nums"

/** A live level, such as signal energy or DMX output. */
export function LevelMeter({
  tone = "primary",
  className,
  children,
  ...props
}: Meter.Root.Props & { readonly tone?: Tone }) {
  return (
    <Meter.Root data-slot="meter" className={cn(rootClassName, className)} {...props}>
      {children}
      <Meter.Track data-slot="meter-track" className={trackClassName}>
        <Meter.Indicator
          data-slot="meter-indicator"
          className={cn(indicatorClassName, indicatorTones[tone])}
        />
      </Meter.Track>
    </Meter.Root>
  )
}

export function LevelMeterLabel({ className, ...props }: Meter.Label.Props) {
  return (
    <Meter.Label data-slot="meter-label" className={cn(labelClassName, className)} {...props} />
  )
}

export function LevelMeterValue({ className, ...props }: Meter.Value.Props) {
  return (
    <Meter.Value data-slot="meter-value" className={cn(valueClassName, className)} {...props} />
  )
}

/** Progress toward a known end, such as a recording limit. */
export function ToneProgress({
  tone = "primary",
  className,
  children,
  ...props
}: Progress.Root.Props & { readonly tone?: Tone }) {
  return (
    <Progress.Root data-slot="progress" className={cn(rootClassName, className)} {...props}>
      {children}
      <Progress.Track data-slot="progress-track" className={trackClassName}>
        <Progress.Indicator
          data-slot="progress-indicator"
          className={cn(indicatorClassName, indicatorTones[tone])}
        />
      </Progress.Track>
    </Progress.Root>
  )
}

export function ToneProgressLabel({ className, ...props }: Progress.Label.Props) {
  return (
    <Progress.Label
      data-slot="progress-label"
      className={cn(labelClassName, className)}
      {...props}
    />
  )
}

export function ToneProgressValue({ className, ...props }: Progress.Value.Props) {
  return (
    <Progress.Value
      data-slot="progress-value"
      className={cn(valueClassName, className)}
      {...props}
    />
  )
}
