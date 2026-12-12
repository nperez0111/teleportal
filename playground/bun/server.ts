import crossws from "crossws/adapters/bun";
import { createDatabase } from "db0";
import bunSqlite from "db0/connectors/bun-sqlite";
import { createStorage } from "unstorage";
// @ts-ignore - unstorage driver types can't be resolved via exports but work at runtime
import dbDriver from "unstorage/drivers/db0";

import { importEncryptionKey } from "teleportal/encryption-key";
import { getAttributionRpcHandlers } from "teleportal/protocols/attribution";
import { getFileRpcHandlers } from "teleportal/protocols/file";
import { getMilestoneRpcHandlers } from "teleportal/protocols/milestone";
import {
  getKeyRegistryRpcHandlers,
  broadcastKeysRotated,
  getKeyRegistryHandlers,
} from "teleportal/protocols/key-registry";
import { Server, checkPermissionWithTokenManager } from "teleportal/server";
import {
  createEncryptedDriver,
  UnstorageDocumentStorage,
  UnstorageFileStorage,
  UnstorageMilestoneStorage,
  UnstorageRateLimitStorage,
  UnstorageTemporaryUploadStorage,
  UnstorageKeyRegistryStorage,
} from "teleportal/storage";
import { createTokenManager, TokenPayload } from "teleportal/token";
import { defaultRateLimitRules } from "teleportal/transports/rate-limiter";
import { tokenAuthenticatedWebsocketHandler } from "teleportal/websocket-server";

import "../src/backend/logger";

import homepage from "../src/index.html";
import { tokenAuthenticatedHTTPHandler } from "teleportal/http";
// import { RedisPubSub } from "teleportal/transports/redis";

// Build the SharedWorker script at startup so `bun dev` works without a
// separate build:worker step. Uses the CLI bundler via subprocess to avoid
// Bun.build() API issues with hardlinked .bun cache entries.
const workerOutDir = import.meta.dir + "/../.worker-dist";
const workerSrc = import.meta.dir + "/../src/worker.ts";
// lib0 (via yjs) checks `typeof window !== "undefined"` to pick browser base64
// codepaths. SharedWorkers have no `window`, so lib0 falls back to Node's
// `Buffer` which doesn't exist. Shim `window` so the btoa/atob path is taken.
const workerBanner =
  'if(typeof globalThis.window==="undefined")globalThis.window=globalThis;' +
  'if(typeof globalThis.document==="undefined")globalThis.document={};';
await Bun.spawn(
  [
    "bun",
    "build",
    workerSrc,
    import.meta.dir + "/../src/docs-cursors.ts",
    "--outdir",
    workerOutDir,
    "--target",
    "browser",
    "--format",
    "esm",
    `--banner=${workerBanner}`,
  ],
  { stdout: "inherit", stderr: "inherit" },
).exited;

const db = createDatabase(
  bunSqlite({
    name: "yjs.db",
  }),
);

const storage = createStorage({
  driver: createEncryptedDriver(
    dbDriver({
      database: db,
      tableName: "yjs",
    }),
    importEncryptionKey("s1RZEGnuBelCbov-WC6dvddacpT1pzGmhmeVHKr-1Zg"),
  ),
});

const memoryStorage = createStorage();
// In production, use the memory storage, I don't want your files
const backingStorage = Bun.env.NODE_ENV === "production" ? memoryStorage : storage;

const temporaryUploadStorage = new UnstorageTemporaryUploadStorage(memoryStorage, {
  keyPrefix: "file",
});

const fileStorage = new UnstorageFileStorage(backingStorage, {
  keyPrefix: "file",
  temporaryUploadStorage,
});

const milestoneStorage = new UnstorageMilestoneStorage(backingStorage, {
  keyPrefix: "document-milestone",
});

// Create RPC handlers with storage instances
const milestoneHandlers = getMilestoneRpcHandlers(milestoneStorage);
const fileHandlers = getFileRpcHandlers(fileStorage);

// Create rate limit storage using the same backing storage
const rateLimitStorage = new UnstorageRateLimitStorage(memoryStorage);

// Key registry for E2E encryption key distribution
const keyRegistryStorage = new UnstorageKeyRegistryStorage(backingStorage, {
  keyPrefix: "key-registry",
});
const MASTER_SECRET = new TextEncoder().encode("playground-master-secret-change-in-production");

