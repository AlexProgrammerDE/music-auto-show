import { describe, expect, it } from "bun:test"

import { Cause, Effect, Record, Schema } from "effect"

import { effectTest } from "@/tests/effect-test"

import oxlintConfigSource from "../.oxlintrc.json?raw"

// Lower these numbers when you remove an exception. They may never go up.
const BASELINE = {
  contractAllowances: 9,
  arbitraryValueAllowances: 0,
  shadcnOverrideFiles: 0,
  applyArbitraryValues: 0,
  applyPaletteColors: 0,
} as const

const REQUIRED_DENY = ["[*:*", "*-[*:*", "*:[*]:*", "*:*!"]

const Classes = Schema.String.pipe(Schema.Array, Schema.optional)

const RuleOptions = Schema.Struct({
  allow: Classes,
  deny: Classes,
  contracts: Schema.Struct({ pattern: Schema.String, allow: Classes, deny: Classes }).pipe(
    Schema.Array,
    Schema.optional,
  ),
})

const OxlintConfig = Schema.Struct({
  rules: Schema.Struct({
    "shadcn/no-restyle": Schema.Tuple([Schema.String, RuleOptions]),
    "shadcn/no-arbitrary-values": Schema.Tuple([Schema.String, RuleOptions]),
  }),
  overrides: Schema.Array(
    Schema.Struct({
      files: Schema.Array(Schema.String),
      rules: Schema.Record(Schema.String, Schema.Unknown),
    }),
  ),
})

// The config is JSONC. Its comments always sit on their own lines.
const policy = Schema.decodeEffect(Schema.fromJsonString(OxlintConfig))(
  oxlintConfigSource.replaceAll(/^\s*\/\/.*$/gmu, ""),
).pipe(
  Effect.map((config) => {
    const [, restyle] = config.rules["shadcn/no-restyle"]
    const [, arbitraryValues] = config.rules["shadcn/no-arbitrary-values"]
    return { restyle, arbitraryValues, contracts: restyle.contracts ?? [], config }
  }),
)

// The shadcn rules cannot see classes inside CSS @apply, so count those separately.
const paletteColor =
  /^(?:bg|text|border(?:-[xytrbles])?|ring(?:-offset)?|outline|fill|stroke|from|via|to|divide|placeholder|caret|accent|decoration|shadow|inset-shadow)-(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}|black|white)(?:\/\d+)?$/u
const arbitraryColor = /^[a-z-]+-\[(?:#|rgb|hsl|oklch|oklab|lab|lch|color)/u

/** Removes variants such as `md:` or `[&>p]:` and the important modifier from a class. */
function utilityOf(className: string) {
  let depth = 0
  let start = 0
  for (let index = 0; index < className.length; index++) {
    const character = className[index]
    if (character === "[" || character === "(") depth++
    else if (character === "]" || character === ")") depth--
    else if (character === ":" && depth === 0) start = index + 1
  }
  return className.slice(start).replaceAll(/^!|!$/gu, "").replace(/^-/u, "")
}

function measureApplyExceptions(css: string) {
  const classes = [...css.matchAll(/@apply\s+([^;]+);/gu)].flatMap((match) =>
    (match[1] ?? "")
      .split(/\s+/u)
      .filter(Boolean)
      .map((className) => utilityOf(className)),
  )
  return {
    applyArbitraryValues: classes.filter((utility) => utility.includes("[")).length,
    applyPaletteColors: classes.filter(
      (utility) => paletteColor.test(utility) || arbitraryColor.test(utility),
    ).length,
  }
}

// Vitest turns CSS imports into empty strings, so read the stylesheets from disk.
const sourceDirectory = new URL(".", import.meta.url)
const stylesheets = Effect.promise(() =>
  Array.fromAsync(new Bun.Glob("**/*.css").scan({ cwd: sourceDirectory.pathname })),
).pipe(
  Effect.flatMap((files) =>
    Effect.forEach(
      files,
      (file) =>
        Effect.tryPromise({
          try: () => Bun.file(new URL(file, sourceDirectory)).text(),
          catch: (cause) => new Cause.UnknownError(cause, "Failed to read text in test"),
        }),
      { concurrency: "unbounded" },
    ),
  ),
  Effect.map((sources) => sources.join("\n")),
)

const nonLayout = (allow: readonly string[] = []) => allow.filter((entry) => entry !== "layout")

describe("UI lint policy", () => {
  effectTest("does not add no-restyle contract allowances", () =>
    Effect.gen(function* () {
      const { contracts } = yield* policy
      const total = contracts.flatMap((contract) => nonLayout(contract.allow)).length
      expect(total).toBeLessThanOrEqual(BASELINE.contractAllowances)
    }),
  )

  effectTest("does not add no-arbitrary-values allowances", () =>
    Effect.gen(function* () {
      const { arbitraryValues } = yield* policy
      expect(nonLayout(arbitraryValues.allow).length).toBeLessThanOrEqual(
        BASELINE.arbitraryValueAllowances,
      )
    }),
  )

  effectTest("does not add per-file shadcn overrides", () =>
    Effect.gen(function* () {
      const { config } = yield* policy
      const files = config.overrides
        .filter((override) =>
          Record.keys(override.rules).some((rule) => rule.startsWith("shadcn/")),
        )
        .flatMap((override) => override.files)
      expect(files.length).toBeLessThanOrEqual(BASELINE.shadcnOverrideFiles)
    }),
  )

  effectTest("denies arbitrary variants and important modifiers by default", () =>
    Effect.gen(function* () {
      const { restyle } = yield* policy
      expect(restyle.deny).toStrictEqual(REQUIRED_DENY)
    }),
  )

  effectTest("keeps the deny list on every contract", () =>
    Effect.gen(function* () {
      const { contracts } = yield* policy
      const weakened = contracts
        .filter((contract) => contract.deny !== undefined)
        .map((contract) => contract.pattern)
      expect(weakened).toStrictEqual([])
    }),
  )

  effectTest("does not add arbitrary values or palette colors inside @apply", () =>
    Effect.gen(function* () {
      const sources = yield* stylesheets
      expect(sources).not.toBe("")
      const counts = measureApplyExceptions(sources)
      expect(counts.applyArbitraryValues).toBeLessThanOrEqual(BASELINE.applyArbitraryValues)
      expect(counts.applyPaletteColors).toBeLessThanOrEqual(BASELINE.applyPaletteColors)
    }),
  )

  it("counts arbitrary values and palette colors inside @apply", () => {
    const clean = ".a { @apply bg-background text-foreground md:min-w-80; }"
    expect(measureApplyExceptions(clean)).toStrictEqual({
      applyArbitraryValues: 0,
      applyPaletteColors: 0,
    })
    expect(
      measureApplyExceptions(`${clean}
        .b {
          @apply hover:bg-gray-100 text-white/80 !border-red-500 [&>p]:mt-2;
          @apply w-[13px] dark:bg-[#fff];
        }`),
    ).toStrictEqual({ applyArbitraryValues: 2, applyPaletteColors: 4 })
  })
})
