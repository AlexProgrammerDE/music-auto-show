import { Crypto, Effect, Layer, PlatformError } from "effect"

/** Effect Crypto backed by the browser Web Crypto API. */
export const browserCryptoLayer = Layer.succeed(Crypto.Crypto)(
  Crypto.make({
    randomBytes: (size) => globalThis.crypto.getRandomValues(new Uint8Array(size)),
    digest: (algorithm, data) =>
      Effect.tryPromise({
        try: () => globalThis.crypto.subtle.digest(algorithm, Uint8Array.from(data)),
        catch: (cause) =>
          PlatformError.systemError({
            _tag: "Unknown",
            module: "Crypto",
            method: "digest",
            cause,
          }),
      }).pipe(Effect.map((digest) => new Uint8Array(digest))),
  }),
)
