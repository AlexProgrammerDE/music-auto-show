import { Schema } from "effect"
import { describe, expect, it } from "vitest"

import oxlintConfigSource from "../.oxlintrc.json?raw"

// Lower these numbers when you remove an exception. They may never go up.
const BASELINE = {
  contractAllowances: 36,
  arbitraryValueAllowances: 0,
  shadcnOverrideFiles: 0,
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
const config = Schema.decodeSync(Schema.fromJsonString(OxlintConfig))(
  oxlintConfigSource.replaceAll(/^\s*\/\/.*$/gmu, ""),
)

const nonLayout = (allow: readonly string[] = []) => allow.filter((entry) => entry !== "layout")

const [, restyle] = config.rules["shadcn/no-restyle"]
const [, arbitraryValues] = config.rules["shadcn/no-arbitrary-values"]
const contracts = restyle.contracts ?? []

describe("UI lint policy", () => {
  it("does not add no-restyle contract allowances", () => {
    const total = contracts.flatMap((contract) => nonLayout(contract.allow)).length
    expect(total).toBeLessThanOrEqual(BASELINE.contractAllowances)
  })

  it("does not add no-arbitrary-values allowances", () => {
    expect(nonLayout(arbitraryValues.allow).length).toBeLessThanOrEqual(
      BASELINE.arbitraryValueAllowances,
    )
  })

  it("does not add per-file shadcn overrides", () => {
    const files = config.overrides
      .filter((override) => Object.keys(override.rules).some((rule) => rule.startsWith("shadcn/")))
      .flatMap((override) => override.files)
    expect(files.length).toBeLessThanOrEqual(BASELINE.shadcnOverrideFiles)
  })

  it("denies arbitrary variants and important modifiers by default", () => {
    expect(restyle.deny).toStrictEqual(REQUIRED_DENY)
  })

  it("keeps the deny list on every contract", () => {
    const weakened = contracts
      .filter((contract) => contract.deny !== undefined)
      .map((contract) => contract.pattern)
    expect(weakened).toStrictEqual([])
  })
})
