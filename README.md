# Music Auto Show

Music Auto Show turns live system audio into real-time DMX lighting. A Rust service captures and analyzes audio, runs the original visualization and movement algorithms, drives Open DMX hardware, and serves a bundled Vite single-page app. The browser and gRPC-Web API share one port.

## What is included

- Native BeatNet+ inference with the official 288-feature network shape and causal beat, downbeat, tempo, phase, and bar tracking
- System audio, Bluetooth receiver, microphone, and deterministic simulation inputs through CPAL
- Energy, frequency split, beat pulse, color cycle, rainbow wave, strobe beat, and random flash visualizations
- All movement modes from the original app, including sweeps, circles, figure eight, ballyhoo, fan, chase, strobe position, and crazy movement
- grandMA2 XML fixture definitions for DMX mapping, feature detection, physical movement ranges, and 3D metadata
- Open DMX USB output with auto-discovery, break and mark-after-break timing, live universe inspection, and simulation
- Live waveform, spectrum, five-second spectrogram, frequency meters, stage beams, fixture output, media metadata, and album palette visualizations
- Audio input recording with preview and WAV download
- JSON configuration import, export, and reset through the Rust API
- A Vite SPA built with TanStack Router, Query, Form, Table v9, Effect, shadcn/ui, Tailwind CSS variables, and Credenza

## Requirements

- Rust 1.88 or newer
- Bun 1.3.13 or a compatible newer release
- Network access on the first run if the BeatNet+ checkpoint is not already available

Linux builds need ALSA, udev, and PipeWire development libraries. CPAL builds its native PipeWire backend with bindgen, so Clang is also required. Audio capture does not shell out to command-line utilities.

```bash
# Debian or Ubuntu
sudo apt install clang libasound2-dev libdbus-1-dev libpipewire-0.3-dev libudev-dev pkg-config

# Fedora
sudo dnf install alsa-lib-devel clang dbus-devel pipewire-devel pkgconf-pkg-config systemd-devel

# Arch Linux
sudo pacman -S alsa-lib clang dbus pipewire pkgconf systemd-libs
```

On Linux, add the hardware user to the serial-port group before using Open DMX:

```bash
sudo usermod -a -G dialout "$USER"
```

Log out and back in after changing group membership.

## Install and run

```bash
bun install --frozen-lockfile
bun install --cwd frontend --frozen-lockfile
cargo run --release -- --simulate
```

Open `http://127.0.0.1:3000` on the host, or `http://<host-ip>:3000` from another device on the same network. Simulation exercises audio analysis, the full effects pipeline, live visualizations, and DMX output without hardware.

For real audio and DMX:

```bash
cargo run --release -- --config show.json
```

The service listens on all network interfaces by default. Music Auto Show does not authenticate access to the web UI or API, so expose port 3000 only on a trusted network. Use `--listen 127.0.0.1:3000` when access should stay local to the host.

### Optional Raspberry Pi hotspot

Music Auto Show can provision a dedicated NetworkManager Wi-Fi hotspot without making it part of normal application startup. This is opt-in: running the application normally never changes the host network configuration.

```bash
sudo ./target/release/music-auto-show hotspot enable
./target/release/music-auto-show
```

The setup command generates a strong Wi-Fi password on first use, enables the profile at boot, and prints the Web UI address. The application itself still runs without root privileges. Use `hotspot status`, `hotspot disable`, or `hotspot remove` to manage the dedicated profile.

See [Host the Music Auto Show Wi-Fi network](docs/raspberry-pi-hotspot.md) for Raspberry Pi requirements, custom SSID and adapter options, and recovery steps. Enabling a hotspot can disconnect an SSH session using the same Wi-Fi adapter.

On Linux, Automatic and System Audio capture the current PipeWire default sink and follow later output-device changes. CPAL falls back to its native PulseAudio host, then ALSA, when PipeWire is unavailable. Manual selections are stored as CPAL device IDs instead of display names or PulseAudio source strings.

Bluetooth Receiver makes the host act as a Bluetooth speaker and analyzes the audio sent by a paired phone. On Linux, it controls the system BlueZ adapter and captures the A2DP sink exposed by WirePlumber. `bluetoothd` and the PipeWire BlueZ monitor must be running. This is the supported path on Raspberry Pi OS. On Windows, pair the phone in Bluetooth settings, connect it from the app, and keep the desired playback device selected as the default Windows output. The Settings page reports adapter, pairing, profile, and connection status on both platforms.

The configuration file is created with defaults when it does not exist. The Settings page can replace the active JSON configuration or export a portable copy.

### Fixture files

The fixture library includes clean grandMA2 XML definitions for the PURElight MUVY WashQ 14-channel mode, Showtec Techno Derby, and Lixada LED Mini Butterfly 7-channel mode. These three fixtures are patched by default at channels 1, 5, and 19.

Use **Fixtures → Import grandMA2 XML** to add another fixture type. Imports accept unencrypted `.xml` files up to 2 MB. The server validates the DMX footprint, channel functions, physical ranges, body dimensions, beam emitters, and supported embedded model buffers before saving the XML in the show configuration. XMLP files are encrypted and are not supported.