const tokenManager = createTokenManager({
  secret: "your-secret-key-here", // In production, use a strong secret
  expiresIn: 3600, // 1 hour
  issuer: "my-collaborative-app",
});

const rateLimitRules = defaultRateLimitRules<TokenPayload & { clientId: string }>();

const server = new Server<TokenPayload & { clientId: string }>({
  storage: async (ctx) => {
    return new UnstorageDocumentStorage(backingStorage, {
      keyPrefix: "document",
      encrypted: ctx.encrypted,
    });
  },
  rpcHandlers: {
    ...milestoneHandlers,
    ...fileHandlers,
    ...getAttributionRpcHandlers(),
    ...getKeyRegistryRpcHandlers(keyRegistryStorage),
  },
  checkPermission: checkPermissionWithTokenManager(tokenManager),
  // pubSub: new RedisPubSub({
  //   path: "redis://127.0.0.1:6379",
  // }),
  rateLimitConfig: {
    rules: rateLimitRules,
    rateLimitStorage,
    maxMessageSize: 10 * 1024 * 1024, // 10MB
    getUserId: (message) => message.context?.userId,
    getDocumentId: (message) => message.document,
  },
});

const ws = crossws({
  hooks: tokenAuthenticatedWebsocketHandler({
    server,
    tokenManager,
  }),
});

const keyHandlers = getKeyRegistryHandlers({
  storage: keyRegistryStorage,
  masterSecret: MASTER_SECRET,
  onRotate: (id, generation) => broadcastKeysRotated(server.getSession(id), generation),
});

const httpHandler = tokenAuthenticatedHTTPHandler({
  server,
  tokenManager,
  fetch: (req) => {
    if (new URL(req.url).pathname.startsWith("/keys/")) {
      return keyHandlers(req);
    }
    return new Response("Not Found", { status: 404 });
  },
});

const instance = Bun.serve({
  development: {
    // hmr: false,
  },
  routes:
    Bun.env.NODE_ENV !== "production"
      ? {
          // In development, serve the homepage
          "/": homepage,
        }
      : undefined,
  websocket: ws.websocket,
  async fetch(request, bunServer) {
    if (request.headers.get("upgrade") === "websocket") {
      return ws.handleUpgrade(request, bunServer);
    }

    const url = new URL(request.url);
    const pathname = url.pathname;
    const distDir = import.meta.dir + "/../dist";

    // Just serve the index.html file for the root path
    if (pathname === "/") {
      return new Response(Bun.file(distDir + "/index.html"));
    }

    if (pathname === "/worker.js") {
      return new Response(Bun.file(workerOutDir + "/worker.js"), {
        headers: { "Content-Type": "application/javascript" },
      });
    }

    // Keep the docs build independent of the playground's provider bundle and auth.
    if (pathname === "/docs-cursors.js") {
      return new Response(Bun.file(workerOutDir + "/docs-cursors.js"), {
        headers: { "Content-Type": "application/javascript" },
      });
    }
    if (pathname === "/docs-cursors") {
      const page = url.searchParams.get("page");
      if (!page || !/^\/[a-z0-9/-]{1,200}$/i.test(page)) {
        return new Response("Invalid page", { status: 400 });
      }
      const documentId = `docs-presence${page}`;
      const token = await tokenManager.createToken(crypto.randomUUID(), "docs-presence", [
        { pattern: documentId, permissions: ["read"] },
      ]);
      return new Response(
        `<!doctype html><meta name="token" content="${token}"><script type="module" src="/docs-cursors.js"></script>`,
        { headers: { "Content-Type": "text/html", "Cache-Control": "no-store" } },
      );
    }

    // Token API — frontend requests a token from the backend
    if (pathname === "/api/token" && request.method === "POST") {
      const { userId, room = "docs" } = (await request.json()) as {
        userId: string;
        room?: string;
      };
      const token = await tokenManager.createToken(userId, room, [
        { pattern: "*", permissions: ["admin"] },
      ]);
      return Response.json({ token });
    }

    // Look in the dist folder for the file
    const filePath = distDir + pathname;
    const file = Bun.file(filePath);

    if (await file.exists()) {
      return new Response(file);
    }

    // Otherwise, check if the request is handled by the HTTP handler
    return httpHandler(request);
  },
});

console.info(`Server running on http://${instance.hostname}:${instance.port}`);
