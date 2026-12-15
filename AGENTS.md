# AGENTS.md

## Required Lefthook setup

- Use Lefthook as the default Git hook manager for this repository.
- Before other project work, install the dependencies needed by the hooks.
- From the repository root, run `bunx --no-install lefthook install`.
- Run `bunx --no-install lefthook validate` and `bunx --no-install lefthook check-install` successfully.
- Make sure that Git's effective hook directory contains executable Lefthook hooks, including every configured commit hook.
- If hooks are missing, outdated, disabled, or fail installation checks, refuse all other project work.
- While blocked, only perform the setup and diagnostics needed to install and verify the hooks.
- Never bypass hooks with `--no-verify`, `-n`, environment variables, or configuration changes.
- Let the hooks finish and fix failures before committing or pushing.

## Project

Music Auto Show is a Rust service with an embedded Vite SPA. Rust captures and analyzes audio, runs native BeatNet+ inference, ports the original lighting algorithms, drives DMX, and exposes protobuf services through tonic-web. The React SPA consumes that API with Buf-generated types and Connect gRPC-Web.

The repository must remain Rust and TypeScript only. Do not reintroduce Python, NiceGUI, madmom, PyInstaller, Conda, or pip-based runtime paths.

## Git

- Use `type: subject` or `type(scope): subject` on the first line. Put `!` before the colon for a breaking change.
- The `commit-msg` hook accepts `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, `build`, `perf`, `style`, and `revert`.
- Git subjects that start with `Merge `, `Revert "`, `fixup! `, `squash! `, or `amend! ` also pass.
- Keep the subject imperative and concise.
- Do not create a branch unless the user explicitly asks.
- Never bypass commit hooks or Lefthook. Do not use `-n`.
- Preserve unrelated worktree changes.

## Commands

```bash
# Install dependencies
bun install --frozen-lockfile
bun install --cwd frontend --frozen-lockfile

# Run with simulated audio and DMX
cargo run -- --simulate

# Run the frontend dev server against Rust on port 3000
bun run frontend:dev

# Full validation
bun run check

# Release build with the SPA embedded
bun run build
```

Targeted checks:

```bash
bun run proto:format
bun run proto:lint
bun run proto:generate
bun run --cwd frontend format:check
bun run --cwd frontend typecheck
bun run --cwd frontend lint
bun run --cwd frontend test
cargo fmt --all -- --check
cargo test --all-targets
cargo deny --locked check # Requires cargo-deny 0.20.2
```

## Architecture

- `proto/music_auto_show/v1/music_auto_show.proto` is the shared API contract.
- `src/audio.rs` owns capture, analysis, resampling, and recording.
- `src/beatnet.rs` owns BeatNet+ features, inference, and causal decoding.
- `src/effects.rs` owns visualization modes, movement modes, fixture mapping, smoothing, and universe output.
- `src/dmx.rs` owns Open DMX and simulated output.
- `src/grandma2.rs` owns grandMA2 XML parsing, bundled fixture types, feature metadata, and visual geometry.
- `src/config.rs` owns defaults, strict JSON persistence, and fixture patch validation.
- `src/app.rs` owns the runtime lifecycle and snapshot stream.
- `src/api.rs` implements the tonic service.
- `frontend/src/lib/show-api.ts` is the Effect service boundary around Connect.
- `frontend/src/lib/show-atoms.ts` holds the Effect Atom queries, mutations, and route loader helper.
- `frontend/src/routes` contains TanStack Router file routes.

The Vite build is embedded with `rust-embed`. The SPA and gRPC-Web API must continue to work on one production port.

## Rust style

- Use idiomatic Rust 2024 and keep `cargo fmt` clean.
- Represent recoverable runtime failures with `Result` and useful context.
- Clamp all DMX channel output to both the channel range and `0..=255`.
- Keep the real-time path bounded. Avoid blocking work while holding async locks.
- Preserve graceful fallback when audio, media, BeatNet+, or DMX hardware is unavailable.
- Add focused unit tests when changing analysis, decoding, configuration migration, fixture mapping, or DMX behavior.

