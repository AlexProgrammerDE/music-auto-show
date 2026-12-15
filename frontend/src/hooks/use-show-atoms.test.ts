import { afterEach, expect, mock } from "bun:test"

import { Effect, Exit, Schema } from "effect"
import { Atom, AtomRegistry } from "effect/reactivity"

import { effectTest } from "@/tests/effect-test"

const toastError = mock<(message: string) => void>()
await mock.module("sonner", () => ({ toast: { error: toastError } }))
const { reportingMutationAtom } = await import("@/hooks/use-show-atoms")

afterEach(() => {
  toastError.mockClear()
})

// oxlint-disable-next-line unicorn/throw-new-error -- Schema.TaggedError is a factory for the base class.
class NegativeValue extends Schema.TaggedError<NegativeValue, { readonly brand: unique symbol }>()(
  "NegativeValue",
  {
    message: Schema.String,
  },
) {}

const double = Atom.fn((value: number) =>
  value < 0
    ? Effect.fail(NegativeValue.make({ message: `negative: ${value}` }))
    : Effect.succeed(value * 2),
)

function runReporting(arg: number, onSuccess: (value: number, arg: number) => void) {
  return Effect.gen(function* () {
    const registry = AtomRegistry.make()
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        registry.dispose()
      }),
    )
    const reporting = reportingMutationAtom(double)
    registry.mount(reporting)
    registry.set(reporting, { arg, onSuccess })
    return yield* Effect.exit(
      AtomRegistry.getResult(registry, reporting, { suspendOnWaiting: true }),
    )
  })
}

effectTest("a success calls onSuccess with the value and argument", () =>
  Effect.gen(function* () {
    const onSuccess = mock<(value: number, arg: number) => void>()
    const exit = yield* runReporting(2, onSuccess)
    expect(exit).toStrictEqual(Exit.succeed(4))
    expect(onSuccess).toHaveBeenCalledWith(4, 2)
    expect(toastError).not.toHaveBeenCalled()
  }),
)

effectTest("a failure shows its message in a toast and skips onSuccess", () =>
  Effect.gen(function* () {
    const onSuccess = mock<(value: number, arg: number) => void>()
    const exit = yield* runReporting(-1, onSuccess)
    expect(Exit.isFailure(exit)).toBe(true)
    expect(onSuccess).not.toHaveBeenCalled()
    expect(toastError).toHaveBeenCalledWith("negative: -1")
  }),
)
