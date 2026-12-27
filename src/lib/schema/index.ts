import type { StandardSchemaV1 } from "@standard-schema/spec";
import * as s from "lib0/schema";

export type { StandardSchemaV1 };

/** Expose a lib0 guard as a Standard Schema validator for APIs such as defineMethod. */
export function toStandard<T>(
  schema: s.Schema<T>,
  message = "Invalid content",
): StandardSchemaV1<T> {
  return {
    "~standard": {
      version: 1,
      vendor: "teleportal",
      validate(value) {
        return schema.check(value) ? { value } : { issues: [{ message }] };
      },
    },
  };
}

type MatchingTypes<Input, Output> = [Input] extends [Output]
  ? [Output] extends [Input]
    ? unknown
    : never
  : never;

/**
 * Adapt a Standard Schema for Yjs and lib0. Use only synchronous, pure
 * validators. The guard passes the original value
 * through and ignores parsed output. Matching types cannot rule out mutations,
 * trimming, stripping unknown keys, or other same-type transformations.
 */
export function fromStandard<Input, Output>(
  schema: StandardSchemaV1<Input, Output> & MatchingTypes<NoInfer<Input>, NoInfer<Output>>,
): s.Schema<Output> {
  return s.$custom((value) => {
    const result = schema["~standard"].validate(value);
    if ("then" in result) {
      // The async check has already started. Avoid an unhandled rejection.
      void Promise.resolve(result).catch(() => {});
      throw new TypeError("fromStandard requires synchronous validation");
    }
    return !result.issues;
  });
}
