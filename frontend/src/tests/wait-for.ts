/** Retries an assertion every 10 ms until it passes or one second has passed. */
export async function waitFor(assertion: () => void, timeoutMs = 1000) {
  const deadline = performance.now() + timeoutMs
  for (;;) {
    try {
      assertion()
      return
    } catch (error) {
      if (performance.now() >= deadline) throw error
    }
    await Bun.sleep(10)
  }
}
