import assert from "node:assert/strict";
import { serve } from "crossws/server";
import { Provider, websocketTransport } from "teleportal/providers";
import { Server } from "teleportal/server";
import { MemoryDocumentStorage } from "teleportal/storage";
import { getWebsocketHandlers } from "teleportal/websocket-server";
import pkg from "../package.json" with { type: "json" };

// Use package self-references so Node exercises dist and the published exports.
for (const subpath of Object.keys(pkg.exports)) {
  await import(pkg.name + subpath.slice(1));
}

const server = new Server({ storage: new MemoryDocumentStorage() });
const app = serve({
  hostname: "127.0.0.1",
  port: 0,
  websocket: getWebsocketHandlers({
    server,
    onUpgrade: async () => ({ context: { userId: "node", room: "test" } }),
  }),
  fetch: () => new Response("Not found", { status: 404 }),
});

async function connect() {
  return Provider.create({
    url: app.url,
    document: "node-smoke",
    encryptionKey: false,
    transports: [websocketTransport()],
  });
}

const timeout = setTimeout(() => {
  throw new Error("Node.js WebSocket sync timed out");
}, 10_000);
let writer, reader;
try {
  await app.ready();
  writer = await connect();
  await writer.synced;
  writer.doc.getText("body").insert(0, "hello");
  await writer.flush();
  reader = await connect();
  await reader.synced;
  assert.equal(reader.doc.getText("body").toString(), "hello");
} finally {
  await reader?.destroy();
  await writer?.destroy();
  await app.close(true);
  await server[Symbol.asyncDispose]();
  clearTimeout(timeout);
}
