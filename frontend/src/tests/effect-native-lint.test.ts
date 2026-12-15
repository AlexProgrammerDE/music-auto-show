import { expect } from "bun:test"

import { BunServices } from "@effect/platform-bun"
import { Effect, FileSystem, Path, Schema, Stream } from "effect"
import { ChildProcess } from "effect/process"

import { effectTest } from "@/tests/effect-test"

const Report = Schema.Struct({
  diagnostics: Schema.Array(Schema.Struct({ code: Schema.String })),
})

const violations = `export const label = (name: string) => {
  if (name === "") throw new Error("empty name")
  try {
    return name.trim()
  } catch {
    return name
  }
}

export const next = (pending: Promise<string>) => pending.then(label)
`

const clean = `export const label = (name: string) => name
`

// Lints one file with the Effect config and returns the rule codes it reports.
const lint = (source: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const root = path.resolve(import.meta.dirname, "../..")
    const directory = yield* fs.makeTempDirectoryScoped({ prefix: "effect-native-lint-" })
    yield* fs.writeFileString(path.join(directory, "fixture.ts"), source)
    const child = yield* ChildProcess.make(
      path.join(root, "node_modules/.bin/oxlint"),
      ["-c", path.join(root, ".oxlint-effect.json"), "-f", "json", directory],
      { cwd: root },
    )
    const output = yield* child.stdout.pipe(Stream.decodeText, Stream.mkString)
    const report = yield* Schema.decodeEffect(Schema.fromJsonString(Report))(output)
    return report.diagnostics.map((diagnostic) => diagnostic.code).toSorted()
  })

effectTest(
  "the Effect config reports throw, try and Promise chains",
  () =>
    Effect.gen(function* () {
      const codes = yield* lint(violations)
      expect(codes).toStrictEqual([
        "effect-native(no-throw)",
        "effect-native(no-try)",
        "promise(prefer-await-to-then)",
      ])
    }),
  { layer: BunServices.layer },
)

effectTest(
  "the Effect config accepts code without them",
  () =>
    Effect.gen(function* () {
      const codes = yield* lint(clean)
      expect(codes).toStrictEqual([])
    }),
  { layer: BunServices.layer },
)
