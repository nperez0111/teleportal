import { ConnectionAccessError } from "../access-error";
import type { ConnectionState } from "../types";

// Structured clone can drop custom Error fields and AggregateError children.
// Never post raw transport causes (e.g. a WebSocket event carrying a token URL).
export type WorkerError = {
  message: string;
  status?: 401 | 403;
  errors?: { message: string; cause?: string }[];
};

export function encodeError(error: Error): WorkerError {
  const message = error.message;
  if (error instanceof ConnectionAccessError) return { message, status: error.status };
  if (error instanceof AggregateError) {
    return {
      message,
      errors: error.errors.map((child) => ({
        message: child.message,
        cause:
          child.cause instanceof Error
            ? child.cause.message.replace(/([?&]token=)[^&\s]*/gi, "$1[redacted]")
            : undefined,
      })),
    };
  }
  return { message };
}

export function decodeError(error: WorkerError): Error {
  if (error.status) return new ConnectionAccessError(error.status);
  if (error.errors) {
    return new AggregateError(
      error.errors.map(
        ({ message, cause }) => new Error(message, cause ? { cause: new Error(cause) } : undefined),
      ),
      error.message,
    );
  }
  return new Error(error.message);
}

export function encodeState(state: ConnectionState) {
  return state.type === "errored"
    ? { type: "errored" as const, error: encodeError(state.error) }
    : state;
}
