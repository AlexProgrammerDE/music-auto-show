import { clone, create } from "@bufbuild/protobuf"
import { useAtomRefresh } from "@effect/atom-react"
import {
  ArrowClockwiseIcon,
  DownloadSimpleIcon,
  FilePlusIcon,
  FloppyDiskIcon,
  UploadSimpleIcon,
} from "@phosphor-icons/react"
import { useForm } from "@tanstack/react-form"
import { createFileRoute } from "@tanstack/react-router"
import { Effect, Number as EffectNumber, Option, Schema } from "effect"
import { Atom } from "effect/reactivity"
import { useState } from "react"
import { toast } from "sonner"

import { BluetoothReceiverPanel } from "@/components/bluetooth-receiver-panel"
import { ConfirmCredenza } from "@/components/confirm-credenza"
import { PageSkeleton } from "@/components/page-skeleton"
import { SectionPanel } from "@/components/section-panel"
import { SliderNumberField } from "@/components/slider-number-field"
import { Button } from "@/components/ui/button"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  AudioConfigSchema,
  AudioInputMode,
  DmxConfigSchema,
  EffectFixtureMode,
  EffectsConfigSchema,
  MovementMode,
  RotationMode,
  ShowConfigSchema,
  StrobeEffectMode,
  VisualizationMode,
  type ShowConfig,
} from "@/gen/music_auto_show/v1/music_auto_show_pb"
import { useShowMutation, useShowQuery } from "@/hooks/use-show-atoms"
import { enumEntries, formatEnumLabel, formatEnumValue } from "@/lib/format"
import {
  audioDevicesAtom,
  configAtom,
  exportConfigAtom,
  importConfigAtom,
  loadAtoms,
  resetConfigAtom,
  updateConfigAtom,
} from "@/lib/show-atoms"

const audioModes = enumEntries(AudioInputMode)
const visualizationModes = enumEntries(VisualizationMode)
const movementModes = enumEntries(MovementMode)
const effectFixtureModes = enumEntries(EffectFixtureMode)
const rotationModes = enumEntries(RotationMode)
const strobeModes = enumEntries(StrobeEffectMode)

type EnumOption = readonly [string, number]
type SettingsSection = "show" | "audio" | "dmx" | "lighting"

function parseSettingsSection(value: unknown): SettingsSection {
  switch (value) {
    case "audio":
    case "dmx":
    case "lighting": {
      return value
    }
    default: {
      return "show"
    }
  }
}

function cleanFloat(value: number) {
  return EffectNumber.round(value, 3)
}

function configFormValues(config: ShowConfig) {
  return {
    name: config.name,
    dmxPort: config.dmx?.port ?? "auto",
    dmxUniverseSize: config.dmx?.universeSize ?? 512,
    dmxFps: config.dmx?.fps ?? 40,
    dmxSimulate: config.dmx?.simulate ?? false,
    audioMode: config.audio?.mode ?? AudioInputMode.AUTO,
    audioDeviceId: config.audio?.deviceId ?? "",
    audioSimulate: config.audio?.simulate ?? false,
    audioGain: cleanFloat(config.audio?.gain ?? 1),
    beatnetModelPath: config.audio?.beatnetModelPath || "models/beatnet-plus.pt",
    visualizationMode: config.effects?.mode ?? VisualizationMode.ENERGY,
    intensity: cleanFloat(config.effects?.intensity ?? 1),
    forceMaxBrightness: config.effects?.forceMaxBrightness ?? false,
    colorSpeed: cleanFloat(config.effects?.colorSpeed ?? 1),
    beatSensitivity: cleanFloat(config.effects?.beatSensitivity ?? 0.5),
    smoothFactor: cleanFloat(config.effects?.smoothFactor ?? 0.7),
    strobeOnDrop: config.effects?.strobeOnDrop ?? true,
    movementEnabled: config.effects?.movementEnabled ?? true,
    movementSpeed: cleanFloat(config.effects?.movementSpeed ?? 0.5),
    movementMode: config.effects?.movementMode ?? MovementMode.STANDARD,
    effectFixtureMode: config.effects?.effectFixtureMode ?? EffectFixtureMode.BALANCED,
    rotationMode: config.effects?.rotationMode ?? RotationMode.AUTO_MUSIC,
    strobeEffectEnabled: config.effects?.strobeEffectEnabled ?? true,
    strobeEffectMode: config.effects?.strobeEffectMode ?? StrobeEffectMode.AUTO,
    strobeEffectSpeed: cleanFloat(config.effects?.strobeEffectSpeed ?? 0.5),
    harmonyPaletteEnabled: config.effects?.harmonyPaletteEnabled ?? false,
  }
}

