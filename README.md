# TelePortal

<img align="right" src="./assets/pepper.png?raw=true" height="240" />

> Build collaborative Y.js applications with your own storage, transport, and JavaScript runtime.

TelePortal is a library of tools, built on [Y.js](https://yjs.dev), that you add to _your application_ to enable real-time collaborative editing — the kind you see in Google Docs, Notion, and Figma.

TelePortal runs inside your application. Its sync server uses your existing storage, authentication, and endpoints, so you can add collaboration without deploying a separate service.

### Why TelePortal?

It aims to have properties other Y.js servers don't:

- **🏃 Runs anywhere** — Any JS runtime (Bun, Node.js, Deno, Cloudflare Workers), any storage backend, over any transport. It's built from the ground up on web-native primitives — the server can even run on the client (not sure why you would, but you can!).

- **🧩 Built into your app** — No separate service. Reuse your existing storage, auth, and endpoints, and scale collaboration alongside everything else.

- **💾 Storage agnostic** — Persist documents in a KV store, Postgres, S3/R2, Cloudflare Durable Objects, or your own backend. Storage is fully decoupled behind a small interface, with `unstorage`, Postgres, S3, in-memory, and Cloudflare implementations included.

- **🔄 Transport agnostic** — Everything is modeled as Web-standard streams that encode to `Uint8Array`. Use WebSockets, HTTP, HTTP+SSE, or anything bidirectional — with automatic fallback between them.

- **🔒 End-to-end encryption** — Clients can encrypt document content while leaving CRDT metadata available for the server to merge, sync, and attribute edits.

- **🪶 On-demand sessions** — The server opens sessions as clients connect and evicts idle sessions. Memory use depends on active sessions and the storage backend.

![TelePortal Demo](./assets/teleportal.gif)

<!-- automd:badges color=yellow -->

[![npm version](https://img.shields.io/npm/v/teleportal?color=yellow)](https://npmjs.com/package/teleportal)
[![npm downloads](https://img.shields.io/npm/dm/teleportal?color=yellow)](https://npm.chart.dev/teleportal)

<!-- /automd -->

[![Open on npmx.dev](https://npmx.dev/api/registry/badge/version/teleportal)](https://npmx.dev/package/teleportal)
[![Open on npmx.dev](https://npmx.dev/api/registry/badge/license/teleportal)](https://npmx.dev/package/teleportal)
[![Open on npmx.dev](https://npmx.dev/api/registry/badge/size/teleportal)](https://npmx.dev/package/teleportal)
[![Open on npmx.dev](https://npmx.dev/api/registry/badge/downloads-month/teleportal)](https://npmx.dev/package/teleportal)
[![Open on npmx.dev](https://npmx.dev/api/registry/badge/dependencies/teleportal)](https://npmx.dev/package/teleportal)

## Features

### Core Features

- **Y.js integration** — The provider manages a Y.Doc and synchronizes edits, subdocuments, and awareness.
- **Transport flexibility** — Stream messages over WebSockets or HTTP with automatic fallback.

### Protocol & Synchronization

- **Binary Protocol:** Efficient binary protocol with magic number validation and version checking
- **Document Sync:** Full Y.js synchronization with sync-step-1, sync-step-2, updates, and sync-done messages
- **Awareness:** Real-time user presence, cursor positions, and selection states
- **Message Batching:** Multiple messages can be batched into a single transmission for efficiency
- **Ping/Pong:** Built-in keep-alive messages for connection health monitoring

### File Transfer

- **Chunked File Transfer:** Files are streamed in chunks (1MB default, configurable) for efficient transfer
- **Merkle Tree Verification:** Content-addressed storage with Merkle-tree integrity verification — the id _is_ the content hash, so uploads dedupe and resume for free
- **Large File Support:** Files up to 1GB
- **Encrypted Files:** End-to-end encryption for file transfers; the tree hashes ciphertext, so integrity is verified before anything is decrypted
- **Resumable Uploads:** Interrupted uploads resume from temporary storage instead of restarting

### Milestones (Document Snapshots)

- **Create Snapshots:** Capture document state at any point in time
- **List Milestones:** Query all milestones for a document
- **Lazy Loading:** Request milestone snapshots on-demand
- **Named Milestones:** Optional naming for milestones with update support
- **Metadata Management:** Track milestone creation times and document associations

### Storage

- **Storage Agnostic:** Interface-based design - implement for any storage backend
- **Multiple Implementations:**
  - **Unstorage:** Works with Redis, PostgreSQL, MySQL, SQLite, S3, Cloudflare R2, Azure Blob, and more
  - **In-Memory:** Fast in-memory storage for testing and development
  - **Encrypted/Unencrypted:** Support for both encrypted and unencrypted document storage
- **Separate Storage Types:**
  - Document storage (Y.js updates and metadata)
  - File storage (chunked files with Merkle trees)
  - Milestone storage (document snapshots)
  - Temporary upload storage (upload sessions)

### Transport & Connections

- **WebSocket:** Full WebSocket support with automatic reconnection
- **HTTP:** HTTP-based transport for environments where WebSockets aren't available
- **Server-Sent Events (SSE):** SSE support for one-way server-to-client communication
- **Fallback Connection:** Automatic fallback between WebSocket, HTTP, and SSE
- **Message Buffering:** Automatic message buffering when disconnected
- **Connection State Management:** Track connection state (connected, disconnected, connecting, errored)
- **In-Flight Message Tracking:** Monitor messages in transit

### End-to-End Encryption (E2EE)

- **AES-GCM Encryption:** Industry-standard encryption for document updates
- **Content-Level Encryption:** Only user content is encrypted (into sidecars); CRDT metadata stays in plaintext so the server can still merge, sync, and attribute edits without decrypting
- **Key Management:** Utilities for creating, importing, and exporting encryption keys
- **Encrypted File Support:** Files can be encrypted before chunking and transfer

### Security & Authentication

- **JWT Token Authentication:** Built-in JWT support via `jose`, with the signing algorithm pinned to HS256
- **IAM-like Permissions:** Granular permission system with document pattern matching
- **Permission Types:** `read` / `write`, checked per message
- **Pattern Matching:** Glob-style document patterns (`*` wildcard) with allow and `!`-exclusion rules; all other characters are matched literally
- **Room-based Access Control:** Multi-tenant support with room/organization isolation
- **Document Access Builder:** Fluent API for constructing complex permission rules
- **Token Expiration:** Configurable token expiration and validation

### Monitoring & Observability

- **Prometheus Metrics:** Built-in Prometheus-format metrics collection
- **Status Endpoint:** Real-time server status (active clients, sessions, message breakdown, document sizes)
- **Metrics Collected:**
  - Active clients and sessions
  - Total documents opened
  - Message counts by wire type
  - Message processing duration
  - Storage operation counts and duration
  - Error counts by type
- **Uptime Tracking:** Server uptime monitoring

### Developer Experience

- **DevTools Integration:** Built-in DevTools for debugging and monitoring
- **Agent Functionality:** Server-side document manipulation with Agent API
- **TypeScript Support:** Full TypeScript support with comprehensive type definitions
- **Comprehensive Logging:** Structured logging with `@logtape/logtape`
- **HTTP Server Handlers:** Ready-to-use HTTP handlers for integration
- **WebSocket Server Handlers:** Pre-built WebSocket upgrade and connection handlers

### Provider Features

- **Automatic Reconnection:** Smart reconnection logic with exponential backoff
- **Offline Persistence:** IndexedDB persistence for offline support
- **Subdoc Support:** Full Y.js subdoc synchronization
- **Connection Sharing:** Share connections across multiple providers
- **Observable Events:** Event-driven architecture with observable patterns

### Transport Middleware

- **Redis Transport:** Redis-based pub/sub for distributed deployments
- **NATS Transport:** NATS integration for message queuing
- **Rate Limiting:** Built-in rate limiting support
- **Message Validation:** Message validation middleware
- **ACK Support:** Acknowledgment support for reliable message delivery
- **PubSub Support:** Publish/subscribe patterns for multi-server deployments
- **Logger Transport:** Logging middleware for debugging

### Examples & Integrations

- **Excalidraw Example:** Complete example integration with Excalidraw
- **Playground:** Interactive playground for testing and development
- **Multiple Server Implementations:** Examples for Bun, Node.js, and more

## How easy is it?

This sets up a server with WebSocket support, and it runs on any JS runtime:

```typescript
import { serve } from "crossws/server";
import { Server } from "teleportal/server";
import { MemoryDocumentStorage } from "teleportal/storage";
import { getWebsocketHandlers } from "teleportal/websocket-server";

const server = new Server({
  storage: new MemoryDocumentStorage(),
});

server.on("document-load", (event) => {
  console.log("Document loaded:", event.documentId);
});

serve({
  websocket: getWebsocketHandlers({
    server,
    onUpgrade: async () => {
      return { context: { userId: "nick", room: "test" } };
    },
  }),
  fetch: () => new Response("Not found", { status: 404 }),
});
```

The client connects, syncs, and makes a change:

```typescript
import { Provider, websocketTransport } from "teleportal/providers";
import { createEncryptionKey } from "teleportal/encryption-key";

const provider = await Provider.create({
  url: "ws://localhost:3000",
  document: "test",
  // Demo only. Anyone who knows the document ID can derive this key.
  encryptionKey: createEncryptionKey(),
  transports: [websocketTransport()],
});

await provider.synced;

// provider.doc is a standard Y.Doc — use it as you would anywhere.
const text = provider.doc.get("test");
text.insert(0, "Hello, world!");

await provider.flush();
await provider.destroy();
```

See the [Getting Started guide](https://teleportal.tools/docs/getting-started/) and the [guides/](./guides/) directory for more examples.

## Installation

```bash
npm install teleportal
# or
bun add teleportal
# or
pnpm add teleportal
```

## Documentation

Full documentation lives at **[teleportal.tools](https://teleportal.tools/)**:

- [Getting Started](https://teleportal.tools/docs/getting-started/) - Build your first collaborative app in ~10 minutes
- [What is TelePortal?](https://teleportal.tools/docs/what-is-teleportal/) - How it compares to y-websocket, Hocuspocus, and Liveblocks
- [Core Concepts](https://teleportal.tools/docs/core-concepts/protocol/) - Protocol, server, provider, transport, and attribution
- [Guides](https://teleportal.tools/docs/guides/) - Auth, persistent storage, scaling, encryption, file transfers, and more

Each subsystem also ships a detailed technical README next to its source:

- [Protocol](./src/lib/README.md) · [Storage](./src/storage/README.md) · [Providers](./src/providers/README.md) · [Server](./src/server/README.md) · [Transports](./src/transports/README.md) · [Token & Auth](./src/token/README.md) · [Encryption Keys](./src/encryption-key/README.md) · [Cloudflare](./src/cloudflare/README.md) · [Monitoring](./src/monitoring/README.md)

## Exports

TelePortal is fully tree-shakeable and exposes focused entry points:

| Entry point                             | What it provides                                             |
| --------------------------------------- | ------------------------------------------------------------ |
| `teleportal`                            | Core library and shared types                                |
| `teleportal/server`                     | Server implementation                                        |
| `teleportal/providers`                  | Client providers and transports                              |
| `teleportal/providers/worker`           | Shared-worker provider                                       |
| `teleportal/storage`                    | Storage interfaces and in-memory / unstorage implementations |
| `teleportal/storage/postgres`           | Postgres storage                                             |
| `teleportal/storage/s3`                 | S3 file storage                                              |
| `teleportal/http`                       | HTTP + SSE handlers                                          |
| `teleportal/websocket-server`           | WebSocket server handlers                                    |
| `teleportal/cloudflare`                 | Cloudflare Workers / Durable Objects support                 |
| `teleportal/protocol`                   | Protocol encoding/decoding                                   |
| `teleportal/protocol/encryption`        | Content encryption protocol                                  |
| `teleportal/protocols/milestone`        | Milestone (snapshot) RPC                                     |
| `teleportal/protocols/file`             | File-transfer RPC                                            |
| `teleportal/protocols/attribution`      | Attribution (authorship) RPC                                 |
| `teleportal/protocols/key-registry`     | Key-distribution RPC + HTTP management                       |
| `teleportal/transports`                 | Transport middleware (ack, logger, validation, pubsub, ...)  |
| `teleportal/transports/redis`           | Redis pub/sub transport                                      |
| `teleportal/transports/nats`            | NATS transport                                               |
| `teleportal/transports/rate-limiter`    | Rate-limiting middleware                                     |
| `teleportal/token`                      | JWT token utilities and permissions                          |
| `teleportal/encryption-key`             | Encryption key management                                    |
| `teleportal/attribution`                | Attribution data model and set operations                    |
| `teleportal/schema`                     | [Standard Schema adapters](./src/lib/schema/README.md)       |
| `teleportal/monitoring`                 | Prometheus metrics and monitoring                            |
| `teleportal/devtools/devframe`          | Devframe hub dock                                            |
| `teleportal/devtools/tanstack-devtools` | TanStack Devtools plugin                                     |
| `teleportal/merkle-tree`                | Merkle-tree utilities                                        |
| `teleportal/movable-tree`               | Collaborative tree operations                                |
| `teleportal/fractional-indexing`        | [Sortable list keys](./src/fractional-indexing/README.md)    |
| `teleportal/agent`                      | Server-side document manipulation                            |

## Development

Use the latest stable [Bun](https://bun.sh/) for development. The published
library runs on Bun, Node.js 24+, and other modern runtimes including Deno.
Node.js applications can use the library without installing Bun.

```sh
bun install
bun dev           # Playground at http://localhost:1235
bun test          # Run the test suite
bun check         # Type-check the project
bun lint          # Lint the code
bun fmt           # Format files in place
bun run build     # Build ESM and TypeScript declarations in dist/
```

`bun run test` runs the formatting check, linter, type checker, and tests together.

`bun run preview:demo` builds the playground without source maps and serves it
at `http://127.0.0.1:1235` with fresh in-memory storage and temporary secrets.
The preview allows encrypted pages to mint and request keys. Anyone who can
reach it can request demo access, so use disposable data only. Restarting clears
server state, including the keys for previously encrypted pages.

### Standalone playground

After `bun install`, build a single executable for the current platform. Both
the local and Docker builds use Bun's experimental [AOT compiler and runtime trimming](https://bun.com/docs/compiler/size).
The executable includes the prebuilt web app and workers and runs without a
separate Bun installation. `playground/compile.ts` lists the runtime features
excluded from this demo, including SQLite and `Intl.Segmenter`.

```sh
bun run compile:demo
./playground/dist-bin/teleportal
```

Or build and run it entirely in Docker. The final image uses `FROM scratch`
and contains only the executable and its required Linux shared libraries.

```sh
docker build -t teleportal:demo .
docker run --rm --read-only -p 127.0.0.1:3000:3000 teleportal:demo
```

Open [the playground](http://localhost:3000) or check [its health](http://localhost:3000/health).
Set `PORT` to change the executable's listening port. The demo uses built-in
credentials and keeps data in memory. Restarting it clears all documents.
Run `bun run playground/check-compiled.ts` against the running demo to verify
the embedded assets and authenticated sync over WebSocket and HTTP.

## License

MPL-2.0

> [!NOTE]
> 🚧 This is still a work in progress. Feedback and contributions are welcome!
