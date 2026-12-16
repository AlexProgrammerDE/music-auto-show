import { useAtomSet, useAtomSuspense, useAtomValue } from "@effect/atom-react"
import { Cause, Effect, Exit, Option } from "effect"
import { AsyncResult, Atom } from "effect/reactivity"
import { useMemo } from "react"
import { toast } from "sonner"

/** The message of the error that a failed atom or mutation reports. */
export function causeMessage(cause: Cause.Cause<unknown>) {
  const error = Cause.squash(cause)
  return error instanceof Error ? error.message : String(error)
}

/**
 * Reads a query atom through Suspense. When a refresh fails after an earlier
 * success, it keeps the earlier value. Without one, the route error boundary
 * gets the failure.
 */
export function useShowQuery<A, E>(atom: Atom.Atom<AsyncResult.AsyncResult<A, E>>): A {
  const retained = useMemo(
    () =>
      atom.pipe(
        Atom.map((result) =>
          AsyncResult.isFailure(result) && Option.isSome(result.previousSuccess)
            ? result.previousSuccess.value
            : result,
        ),
      ),
    [atom],
  )
  return useAtomSuspense(retained).value
}

type MutationRequest<Arg, A> = {
  readonly arg: Arg
  readonly onSuccess: ((value: A, arg: Arg) => void) | undefined
}

/**
 * Wraps a mutation atom. A run sets the mutation, waits for its result, and
 * reports it: a success calls `onSuccess`, and a failure shows an error toast.
 */
export function reportingMutationAtom<Arg, A, E>(atom: Atom.AtomResultFn<Arg, A, E>) {
  return Atom.fn((request: MutationRequest<Arg, A>, get) =>
    get.setResult(atom, request.arg).pipe(
      Effect.onExit((exit) =>
        Effect.sync(() => {
          if (Exit.isSuccess(exit)) {
            request.onSuccess?.(exit.value, request.arg)
          } else {
            toast.error(causeMessage(exit.cause))
          }
        }),
      ),
    ),
  )
}

/**
 * Runs a mutation atom. `mutate` resolves with the `Exit` and never rejects.
 * Failures show an error toast, and successes call `onSuccess`. `pending`
 * follows the mutation atom, so hooks that share one atom share it too.
 */
export function useShowMutation<Arg, A, E>(
  atom: Atom.AtomResultFn<Arg, A, E>,
  onSuccess?: (value: A, arg: Arg) => void,
) {
  const result = useAtomValue(atom)
  const reporting = useMemo(() => reportingMutationAtom(atom), [atom])
  const run = useAtomSet(reporting, { mode: "promiseExit" })
  const mutate = (arg: Arg) => run({ arg, onSuccess })
  return { pending: result.waiting, mutate }
}
