import { isBinaryMessage, isPingMessage } from "teleportal";
import { decodeMessage } from "teleportal/protocol";
import { fromBase64 } from "teleportal/utils";
import { ConnectionAccessError } from "../access-error";
import type { TransportConnectContext } from "./types";

export function checkResponse(response: Response) {
  if (response.status === 401 || response.status === 403) {
    throw new ConnectionAccessError(response.status);
  }
  if (!response.ok) throw new Error(`HTTP request failed with status ${response.status}`);
}

/** Consume Teleportal's SSE frames without hiding the handshake status behind EventSource. */
export async function readSSE(
  response: Response,
  signal: AbortSignal,
  ctx: TransportConnectContext,
  ready: (id: string) => void,
) {
  checkResponse(response);
  if (
    !response.body ||
    response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "text/event-stream"
  ) {
    throw new Error("Expected an SSE response");
  }
  const reader = response.body.getReader();
  const cancel = () => void reader.cancel().catch(() => {});
  signal.addEventListener("abort", cancel, { once: true });
  const decoder = new TextDecoder();
  let buffer = "";
  let event = "";
  let data: string[] = [];
  let connected = false;
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (signal.aborted) return;
      if (done) throw new Error("SSE stream ended unexpectedly");
      buffer += decoder.decode(value, { stream: true });
      let start = 0;
      // CRLF can straddle two chunks. Leave a trailing CR for the next read.
      for (let i = 0; i < buffer.length; i++) {
        if (buffer[i] !== "\r" && buffer[i] !== "\n") continue;
        if (buffer[i] === "\r" && i + 1 === buffer.length) break;
        const line = buffer.slice(start, i);
        if (buffer[i] === "\r" && buffer[i + 1] === "\n") i++;
        start = i + 1;
        if (line) {
          const colon = line.indexOf(":");
          if (colon < 1) continue;
          const field = line.slice(0, colon);
          const text = line.slice(colon + 1).replace(/^ /, "");
          if (field === "event") event = text;
          if (field === "data") data.push(text);
          continue;
        }
        if (data.length) {
          const payload = data.join("\n");
          if (event === "client-id" && !connected && payload) {
            connected = true;
            ready(payload);
          } else if (!event || event === "ping" || event === "message") {
            if (!connected) throw new Error("Missing SSE client ID");
            const bytes = fromBase64(payload);
            if (isPingMessage(bytes)) ctx.onPing();
            else if (isBinaryMessage(bytes)) ctx.onMessage(decodeMessage(bytes));
            else throw new Error("Invalid SSE message");
          }
          if (signal.aborted) return;
        }
        data = [];
        event = "";
      }
      buffer = buffer.slice(start);
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    if (!signal.aborted) cancel();
    reader.releaseLock();
  }
}
