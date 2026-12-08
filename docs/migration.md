# Rust and Vite migration

## Outcome

Music Auto Show now runs as one Rust executable. The executable hosts the gRPC-Web API and a Vite SPA on the same address, with the production frontend embedded in the binary. The Python and NiceGUI runtime is no longer part of the repository.

The migration keeps the lighting behavior and operational controls while replacing the implementation boundary:

```text
Before: Python capture, madmom, effects, DMX, NiceGUI
After:  Rust capture, BeatNet+, effects, DMX, tonic-web + Vite SPA
```

## Feature parity contract

| Surface | Rust and Vite implementation |
| --- | --- |
| Audio capture | Native CPAL capture with stable device IDs, PipeWire or PulseAudio sink monitoring on Linux, and WASAPI loopback on Windows |
| Simulation | Deterministic generated audio and an in-memory DMX universe |
| Audio features | Energy, dBFS RMS and peak, clipping, bass, mid, high, logarithmic spectrum, waveform, onset history, 12-bin chroma, key, and confirmed section history |
| Beat tracking | Native [BeatNet+](https://github.com/mjhydri/BeatNet-Plus) feature extraction and inference with causal tempo, phase, meter, beat, downbeat, bar, activation, and tracking-confidence telemetry |
| Visualizations | Energy, frequency split, beat pulse, color cycle, rainbow wave, strobe beat, and random flash |
| Movement | Subtle, standard, dramatic, wall wash, sweep, random, circle, figure eight, ballyhoo, fan, chase, strobe position, and crazy |
| Fixture behavior | Smoothing, intensity scaling, grandMA2 physical pan and tilt ranges, color functions, channel sets, strobe programs, rotation, and blackout |
| Fixture library | Bundled grandMA2 XML for the PURElight MUVY WashQ, Showtec Techno Derby, and Lixada LED Mini Butterfly, plus validated XML import |
| DMX | 512-channel inspection, Open DMX serial output, adapter discovery, status counters, and simulation |
| Media | Cross-platform now-playing metadata and album-art palette extraction |
| Recording | Input check while stopped, 30-second capture, metering, WAV preview, clear, and download |
| Live UI | Meter-aware beat runway, shared-axis spectrum and five-second waterfall, waveform, beat diagnostics, perceptual color mapping, harmonic wheel, confirmed structure timeline, six ambient presets, metadata-driven 3D stage, signal-to-show mapping, fixture reactions, media palette, and I/O status |
| Configuration | Server-side validation, import, export, reset, active-file persistence, grandMA2 fixture files, and fixture patching |

## BeatNet+ boundary

The neural network matches the official model shape:

- 22,050 Hz mono analysis input
- 1,764-sample Hann windows and 441-sample hops
- 144 log-frequency bands plus their positive differences, for 288 features
- convolution, projection, four unidirectional LSTM layers, and three output classes
- causal particle tracking for beat phase and tempo, with a nine-state probability model for meter

The detector uses Candle to read the PyTorch state dictionary directly. It does not launch Python. Checkpoints remain external and are ignored by Git because the upstream BeatNet+ repository does not publish redistribution terms for its weights.

## API and process model

The protobuf file is the source of truth. Tonic implements the Rust service, `tonic-web` accepts gRPC-Web requests, and Buf generates the browser types. Connect's web transport sends binary protobuf messages from the SPA.

Unary calls control the show, persist settings, manage recording, and list devices. A server-streaming call publishes live snapshots. There is no authentication at this stage. The SPA uses `/api` on the current origin, while every non-API path resolves to an embedded asset or the SPA shell, so production traffic stays on one port.

The relevant upstream references are:

- [tonic-web](https://docs.rs/tonic-web/latest/tonic_web/)
- [Buf generated code](https://buf.build/docs/generate/)
- [Connect for web](https://connectrpc.com/docs/web/getting-started/)
- [TanStack Table v9 taking form](https://tanstack.com/blog/tanstack-table-v9-taking-form)
- [Credenza](https://github.com/redpangilinan/credenza)

## Frontend ownership rules

The SPA was initialized from shadcn preset `b2fms620zo`. Files in `frontend/src/components/ui/**` started from that preset and may be customized with variants and props. Application composition, Credenza integration, visualizations, and feature-specific controls live outside that directory.

Tailwind utilities and the preset's CSS variables own application styling. Canvas drawing code may calculate colors and geometry because those values represent live visualization data, not page styling.

Oxfmt and Oxlint skip the upstream UI directory, generated protobuf code, and generated TanStack route tree.

## Fixture and configuration boundary

`src/grandma2.rs` treats grandMA2 XML as the canonical fixture representation. It compiles channel functions into bounded real-time mappings and exposes physical dimensions, emitters, axis ranges, and supported mesh buffers to the browser. Fixture instances in `config.json` only store patch and show-specific settings.

The configuration parser is strict. The removed profile and channel-override schema is not migrated or accepted. Use the Fixtures page to import grandMA2 XML and the Settings page to import or export the current JSON schema.
