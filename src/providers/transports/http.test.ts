import { expect, it } from "bun:test";
import { AckMessage, DocMessage, encodePingMessage } from "teleportal";
import { getSSESink } from "teleportal/transports";
import { toBase64 } from "teleportal/utils";
import { DirectConnection } from "../connection";
import { httpTransport } from "./http";
import { ConnectionWorkerManager } from "../worker/connection-worker-manager";
import { WorkerConnection } from "../worker/worker-connection";
import { ConnectionAccessError } from "../access-error";

const url = "https://example.test/";

function http(request: (url: string) => Response) {
  return httpTransport({
    fetch: (async (input) => request(String(input))) as typeof fetch,
    timeout: 100,
  });
}

it("reads server SSE messages and pings through the default fetch transport", async () => {
  const context = { clientId: "test" };
  const sink = getSSESink({ context });
  const stream = sink.sseResponse.body!.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        controller.enqueue(chunk);
        // Inject the periodic ping without waiting for the server interval.
        if (new TextDecoder().decode(chunk).startsWith("event:client-id")) {
          controller.enqueue(
            new TextEncoder().encode(`event:ping\ndata: ${toBase64(encodePingMessage())}\n\n`),
          );
        }
      },
    }),
  );
  const conn = new DirectConnection({
    url,
    connect: false,
    transports: [http(() => new Response(stream, { headers: sink.sseResponse.headers }))],
  });
  const ping = Promise.withResolvers<void>();
  const received = Promise.withResolvers<string>();
  conn.on("ping", () => ping.resolve());
  conn.on("received-message", (message) => received.resolve(message.id));
  try {
    await conn.connect();
    const message = new DocMessage("doc", { type: "sync-done" }, context);
    await sink.write(message);
    expect(await received.promise).toBe(message.id);
    await ping.promise;
  } finally {
    sink.close();
    await conn.destroy();
  }
});

it("refreshes once on 401 and accepts a split SSE handshake", async () => {
  const tokens: (string | null)[] = [];
  let cancelled = false;
  const transport = http((input) => {
    const token = new URL(input).searchParams.get("token");
    tokens.push(token);
    if (token !== "fresh") return new Response(null, { status: 401 });
    const stream = new ReadableStream({
      start(controller) {
        for (const part of ["event:client-", "id\r", "\ndata: hello\r\n\r", "\n"]) {
          controller.enqueue(new TextEncoder().encode(part));
        }
      },
      cancel() {
        cancelled = true;
      },
    });
    return new Response(stream, { headers: { "Content-Type": "text/event-stream" } });
  });
  const conn = new DirectConnection({
    url,
    transports: [transport],
    connect: false,
    token: { token: "old", onTokenExpired: async () => "fresh" },
  });
  try {
    await conn.connect();
    expect(tokens).toEqual(["old", "fresh"]);
  } finally {
    await conn.destroy();
  }
  expect(cancelled).toBe(true);
});

for (const status of [401, 403]) {
  it(`surfaces HTTP ${status} through worker state and RPC without retrying indefinitely`, async () => {
    let refreshes = 0;
    const manager = new ConnectionWorkerManager(
      () => [http(() => new Response(null, { status }))],
      { gracePeriodMs: 1, onTokenExpired: async () => `new-${++refreshes}` },
    );
    const channel = new MessageChannel();
    manager.addPort(channel.port1);
    const conn = new WorkerConnection(channel.port2);
    const retries: unknown[] = [];
    conn.on("diagnostic", (event) => {
      if (event.type === "reconnect-scheduled") retries.push(event);
    });
    conn.init({ url, token: "old", connect: false }, "tab");
    try {
      const error = { name: "ConnectionAccessError", status };
      await expect(conn.connect()).rejects.toMatchObject(error);
      expect(conn.state).toMatchObject({ type: "errored", error });
      expect(refreshes).toBe(status === 401 ? 1 : 0);
      expect(retries).toHaveLength(0);
      const sibling = new MessageChannel();
      manager.addPort(sibling.port1);
      const other = new WorkerConnection(sibling.port2);
      try {
        other.init({ url, token: "old" }, "other");
        await expect(other.connected).rejects.toBeInstanceOf(ConnectionAccessError);
      } finally {
        await other.destroy();
      }
    } finally {
      await conn.destroy();
    }
  });
}

it("preserves aggregate details through worker RPC without copying token URLs", async () => {
  const manager = new ConnectionWorkerManager(
    () => [
      http(() => {
        throw new Error("Cannot reach https://example.test/sse?token=secret");
      }),
    ],
    { gracePeriodMs: 1 },
  );
  const channel = new MessageChannel();
  manager.addPort(channel.port1);
  const conn = new WorkerConnection(channel.port2);
  conn.init({ url, connect: false }, "tab");
  try {
    const error = await conn.connect().catch((error) => error);
    expect(error).toBeInstanceOf(AggregateError);
    expect(error.errors[0].cause.message).toContain("Cannot reach");
    expect(error.errors[0].cause.message).not.toContain("secret");
  } finally {
    await conn.destroy();
  }
});

it("stops after one refresh when GET succeeds but every POST is unauthorized", async () => {
  let refreshes = 0;
  const transport = httpTransport({
    httpBatchingOptions: { maxBatchSize: 1 },
    fetch: (async (_, init) => {
      if (init?.method === "POST") return new Response(null, { status: 401 });
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode("event:client-id\ndata: hello\n\n"));
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      );
    }) as typeof fetch,
  });
  const conn = new DirectConnection({
    url,
    transports: [transport],
    connect: false,
    token: { token: "old", onTokenExpired: async () => `new-${++refreshes}` },
  });
  const denied = Promise.withResolvers<Error>();
  conn.on("update", (state) => {
    if (state.type === "errored") denied.resolve(state.error);
  });
  conn.on("connected", () => {
    void conn.send(new AckMessage({ type: "ack", messageId: "test" }, undefined));
  });
  try {
    await conn.connect();
    expect(await denied.promise).toBeInstanceOf(ConnectionAccessError);
    expect(refreshes).toBe(1);
  } finally {
    await conn.destroy();
  }
});

it("keeps individual transport errors and retries server failures", async () => {
  const conn = new DirectConnection({
    url,
    connect: false,
    transports: [
      {
        name: "socket",
        async connect() {
          throw new Error("offline");
        },
        async send() {},
        async close() {},
      },
      http(() => new Response(null, { status: 503 })),
    ],
  });
  let retry = false;
  conn.on("diagnostic", (event) => {
    if (event.type === "reconnect-scheduled") retry = true;
  });
  try {
    const error = await conn.connect().catch((error) => error);
    expect(error).toBeInstanceOf(AggregateError);
    expect(error.errors[0].message).toContain("socket");
    expect(error.errors[0].cause.message).toBe("offline");
    expect(error.errors[1].cause.message).toContain("503");
    expect(retry).toBe(true);
  } finally {
    await conn.destroy();
  }
});