// oxlint-disable-next-line unicorn/throw-new-error -- Schema.TaggedError is a factory for the base class.
class ConfigFileReadError extends Schema.TaggedError<
  ConfigFileReadError,
  { readonly brand: unique symbol }
>()("ConfigFileReadError", { message: Schema.String }) {}

/** Opens the file picker. Succeeds with None when no file was chosen. */
const chooseConfigFileAtom = Atom.fn(() =>
  Effect.callback<Option.Option<File>>((resume) => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = "application/json,.json"
    input.addEventListener("change", () => {
      resume(Effect.succeed(Option.fromNullishOr(input.files?.[0])))
    })
    input.addEventListener("cancel", () => {
      resume(Effect.succeedNone)
    })
    input.click()
  }).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.succeedNone,
        onSome: (file) =>
          Effect.tryPromise({
            try: () => file.text(),
            catch: (cause) =>
              ConfigFileReadError.make({
                message: cause instanceof Error ? cause.message : String(cause),
              }),
          }).pipe(Effect.map((json) => Option.some({ json, name: file.name }))),
      }),
    ),
  ),
)

function downloadConfig(json: string, filename: string) {
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }))
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename || "show.json"
  anchor.click()
  URL.revokeObjectURL(url)
}

function EnumSelectField({
  id,
  name,
  label,
  value,
  options,
  onChange,
}: {
  readonly id: string
  readonly name: string
  readonly label: string
  readonly value: number
  readonly options: readonly EnumOption[]
  readonly onChange: (value: number) => void
}) {
  const items = options.map(([optionLabel, optionValue]) => ({
    label: formatEnumLabel(optionLabel),
    value: String(optionValue),
  }))
  const selectedLabel = formatEnumValue(options, value)

  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select
        name={name}
        items={items}
        value={String(value)}
        onValueChange={(next) => {
          onChange(Number(next))
        }}
      >
        <SelectTrigger id={id} className="w-full" title={selectedLabel}>
          <SelectValue>{selectedLabel}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map(([optionLabel, optionValue]) => (
              <SelectItem key={optionLabel} value={String(optionValue)}>
                {formatEnumLabel(optionLabel)}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  )
}

export const Route = createFileRoute("/settings")({
  validateSearch: (search: Record<string, unknown>) => ({
    section: parseSettingsSection(search["section"]),
  }),
  loader: ({ context }) => loadAtoms(context.registry, [configAtom, audioDevicesAtom]),
  pendingComponent: PageSkeleton,
  component: SettingsPage,
})

function SettingsPage() {
  const config = useShowQuery(configAtom)
  const audioDevices = useShowQuery(audioDevicesAtom)
  const refreshAudioDevices = useAtomRefresh(audioDevicesAtom)
  const { section } = Route.useSearch()
  const navigate = Route.useNavigate()
  const [resetOpen, setResetOpen] = useState(false)
  const [pendingImport, setPendingImport] = useState<{
    readonly json: string
    readonly name: string
  }>()
  const chooseConfigFile = useShowMutation(chooseConfigFileAtom, (selected) => {
    if (Option.isSome(selected)) setPendingImport(selected.value)
  })
  const saveMutation = useShowMutation(updateConfigAtom, () => {
    toast.success("Show configuration saved")
  })

  const form = useForm({
    defaultValues: configFormValues(config),
    onSubmit: ({ value }) => {
      const next = clone(ShowConfigSchema, config)
      next.name = value.name.trim()
      next.dmx = create(DmxConfigSchema, {
        port: value.dmxPort.trim(),
        universeSize: value.dmxUniverseSize,
        fps: value.dmxFps,
        simulate: value.dmxSimulate,
      })
      next.audio = create(AudioConfigSchema, {
        mode: value.audioMode,
        deviceId: value.audioDeviceId,
        simulate: value.audioSimulate,
        gain: value.audioGain,
        beatnetModelPath: value.beatnetModelPath,
      })
      next.effects = create(EffectsConfigSchema, {
        mode: value.visualizationMode,
        intensity: value.intensity,
        forceMaxBrightness: value.forceMaxBrightness,
        colorSpeed: value.colorSpeed,
        beatSensitivity: value.beatSensitivity,
        smoothFactor: value.smoothFactor,
        strobeOnDrop: value.strobeOnDrop,
        movementEnabled: value.movementEnabled,
        movementSpeed: value.movementSpeed,
        movementMode: value.movementMode,
        effectFixtureMode: value.effectFixtureMode,
        rotationMode: value.rotationMode,
        strobeEffectEnabled: value.strobeEffectEnabled,
        strobeEffectMode: value.strobeEffectMode,
        strobeEffectSpeed: value.strobeEffectSpeed,
        harmonyPaletteEnabled: value.harmonyPaletteEnabled,
      })
      return saveMutation.mutate(next)
    },
  })

  const applyLoadedConfig = (saved: ShowConfig, message: string) => {
    form.reset(configFormValues(saved))
    setResetOpen(false)
    setPendingImport(undefined)
    toast.success(message)
  }

  const importMutation = useShowMutation(importConfigAtom, (saved) => {
    applyLoadedConfig(saved, `Loaded ${saved.name}`)
  })

  const resetMutation = useShowMutation(resetConfigAtom, (saved) => {
    applyLoadedConfig(saved, "New show configuration created")
  })

  const exportMutation = useShowMutation(exportConfigAtom, ({ json, filename }) => {
    downloadConfig(json, filename)
    toast.success(`Saved ${filename}`)
  })

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-heading text-xl font-semibold tracking-tight text-balance">
            Show Settings
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Audio capture, BeatNet+, lighting behavior, and hardware output.
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={importMutation.pending}
            onClick={() => {
              void chooseConfigFile.mutate()
            }}
          >
            {importMutation.pending ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <UploadSimpleIcon data-icon="inline-start" aria-hidden="true" />
            )}
            {importMutation.pending ? "Loading…" : "Load"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={exportMutation.pending}
            onClick={() => {
              void exportMutation.mutate()
            }}
          >
            {exportMutation.pending ? (
              <Spinner data-icon="inline-start" />
            ) : (
              <DownloadSimpleIcon data-icon="inline-start" aria-hidden="true" />
            )}
            {exportMutation.pending ? "Exporting…" : "Export"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setResetOpen(true)
            }}
          >
            <FilePlusIcon data-icon="inline-start" aria-hidden="true" /> New
          </Button>
          <form.Subscribe
            selector={(state) => [state.canSubmit, state.isSubmitting, state.isDirty] as const}
          >
            {([canSubmit, isSubmitting, isDirty]) => {
              const saving = isSubmitting || saveMutation.pending
              return (
                <Button type="submit" disabled={!canSubmit || saving}>
                  {saving ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <FloppyDiskIcon data-icon="inline-start" aria-hidden="true" />
                  )}
                  {saving ? "Saving…" : isDirty ? "Save Changes" : "Save Settings"}
                </Button>
              )
            }}
          </form.Subscribe>
        </div>
      </div>

      <Tabs
        value={section}
        onValueChange={(value) => {
          void navigate({ search: { section: parseSettingsSection(value) }, replace: true })
        }}
      >
        <TabsList variant="line" className="max-w-full justify-start overflow-x-auto">
          <TabsTrigger type="button" value="show">
            Show
          </TabsTrigger>
          <TabsTrigger type="button" value="audio">
            Audio
          </TabsTrigger>
          <TabsTrigger type="button" value="dmx">
            DMX
          </TabsTrigger>
          <TabsTrigger type="button" value="lighting">
            Lighting
          </TabsTrigger>
        </TabsList>

        <TabsContent value="show">
          <SectionPanel title="Show" description="The configuration file identity">
            <FieldGroup inset className="max-w-xl">
              <form.Field
                name="name"
                validators={{
                  onChange: ({ value }) => (value.trim() ? undefined : "Name is required"),
                }}
              >
                {(field) => {
                  const invalid = field.state.meta.isTouched && !field.state.meta.isValid
                  return (
                    <Field data-invalid={invalid}>
                      <FieldLabel htmlFor={field.name}>Show name</FieldLabel>
                      <Input
                        id={field.name}
                        name={field.name}
                        autoComplete="off"
                        aria-invalid={invalid}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(event) => {
                          field.handleChange(event.target.value)
                        }}
                      />
                      {invalid ? (
                        <FieldError>{field.state.meta.errors.map(String).join(", ")}</FieldError>
                      ) : null}
                    </Field>
                  )
                }}
              </form.Field>
            </FieldGroup>
          </SectionPanel>
        </TabsContent>

        <TabsContent value="audio">
          <SectionPanel
            title="Audio Input"
            description="System audio, Bluetooth receiver, microphone, or simulation"
            action={
              <Button type="button" size="sm" variant="ghost" onClick={refreshAudioDevices}>
                <ArrowClockwiseIcon data-icon="inline-start" aria-hidden="true" /> Refresh Devices
              </Button>
            }
          >
            <FieldGroup inset className="grid sm:grid-cols-2">
              <form.Field name="audioMode">
                {(field) => (
                  <EnumSelectField
                    id={`${field.name}-trigger`}
                    name={field.name}
                    label="Input mode"
                    value={field.state.value}
                    options={audioModes}
                    onChange={field.handleChange}
                  />
                )}
              </form.Field>
              <form.Subscribe selector={(state) => state.values.audioMode}>
                {(audioMode) => {
                  if (audioMode === AudioInputMode.BLUETOOTH_RECEIVER) {
                    return <BluetoothReceiverPanel />
                  }
                  if (
                    audioMode !== AudioInputMode.MANUAL_DEVICE &&
                    audioMode !== AudioInputMode.PIPEWIRE_SINK
                  ) {
                    const description =
                      audioMode === AudioInputMode.MICROPHONE
                        ? "Captures the default audio input."
                        : audioMode === AudioInputMode.SYSTEM_AUDIO
                          ? "Captures the current default system output and follows output changes."
                          : "Captures system output when the host supports it, then falls back to the default input."
                    return (
                      <Field>
                        <FieldLabel>Capture routing</FieldLabel>
                        <FieldDescription>{description}</FieldDescription>
                      </Field>
                    )
                  }

                  const automaticOption = {
                    id: "",
                    label:
                      audioMode === AudioInputMode.PIPEWIRE_SINK
                        ? "Default system output"
                        : "Default audio input",
                  }
                  const deviceOptions = [
                    automaticOption,
                    ...audioDevices
                      .filter(
                        (device) =>
                          audioMode !== AudioInputMode.PIPEWIRE_SINK ||
                          (device.hostApi === "pipewire" && device.deviceType === "monitor"),
                      )
                      .map((device) => ({
                        id: device.id,
                        label: `${device.name} · ${device.hostApi}`,
                      })),
                  ]

                  return (
                    <form.Field name="audioDeviceId">
                      {(field) => {
                        const selected =
                          deviceOptions.find((option) => option.id === field.state.value) ??
                          automaticOption
                        return (
                          <Field>
                            <FieldLabel htmlFor={field.name}>Capture device</FieldLabel>
                            <Combobox
                              items={deviceOptions}
                              value={selected}
                              itemToStringLabel={(option) => option.label}
                              itemToStringValue={(option) => option.id}
                              isItemEqualToValue={(option, value) => option.id === value.id}
                              onValueChange={(option) => {
                                field.handleChange(option?.id ?? "")
                              }}
                            >
                              <ComboboxInput
                                id={field.name}
                                name={field.name}
                                autoComplete="off"
                                placeholder="Search capture devices…"
                              />
                              <ComboboxContent>
                                <ComboboxEmpty>No capture device found.</ComboboxEmpty>
                                <ComboboxList>
                                  {deviceOptions.map((option) => (
                                    <ComboboxItem key={option.id || "automatic"} value={option}>
                                      {option.label}
                                    </ComboboxItem>
                                  ))}
                                </ComboboxList>
                              </ComboboxContent>
                            </Combobox>
                          </Field>
                        )
                      }}
                    </form.Field>
                  )
                }}
              </form.Subscribe>
              <form.Field name="audioGain">
                {(field) => (
                  <Field>
                    <FieldLabel htmlFor={field.name}>Input gain</FieldLabel>
                    <InputGroup>
                      <InputGroupInput
                        id={field.name}
                        name={field.name}
                        type="number"
                        inputMode="decimal"
                        autoComplete="off"
                        min={0.1}
                        max={5}
                        step={0.05}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(event) => {
                          field.handleChange(event.target.valueAsNumber)
                        }}
                      />
                      <InputGroupAddon align="inline-end">×</InputGroupAddon>
                    </InputGroup>
                  </Field>
                )}
              </form.Field>
              <form.Field name="beatnetModelPath">
                {(field) => (
                  <Field className="sm:col-span-2">
                    <FieldLabel htmlFor={field.name}>BeatNet+ checkpoint</FieldLabel>
                    <Input
                      id={field.name}
                      name={field.name}
                      autoComplete="off"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) => {
                        field.handleChange(event.target.value)
                      }}
                    />
                    <FieldDescription>
                      The checkpoint stays outside the binary and loads through native Rust
                      inference.
                    </FieldDescription>
                  </Field>
                )}
              </form.Field>
              <form.Field name="audioSimulate">
                {(field) => (
                  <Field orientation="horizontal" className="sm:col-span-2">
                    <FieldContent>
                      <FieldLabel htmlFor={field.name}>Simulate audio</FieldLabel>
                      <FieldDescription>
                        Generate deterministic audio features without capture hardware.
                      </FieldDescription>
                    </FieldContent>
                    <Switch
                      id={field.name}
                      checked={field.state.value}
                      onCheckedChange={field.handleChange}
                    />
                  </Field>
                )}
              </form.Field>
            </FieldGroup>
          </SectionPanel>
        </TabsContent>

        <TabsContent value="dmx">
          <SectionPanel title="DMX Output" description="Open DMX USB or simulation mode">
            <FieldGroup inset className="grid sm:grid-cols-2">
              <form.Field name="dmxPort">
                {(field) => (
                  <Field className="sm:col-span-2">
                    <FieldLabel htmlFor={field.name}>Serial port</FieldLabel>
                    <Input
                      id={field.name}
                      name={field.name}
                      autoComplete="off"
                      value={field.state.value}
                      placeholder="auto…"
                      onBlur={field.handleBlur}
                      onChange={(event) => {
                        field.handleChange(event.target.value)
                      }}
                    />
                    <FieldDescription>
                      Use auto to discover a compatible USB serial interface.
                    </FieldDescription>
                  </Field>
                )}
              </form.Field>
              <form.Field name="dmxUniverseSize">
                {(field) => (
                  <Field>
                    <FieldLabel htmlFor={field.name}>Universe size</FieldLabel>
                    <InputGroup>
                      <InputGroupInput
                        id={field.name}
                        name={field.name}
                        type="number"
                        inputMode="numeric"
                        autoComplete="off"
                        min={1}
                        max={512}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(event) => {
                          field.handleChange(event.target.valueAsNumber)
                        }}
                      />
                      <InputGroupAddon align="inline-end">channels</InputGroupAddon>
                    </InputGroup>
                  </Field>
                )}
              </form.Field>
              <form.Field name="dmxFps">
                {(field) => (
                  <Field>
                    <FieldLabel htmlFor={field.name}>Refresh rate</FieldLabel>
                    <InputGroup>
                      <InputGroupInput
                        id={field.name}
                        name={field.name}
                        type="number"
                        inputMode="numeric"
                        autoComplete="off"
                        min={1}
                        max={44}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(event) => {
                          field.handleChange(event.target.valueAsNumber)
                        }}
                      />
                      <InputGroupAddon align="inline-end">FPS</InputGroupAddon>
                    </InputGroup>
                  </Field>
                )}
              </form.Field>
              <form.Field name="dmxSimulate">
                {(field) => (
                  <Field orientation="horizontal" className="sm:col-span-2">
                    <FieldContent>
                      <FieldLabel htmlFor={field.name}>Simulate DMX</FieldLabel>
                      <FieldDescription>
                        Run the effects pipeline without opening a serial port.
                      </FieldDescription>
                    </FieldContent>
                    <Switch
                      id={field.name}
                      checked={field.state.value}
                      onCheckedChange={field.handleChange}
                    />
                  </Field>
                )}
              </form.Field>
            </FieldGroup>
          </SectionPanel>
        </TabsContent>

        <TabsContent value="lighting">
          <SectionPanel
            title="Lighting Effects"
            description="Faithful controls for visualization and movement algorithms"
          >
            <FieldSet inset>
              <FieldLegend variant="label">Programs</FieldLegend>
              <FieldGroup className="grid md:grid-cols-2 xl:grid-cols-4">
                <form.Field name="visualizationMode">
                  {(field) => (
                    <EnumSelectField
                      id={`${field.name}-trigger`}
                      name={field.name}
                      label="Visualization"
                      value={field.state.value}
                      options={visualizationModes}
                      onChange={field.handleChange}
                    />
                  )}
                </form.Field>
                <form.Field name="movementMode">
                  {(field) => (
                    <EnumSelectField
                      id={`${field.name}-trigger`}
                      name={field.name}
                      label="Movement"
                      value={field.state.value}
                      options={movementModes}
                      onChange={field.handleChange}
                    />
                  )}
                </form.Field>
                <form.Field name="effectFixtureMode">
                  {(field) => (
                    <EnumSelectField
                      id={`${field.name}-trigger`}
                      name={field.name}
                      label="Fixture balance"
                      value={field.state.value}
                      options={effectFixtureModes}
                      onChange={field.handleChange}
                    />
                  )}
                </form.Field>
                <form.Field name="rotationMode">
                  {(field) => (
                    <EnumSelectField
                      id={`${field.name}-trigger`}
                      name={field.name}
                      label="Rotation"
                      value={field.state.value}
                      options={rotationModes}
                      onChange={field.handleChange}
                    />
                  )}
                </form.Field>
                <form.Field name="strobeEffectMode">
                  {(field) => (
                    <EnumSelectField
                      id={`${field.name}-trigger`}
                      name={field.name}
                      label="Strobe program"
                      value={field.state.value}
                      options={strobeModes}
                      onChange={field.handleChange}
                    />
                  )}
                </form.Field>
              </FieldGroup>
            </FieldSet>

            <FieldSet variant="divided" inset>
              <FieldLegend variant="label">Response</FieldLegend>
              <FieldGroup className="grid md:grid-cols-2 xl:grid-cols-3">
                <form.Field name="intensity">
                  {(field) => (
                    <SliderNumberField
                      id={field.name}
                      name={field.name}
                      label="Intensity"
                      value={field.state.value}
                      min={0}
                      max={1}
                      step={0.05}
                      displayScale={100}
                      unit="%"
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                    />
                  )}
                </form.Field>
                <form.Field name="colorSpeed">
                  {(field) => (
                    <SliderNumberField
                      id={field.name}
                      name={field.name}
                      label="Color speed"
                      value={field.state.value}
                      min={0.1}
                      max={10}
                      step={0.1}
                      unit="×"
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                    />
                  )}
                </form.Field>
                <form.Field name="beatSensitivity">
                  {(field) => (
                    <SliderNumberField
                      id={field.name}
                      name={field.name}
                      label="Beat sensitivity"
                      value={field.state.value}
                      min={0}
                      max={1}
                      step={0.05}
                      displayScale={100}
                      unit="%"
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                    />
                  )}
                </form.Field>
                <form.Field name="smoothFactor">
                  {(field) => (
                    <SliderNumberField
                      id={field.name}
                      name={field.name}
                      label="Smoothing"
                      value={field.state.value}
                      min={0}
                      max={1}
                      step={0.05}
                      displayScale={100}
                      unit="%"
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                    />
                  )}
                </form.Field>
                <form.Field name="movementSpeed">
                  {(field) => (
                    <SliderNumberField
                      id={field.name}
                      name={field.name}
                      label="Movement speed"
                      value={field.state.value}
                      min={0}
                      max={1}
                      step={0.01}
                      displayScale={100}
                      unit="%"
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                    />
                  )}
                </form.Field>
                <form.Field name="strobeEffectSpeed">
                  {(field) => (
                    <SliderNumberField
                      id={field.name}
                      name={field.name}
                      label="Strobe speed"
                      value={field.state.value}
                      min={0}
                      max={1}
                      step={0.01}
                      displayScale={100}
                      unit="%"
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                    />
                  )}
                </form.Field>
              </FieldGroup>
            </FieldSet>

            <FieldGroup variant="divided" className="grid md:grid-cols-2 xl:grid-cols-4">
              {(
                [
                  [
                    "forceMaxBrightness",
                    "Maximum brightness",
                    "Force the master intensity channel to full.",
                  ],
                  ["strobeOnDrop", "Strobe on drop", "Trigger strobe accents on musical drops."],
                  [
                    "movementEnabled",
                    "Movement enabled",
                    "Drive pan and tilt from the movement algorithm.",
                  ],
                  [
                    "strobeEffectEnabled",
                    "Effect program",
                    "Enable the fixture-specific strobe effect channel.",
                  ],
                  [
                    "harmonyPaletteEnabled",
                    "Harmony palette",
                    "Steer color from the detected key when harmonic confidence is stable.",
                  ],
                ] as const
              ).map(([name, label, description]) => (
                <form.Field key={name} name={name}>
                  {(field) => (
                    <Field
                      orientation="horizontal"
                      className="p-4 md:max-xl:odd:border-r xl:not-nth-4:not-last:border-r"
                    >
                      <FieldContent>
                        <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
                        <FieldDescription>{description}</FieldDescription>
                      </FieldContent>
                      <Switch
                        id={field.name}
                        checked={field.state.value}
                        onCheckedChange={field.handleChange}
                      />
                    </Field>
                  )}
                </form.Field>
              ))}
            </FieldGroup>
          </SectionPanel>
        </TabsContent>
      </Tabs>

      <ConfirmCredenza
        open={pendingImport !== undefined}
        title={`Load ${pendingImport?.name ?? "configuration"}?`}
        description="This replaces the active show configuration and discards unsaved form changes."
        confirmLabel="Load Configuration"
        icon={<UploadSimpleIcon aria-hidden="true" />}
        pending={importMutation.pending}
        onOpenChange={(open) => {
          if (!open) setPendingImport(undefined)
        }}
        onConfirm={() => {
          if (pendingImport) void importMutation.mutate(pendingImport.json)
        }}
      />
      <ConfirmCredenza
        open={resetOpen}
        title="Create a new show?"
        description="This replaces the active configuration on disk with the Rust defaults."
        confirmLabel="Create New Show"
        icon={<FilePlusIcon aria-hidden="true" />}
        pending={resetMutation.pending}
        onOpenChange={setResetOpen}
        onConfirm={() => {
          void resetMutation.mutate()
        }}
      />
    </form>
  )
}