## Frontend style

- React components use `PascalCase`. Hooks and utilities use `kebab-case` filenames.
- Use TanStack Router, Form, and Table v9 through their current APIs.
- Keep server state in Effect Atom.
- Put asynchronous API behavior behind the Effect `ShowApi` service.
- Use Credenza for every modal flow. Do not consume dialog primitives directly in feature code.
- Style application code with Tailwind utilities and the preset's CSS variables. Do not use raw DOM `style` props for UI styling.
- Canvas colors and coordinates may be calculated directly when they represent live visualization data.
- Use `gap-*`, never `space-*`.
- Never use an array index as a React key. Create or use stable domain identities.
- Use `generateN` for numbered skeleton placeholders.

## shadcn components and generated paths

- Edit `frontend/src/components/ui/**` freely. Turn a repeated pattern into a variant or prop instead of a call-site restyle. Change an existing default only on purpose, and check its other consumers.
- Oxfmt and Oxlint intentionally exclude `frontend/src/components/ui/**`. Keep the shadcn source style there.
- Do not hand-edit `frontend/src/gen/**` or `frontend/src/routeTree.gen.ts`.
- Change protobuf definitions, then run `bun run proto:generate`.
- Let the TanStack Router plugin regenerate the route tree.

## BeatNet+

- Keep inference native. Do not shell out to Python.
- Preserve the official 22,050 Hz, 1,764-sample window, 441-sample hop, 288-feature, convolution, projection, four-layer LSTM, and three-class topology.
- Do not commit checkpoint files. `models/*.pt` and `models/*.pth` are user-supplied because upstream redistribution terms are not provided.
- Degrade visibly when the checkpoint is missing or invalid. The show must still run.

## Effect source reference

Run `bun run prepare` when local Effect source is needed. It clones the reference checkout into `.repos/effect`, which is ignored and must not be committed.

`bun run --cwd frontend lint:effect` runs the type-aware Effect pass with `frontend/.oxlint-effect.json`. It must report zero findings, including warnings. `bun run --cwd frontend lint` runs it too.

The Effect pass also runs three rules on source and tests:

- `effect-native/no-throw`: fail with a `Schema.TaggedError` through `Effect.fail` instead of `throw`.
- `effect-native/no-try`: use `Effect.try`, `Effect.tryPromise`, `Result.try` or `Effect.ensuring` instead of `try`/`catch`/`finally`.
- `promise/prefer-await-to-then`: compose Effects instead of `.then`, `.catch` and `.finally` chains. Ignore the rule's hint about `await`.

The first two come from the oxlint JS plugin in `frontend/lint/effect-native.mjs`. Keep a `throw` or `try` only where an outside API requires it, with a line exception that gives the reason.

## React conventions

- Keep page structure, headings, navigation, labels, and independent content mounted while data loads.
- Show skeletons only for unresolved values, rows, and permission-dependent actions. Do not block a page on its slowest query.

## shadcn/ui

- For shadcn/ui work, use the `shadcn` skill and component documentation.
- Compose existing shadcn/ui components before writing custom primitives. Use `Field`, `InputGroup`, and `Item` where appropriate.

## UI lint policy

`@shadcn/lint` and `better-tailwindcss` in `frontend/.oxlintrc.json` enforce these rules.

- Use component props and variants instead of restyling shadcn/ui components with `className`. Layout classes are allowed.
- When the element passed to `render` needs its own styling, make it an app component instead of styling it inline on the trigger.
- Do not use arbitrary variants such as `[&>li]:border-b` or the important modifier `!`. They usually fight a primitive default.
- Use theme tokens from `frontend/src/index.css` instead of raw or arbitrary values.
- Every lint exception, contract allowance, or per-file override needs a comment that gives the reason.
- `frontend/src/ui-lint-policy.test.ts` fails when the exception lists grow. Lower its baseline when you remove an exception.

## Design skills

- For visual design work, use `frontend-design`.
