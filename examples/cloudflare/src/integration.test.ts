import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { EventSource } from "eventsource";
import { createLocalWorker } from "../scripts/dev";

import {
  type ConnectionTransport,
  httpTransport,
  Provider,
  websocketTransport,
} from "teleportal/providers";

let worker: Awaited<ReturnType<typeof createLocalWorker>>;
let apiUrl: string;

beforeAll(async () => {
  worker = await createLocalWorker();
  apiUrl = new URL("/api", await worker.ready).href;
}, 30_000);

afterAll(async () => await worker?.dispose());

describe("teleportal on workerd", () => {
  it("serves SSE as a binary event-stream with a client-id frame", async () => {
    const res = await fetch(`${apiUrl}/sse`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/event-stream");

    const reader = res.body!.getReader();
    const { value } = await reader.read();
    const text = new TextDecoder().decode(value);
    expect(text).toContain("event:client-id");
    expect(text).toContain(res.headers.get("x-teleportal-client-id")!);
    await reader.cancel();
  }, 30_000);

  const roundTrip = (name: string, transports: ConnectionTransport[]) =>
    it(`syncs and persists a document over ${name}`, async () => {
      const docName = `it-${name}-${crypto.randomUUID()}`;

      const writer = await Provider.create({
        url: apiUrl,
        document: docName,
        transports,
        encryptionKey: false,
      });
      writer.doc.getText("t").insert(0, `hello via ${name}`);
      await writer.synced;
      await writer.flush();
      await writer.destroy();

      const reader = await Provider.create({
        url: apiUrl,
        document: docName,
        transports,
        encryptionKey: false,
      });
      await reader.synced;
      const text = reader.doc.getText("t").toString();
      await reader.destroy();

      expect(text).toBe(`hello via ${name}`);
    }, 30_000);

  roundTrip("websocket", [websocketTransport({ timeout: 5000 })]);
  roundTrip("sse", [httpTransport({ EventSource })]);
});
