import assert from "node:assert/strict";
import { EventSource } from "eventsource";
import {
  type ConnectionTransport,
  httpTransport,
  Provider,
  websocketTransport,
} from "teleportal/providers";

const url = `http://127.0.0.1:${Bun.env.PORT || 3000}`;

async function request(path: string, init?: RequestInit) {
  const res = await fetch(new URL(path, url), init);
  assert.equal(res.status, 200, `${path}: HTTP ${res.status}`);
  return res;
}

async function checkAssets() {
  const html = await (await request("/")).text();
  const assets = ["/worker.js", "/docs-cursors.js"];
  for (const ext of ["js", "css"]) {
    const match = html.match(new RegExp(`(?:src|href)="([^"]+\\.${ext})"`));
    assert.ok(match, `Missing ${ext} reference in index.html`);
    assets.push(match[1]);
  }
  for (const path of assets) {
    const res = await request(path);
    assert.match(
      res.headers.get("content-type") ?? "",
      path.endsWith(".js") ? /javascript/ : /css/,
    );
    assert.ok((await res.arrayBuffer()).byteLength, `${path} is empty`);
  }
}

async function checkSync(transport: ConnectionTransport) {
  const document = `compiled-${crypto.randomUUID()}`;
  async function connect(userId: string) {
    const response = await request("/api/token", {
      method: "POST",
      body: JSON.stringify({ userId }),
    });
    const { token } = await response.json();
    assert.ok(token);
    return Provider.create({
      url,
      token: { token },
      document,
      encryptionKey: false,
      transports: [transport],
    });
  }

  const writer = await connect("writer");
  try {
    await writer.synced;
    writer.doc.getText("body").insert(0, "Hello, 世界 🌍");
    await writer.flush();
  } finally {
    await writer.destroy();
  }
  const reader = await connect("reader");
  try {
    await reader.synced;
    assert.equal(reader.doc.getText("body").toString(), "Hello, 世界 🌍");
  } finally {
    await reader.destroy();
  }
}

const timeout = setTimeout(() => {
  throw new Error("Compiled playground check timed out");
}, 30_000);
try {
  await checkAssets();
  await checkSync(websocketTransport());
  await checkSync(httpTransport({ EventSource }));
  console.info("Compiled playground: assets, WebSocket and HTTP sync passed");
} finally {
  clearTimeout(timeout);
}
