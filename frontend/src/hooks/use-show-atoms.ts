import { useAtom, useAtomSuspense } from "@effect/atom-react"
import { Cause, Exit, Option } from "effect"
import { AsyncResult, type Atom } from "effect/reactivity"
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
  const result = useAtomSuspense(atom, { includeFailure: true })
  if (AsyncResult.isSuccess(result)) return result.value
  return Option.getOrThrowWith(result.previousSuccess, () => Cause.squash(result.cause)).value
}

/**
 * Runs a mutation atom. `mutate` resolves with the `Exit` and never rejects.
 * Failures show an error toast, and successes call `onSuccess`.
 */
export function useShowMutation<Arg, A, E>(
  atom: Atom.AtomResultFn<Arg, A, E>,
  onSuccess?: (value: A, arg: Arg) => void,
) {
  const [result, run] = useAtom(atom, { mode: "promiseExit" })
  const mutate = async (arg: Arg) => {
    const exit = await run(arg)
    if (Exit.isSuccess(exit)) {
      onSuccess?.(exit.value, arg)
    } else {
      toast.error(causeMessage(exit.cause))
    }
    return exit
  }
  return { pending: result.waiting, mutate }
}
