import type { Message, ClientContext, Sink } from "teleportal";
import { getHTTPSink, getSSESource, type BatchingOptions } from "teleportal/transports";
import type { ConnectionTransport, TransportConnectContext } from "./types";
import { checkResponse, readSSE } from "./fetch-sse";
import { ConnectionAccessError } from "../access-error";

export interface HttpTransportOptions {
  /**
   * Time in milliseconds to wait for the SSE connection to establish before rejecting.
   *
   * @default 10000
   */
  timeout?: number;

  /**
   * The fetch implementation to use.
   */
  fetch?: typeof fetch;

  /**
   * Opt into an EventSource implementation instead of streaming fetch.
   * Native EventSource does not expose handshake status codes.
   */
  EventSource?: typeof EventSource;

  /**
   * Options for batching outbound HTTP messages.
   * Controls `maxBatchSize` and `maxBatchDelay` on the HTTP sink.
   */
  httpBatchingOptions?: BatchingOptions;
}

/**
 * Creates a lightweight HTTP transport that implements {@link ConnectionTransport}.
 *
 * Uses Server-Sent Events (SSE) for server-to-client communication and
 * HTTP POST for client-to-server communication. Internal state is held
 * in closure variables rather than class fields.
 */
export function httpTransport(options?: HttpTransportOptions): ConnectionTransport {
  const timeoutMs = options?.timeout ?? 10000;
  const fetchImpl = options?.fetch ?? fetch.bind(globalThis);
  const EventSourceImpl = options?.EventSource;
  const httpBatchingOptions = options?.httpBatchingOptions;

  let source: ReturnType<typeof getSSESource> | null = null;
  let httpSink: Sink<ClientContext> | null = null;
  let streamAbortController: AbortController | null = null;

  function cleanup() {
    if (streamAbortController) {
      streamAbortController.abort("Connection cleanup");
      streamAbortController = null;
    }

    if (httpSink) {
      try {
        httpSink.close();
      } catch {
        // Ignore errors when closing
      }
      httpSink = null;
    }

    if (source) {
      try {
        source.eventSource.close();
      } catch {
        // Ignore errors when closing EventSource
      }
      source = null;
    }
  }

  const transport: ConnectionTransport = {
    name: "http",
    timeout: timeoutMs,

    connect(ctx: TransportConnectContext): Promise<void> {
      cleanup();

      return new Promise<void>((resolve, reject) => {
        if (!ctx.url) {
          reject(new Error("HTTP transport requires a URL"));
          return;
        }

        const sseUrl = new URL(ctx.url);
        if (sseUrl.protocol === "ws:") sseUrl.protocol = "http:";
        if (sseUrl.protocol === "wss:") sseUrl.protocol = "https:";
        sseUrl.pathname += sseUrl.pathname.endsWith("/") ? "sse" : "/sse";

        if (ctx.token) {
          sseUrl.searchParams.set("token", ctx.token);
        }

        streamAbortController = new AbortController();
        const { signal } = streamAbortController;
        let connected = false;
        const fail = (cause: unknown) => {
          if (signal.aborted) return;
          const error = cause instanceof Error ? cause : new Error("SSE connection failed");
          if (!connected) reject(error);
          cleanup();
          if (connected) ctx.onClose(error);
        };
        const timer = ctx.timer.setTimeout(() => {
          fail(
            new Error(`HTTP SSE connection timeout - clientId not received within ${timeoutMs}ms`),
          );
        }, timeoutMs);
        signal.addEventListener(
          "abort",
          () => {
            ctx.timer.clearTimeout(timer);
            if (!connected) reject(new Error("SSE connection cancelled"));
          },
          { once: true },
        );

        const ready = (clientId: string) => {
          if (signal.aborted) return;
          ctx.timer.clearTimeout(timer);
          httpSink = getHTTPSink({
            context: { clientId },
            request: async ({ requestOptions }) => {
              if (signal.aborted) return;
              const resp = await fetchImpl(sseUrl.toString(), { ...requestOptions, signal });
              try {
                checkResponse(resp);
                if (!signal.aborted) ctx.onWriteAccepted?.();
              } catch (error) {
                // The batch sink drops failed writes; surface denials to the connection.
                if (error instanceof ConnectionAccessError) fail(error);
                throw error;
              }
            },
            batchingOptions: httpBatchingOptions,
          });
          connected = true;
          resolve();
        };

        const run = async () => {
          if (!EventSourceImpl) {
            const response = await fetchImpl(sseUrl.toString(), {
              headers: { Accept: "text/event-stream" },
              signal,
              cache: "no-store",
            });
            if (signal.aborted) return response.body?.cancel();
            return readSSE(response, signal, ctx, ready);
          }
          const events = (source = getSSESource({
            context: {} as ClientContext,
            source: new EventSourceImpl(sseUrl.toString()),
            onPing: ctx.onPing,
          }));
          ready(await events.clientId);
          for await (const batch of events.source) {
            if (signal.aborted) return;
            for (const chunk of batch) ctx.onMessage(chunk);
          }
          fail(new Error("SSE stream ended unexpectedly"));
        };
        void run().catch(fail);
      });
    },

    async send(message: Message): Promise<void> {
      if (!httpSink) {
        throw new Error("HTTP transport is not connected");
      }
      await httpSink.write(message);
    },

    async close(): Promise<void> {
      cleanup();
    },
  };

  return transport;
}