The XML remains the canonical fixture source. The effects engine maps live values from grandMA2 attributes and channel sets, while the stage preview uses the same file’s dimensions, beam angles, emitter modules, pan and tilt ranges, and embedded mesh data.

### BeatNet+ checkpoint

The binary expects the checkpoint at `models/beatnet-plus.pt` by default. You can select another path in Settings. Before runtime tasks start, the application checks the configured path and downloads the official general-purpose `generic_weights.pt` checkpoint when the file is missing. The download is pinned to a known upstream revision, verified with SHA-256, and moved into place only after verification. Existing checkpoint files are never replaced.

Checkpoint files are intentionally not committed or embedded. The upstream repository does not currently provide a license for redistributing its published weights, so review its terms before use. If the download fails or the configured file is incompatible, the app keeps running and reports the detector error in the live BeatNet+ panel.

## Frontend development

Run the Rust service and Vite dev server in separate terminals:

```bash
cargo run -- --simulate
bun run frontend:dev
```

Open `http://127.0.0.1:5173`. Vite proxies `/api` to the Rust server on port 3000. Production uses one port because `rust-embed` includes `frontend/dist` in the executable and Axum falls back to the SPA shell for client routes. All gRPC-Web methods live below `/api`; every other path belongs to embedded assets or the SPA.

The protobuf contract lives in `proto/music_auto_show/v1/music_auto_show.proto`. Buf generates the TypeScript client definitions used by Connect gRPC-Web:

```bash
bun run proto:format
bun run proto:lint
bun run proto:generate
```

## Validate and build

```bash
# Protobuf, frontend formatting/types/lint/tests, then Rust tests
bun run check

# Build the SPA and embed it in a release binary
bun run build
```

Frontend formatting and linting use Oxfmt and Oxlint. `frontend/src/components/ui/**` is excluded because those files keep the shadcn source style. Edit them freely, and add variants there instead of restyling components at call sites.

## Runtime options

```text
hotspot <COMMAND>             Manage the optional NetworkManager Wi-Fi hotspot
--listen <ADDRESS>            Address for the SPA and gRPC-Web API [default: 0.0.0.0:3000]
--config <PATH>               JSON configuration to load and save [default: config.json]
--simulate                    Use generated audio and in-memory DMX
--shutdown-timeout <SECONDS>  Maximum time to wait for a graceful shutdown [default: 10]
```

Hotspot commands are `enable`, `status`, `disable`, and `remove`. Hotspot management is supported on Linux with NetworkManager and is independent from normal application startup.

The `enable` options can also be supplied through
`MUSIC_AUTO_SHOW_HOTSPOT_SSID`, `MUSIC_AUTO_SHOW_HOTSPOT_PASSWORD`, and
`MUSIC_AUTO_SHOW_HOTSPOT_INTERFACE`.

The same runtime settings can be supplied through `MUSIC_AUTO_SHOW_LISTEN`,
`MUSIC_AUTO_SHOW_CONFIG`, `MUSIC_AUTO_SHOW_SIMULATE`, and
`MUSIC_AUTO_SHOW_SHUTDOWN_TIMEOUT`. Command-line values take precedence. Set
`RUST_LOG` to change logging detail, for example
`RUST_LOG=music_auto_show=debug`.

Ctrl+C shuts the service down gracefully. On Unix, `SIGTERM`, `SIGQUIT`, and
`SIGHUP` do the same. Windows console close, logoff, shutdown, and Ctrl+Break
events are also handled. A second shutdown event or the configured timeout
forces the process to finish.

## Architecture

```text
Audio capture -> Rust analyzer -> BeatNet+ and audio features -> Effects engine -> DMX output
                                      |
                                      v
                              snapshot watch stream
                                      |
                                      v
Vite SPA <- protobuf and gRPC-Web <- tonic-web and Axum <- bundled SPA assets
```

- `src/audio.rs` captures, resamples, analyzes, and records audio.
- `src/beatnet.rs` implements BeatNet+ feature extraction, inference, and causal decoding.
- `src/effects.rs` contains the ported visualization, movement, fixture, and universe algorithms.
- `src/grandma2.rs` parses, validates, and compiles grandMA2 fixture XML for DMX and 3D rendering.
- `src/dmx.rs` owns Open DMX and simulated output.
- `src/app.rs` coordinates runtime state and publishes snapshots.
- `src/api.rs` implements the protobuf service.
- `frontend/src` contains the TanStack and Effect SPA.

See [the migration notes](docs/migration.md) for the parity contract and design decisions.

## License

The application is MIT licensed. BeatNet+ code and checkpoint terms are governed by their upstream project. The checkpoint is downloaded directly from upstream at runtime and is not redistributed with this application.

## Contributing and support

Read [the contribution guide](CONTRIBUTING.md) for development and review.
Use [the support guide](SUPPORT.md) for questions and issue routing.
