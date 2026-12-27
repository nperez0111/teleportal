# Teleportal Devtools

A comprehensive debugging and monitoring interface for Teleportal applications. The devtools module provides real-time visibility into message flow, connection state, document activity, and system statistics.

## Overview

Start in **Documents** to check sync and inspect live Y.Doc data. Follow an edit into **Activity**, inspect collaborators in **Presence**, trace calls in **RPC**, or diagnose transport issues in **Connection**.

- **Real-time message monitoring**: Track all sent and received messages with detailed metadata
- **RPC call grouping**: RPC request/stream/response messages collapse into one call row with status, latency, and error details; file uploads/downloads show live chunk progress
- **ACK latency**: Acknowledged messages show their round-trip time, color-coded against the in-flight timeout
- **Update operations decoder**: `update`/`sync-step-2` payloads are decoded into human-readable ops (`+ Insert "hel" · body`; expand for client and clock), including for encrypted documents when the key is available
- **Documents tab**: Inspect handshake timing, traffic, encryption, live shared types and the last 100 Y.Doc changes. Offline counts reflect observed local transactions since the last completed handshake, not a server durability guarantee.
- **Presence tab**: Live peer roster from presence-join/leave/heartbeat messages with expandable per-peer data and a recent join/leave feed
- **Connection tab**: Inspect in-flight/buffered counts, AIMD batch window, reconnect attempts, SharedWorker pooling details (tabs, key, grace period, heartbeat), and a timeline of state transitions, transport fallbacks/upgrades, and token refreshes
- **Message filtering**: Filter messages by document, type, direction, and search text
- **Message inspection**: View detailed payloads, metadata, and acknowledgment status
- **Persistent settings**: Settings are saved to localStorage and persist across sessions

## Architecture

The devtools module is built with a modular architecture consisting of several key components:

### Core Managers

#### `EventManager`

The central component that listens to Teleportal events and maintains state:

- **Event Listening**: Subscribes to `teleportalEventClient` events:
  - `received-message`: Captures incoming messages
  - `sent-message`: Captures outgoing messages
  - `connected`/`disconnected`/`update`: Tracks connection state changes
  - `load-subdoc`/`destroy`: Tracks document ownership and teardown

- **Message Tracking**:
  - Maintains a list of messages with metadata (ID, direction, timestamp, document, provider)
  - Tracks ACK messages and links them to their corresponding messages
  - Enforces message limit to prevent memory issues
  - Deduplicates synchronous provider fan-out while preserving repeated wire IDs

- **Statistics Calculation**:
  - Total message count
  - Messages by type
  - Sent vs received counts
  - Message rate (messages per second over last 10 seconds)
  - Document count
  - Connection state

- **Document Tracking**: Uses `DocumentTracker` to maintain document state and activity

#### `FilterManager`

Manages message filtering logic:

- **Filter Types**:
  - Document filter: Show messages from specific documents
  - Message type filter: Hide/show specific message types
  - Direction filter: Filter by sent/received/all
  - Search filter: Text search across message payloads and document IDs

- **Filter State**: Automatically excludes ACK messages from the display list (they're tracked separately)

#### `SettingsManager`

Manages persistent settings:

- **Settings**:
  - `messageLimit`: Maximum number of messages to keep in memory (default: 200)
  - `filters`: Current filter state

- **Persistence**: Settings are saved to `localStorage` with key `teleportal-devtools-settings`
- **Backward Compatibility**: Supports migration from legacy `teleportal-devtools-message-limit` key

### UI Components

#### `DevtoolsLayout`

The main layout component that orchestrates the UI:

- **Layout Structure**:
  - Collapsible sidebar: switch views or jump to an open document. The header shows sync health, connection status and transport selector.
  - Activity: search, hide noise, switch to raw wire labels, or pause the visible list while capture continues. Select a row to inspect it; press Esc to close. Drag the divider or focus it and use the left/right arrow keys to resize.
  - Awareness: compare nested fields against the last accepted clock for each document and client. Clock gaps indicate a comparison across multiple ticks. **Hide noise** skips requests, unchanged refreshes, duplicate or stale updates, and presence heartbeats while retaining meaningful changes. Clearing the log resets the comparison baseline.
  - RPC: grouped calls, status and transfer progress
  - Documents: Overview shows all retained messages for the document. Data shows live shared types, including foldable XML elements, attributes and rich-text marks. History tracks the latest 100 document changes.
  - Activity and RPC tables: click a column heading to sort, then click again to reverse. Expanded calls keep their messages in chronological order.
  - Hover over the rows, scroll back, or inspect a row to hold the table in place as new traffic arrives. ACKs and call status still update. **Show N new** catches up and returns to the top; **Pause updates** freezes the table and inspector across tab changes while capture continues. **Resume** returns to the latest capture.
  - Presence tab: peer roster panel

- **State Management**: Coordinates updates between all child components

#### `TabBar` and `ConnectionStatus`

`TabBar` switches views and shows document and peer counts. `ConnectionStatus` shows the live state dot, hosting badge (`[direct]`/`[worker]`), transport selector, error, and relative timestamp.

#### `ConnectionPanel`

Connection internals, refreshed every second while open:

- **Connection stats**: state, transports, uptime, sent/received counts, in-flight and buffered message counts, AIMD batch window, reconnect attempts, online state (via `connection.diagnostics`)
- **SharedWorker section** (worker hosting only): tabs sharing the connection, pooling key, grace period, tab↔worker heartbeat health
- **Timeline**: state transitions with durations, transport fallback/upgrade probes, token refreshes (scheduled and reactive), reconnect scheduling — sourced from connection `diagnostic` events and recorded in a ring buffer

#### `FiltersPanel`

Provides filtering controls shared by Activity and RPC:

- **Compact Header** (always visible):
  - Search input with debouncing (300ms)
  - Filters toggle button with active indicator
  - Clear filters button (when filters are active)
  - Message limit input

- **Expandable Filter Content**:
  - Direction selector (all/sent/received)
  - Document checkboxes (multi-select)
  - Message type checkboxes (hide/show specific types)

#### `MessageList`

Displays a scrollable list of filtered messages:

- **Message Items**: Each item shows:
  - Direction icon (sent/received)
  - Activity summary or raw protocol label
  - ACK latency badge (if acknowledged) — slow and stalled ACKs are highlighted
  - Document name
  - Timestamp

- **RPC grouping**: RPC messages collapse into one call row per `originalRequestId` (`RpcTracker` pairs requests, streamed parts, and responses; file transfer streams are paired via their fileId). The row shows a status pill (pending spinner / streaming / latency / error code) and, for file transfers, a chunk progress bar. Expanding reveals the member messages chronologically. Upload chunks deliberately never appear as messages — they stay off the event pipeline for throughput — so upload progress and completion come from the file protocol's progress events (`onFileTransferProgress`); any captured stream parts are grouped with their call.
- **Selection**: Clicking a message (or call row) selects it and updates the inspector
- **Ordering**: Messages displayed in reverse chronological order (newest first); call rows are anchored at the call's start

#### `DocumentsPanel`

Tree of main documents and their subdocuments (from `load-subdoc`/`unload-subdoc` events):

- Sync handshake phase per document (sync-step-1 → sync-step-2 → synced), derived live from the message stream and reset on disconnect
- Message count, sent/received bytes, encryption lock, last activity
- View activity temporarily scopes the log to the selected document. Opening a specific RPC message uses Raw mode. **Restore filters** returns to the saved filters.

#### `PresencePanel`

Live peer roster derived from cleartext presence messages:

- One row per peer: color dot (stable per userId), userId, clientId, awareness id, joined time; click to expand the integrator-supplied `data` blob
- Heartbeat rosters upsert peers without evicting peers from other nodes
- Recent join/leave feed below the roster; the roster clears on disconnect

#### `MessageInspector`

Select a message in Activity to inspect it. The selected tab stays open as you compare messages.

- **Overview**: Direction, size, encryption, delivery and ACK timing. Expand a Y.js operation for client IDs, clock ranges and available anchors. Encrypted updates require the provider key.
- **Payload**: Expand decoded fields or copy the complete formatted payload.
- **Wire**: Copy IDs and timestamps, inspect encrypted envelopes, preview the first 4096 encoded bytes in hex and ASCII, or copy all bytes as Base64.
- **RPC Call view** (when a call row is selected):
  - **Overview**: input and outcome summary, errors, transfer progress, and a timeline in capture order. Click a timeline row to inspect that message.
  - **Payload**: expand or copy the request and response separately, or pick a stream part.
  - **Wire**: switch between captured messages to compare protocol IDs, timestamps, ACKs and encoded bytes.

### Utilities

#### `DocumentTracker`

Tracks document state and activity:

- Maintains document registry with metadata, including parent/subdocument links
- Derives the sync handshake phase per document from the message stream
- Tracks message counts and sent/received bytes per document
- Records encryption and last activity timestamp

#### `RpcTracker` (`rpc-tracker.ts`)

Pure derivation that groups the rpc messages of a message list into logical calls (`buildRpcGroups`): pairs responses/streams to requests by `originalRequestId`, aliases file transfer streams via their fileId, and computes status, latency, and chunk progress. Takes an optional live transfer-progress map (from `onFileTransferProgress` in `teleportal/protocols/file`) that supplies chunk counts and completion state for uploads, whose chunk messages are never visible.

#### `PresenceTracker` (`presence-tracker.ts`)

Stateful roster fed by presence messages: join/leave maintenance, heartbeat upserts, and a bounded join/leave feed.

#### `update-decoder.ts`

Decodes Y.js updates into human-readable operations (`decodeUpdateOps`, `formatUpdateOp`) — inserts with content previews, map keys, origins, and delete-set ranges. Used by the inspector's Operations section.

#### `message-utils.ts`

Utility functions for message formatting:

- `getMessageTypeLabel()`: Extracts human-readable message type
- `formatMessagePayload()`: Formats message payloads for display
- `decryptContentPayload()`: Decrypts a content-encrypted doc payload into a plaintext V2 update
- `formatTimestamp()` / `formatRelativeTime()` / `formatDuration()` / `formatBytes()`: Display formatting helpers
- `getAckLatencyLevel()`: Buckets ACK round-trips against the in-flight timeout

## Usage

Use `teleportalDevframe()` from `teleportal/devtools/devframe` with an embedded
Devframe hub, or add `teleportalDevtoolsPlugin` from
`teleportal/devtools/tanstack-devtools` to TanStack Devtools Core's plugins.
Both mount this same Web Component. See the [host setup examples](../../docs/src/content/docs/advanced/devtools.mdx).

### Basic Integration

Register the native element once in your browser entry point:

```typescript
import { defineTeleportalDevtools } from "teleportal/devtools/tanstack-devtools";

defineTeleportalDevtools();
```

```html
<teleportal-devtools style="height: 360px"></teleportal-devtools>
```

The factory registers the same element automatically:

```typescript
import { createTeleportalDevtools } from "teleportal/devtools/tanstack-devtools";

// Create the devtools element
const devtoolsElement = createTeleportalDevtools();

// Append to your DOM
document.body.appendChild(devtoolsElement);
```

### React Integration

Register the element once in your browser entry point. React can then mount and
remove it directly, while the shared state continues capturing events.

```tsx
import { createElement } from "react";
import { defineTeleportalDevtools, getDevtoolsState } from "teleportal/devtools/tanstack-devtools";

defineTeleportalDevtools();
getDevtoolsState();

export function Inspector({ open }: { open: boolean }) {
  return open ? createElement("teleportal-devtools") : null;
}
```

### State Persistence Across Close/Open

`getDevtoolsState()` returns a **shared singleton**: it is created on first call and keeps collecting messages, documents, presence, and the connection timeline in the background — even while the panel is closed (memory bounded by the message limit). Reopening the devtools therefore shows history instead of starting empty.

- Removing the element detaches the UI only; collection continues.
- `destroyDevtoolsState()` stops collection entirely and drops history.
- `createDevtoolsState()` creates a fresh, isolated state for advanced cases where you don't want the shared instance (you then own its lifecycle and must call `eventManager.destroy()` yourself).

```typescript
import {
  createTeleportalDevtools,
  getDevtoolsState,
  createDevtoolsState,
  destroyDevtoolsState,
} from "teleportal/devtools/tanstack-devtools";

// Shared state — survives panel close/open
const devtoolsElement = createTeleportalDevtools(getDevtoolsState());

// Isolated state — caller-owned lifecycle
const isolated = createDevtoolsState();
const el = createTeleportalDevtools(isolated);
// ...later: isolated.eventManager.destroy();

// Stop background collection entirely
destroyDevtoolsState();
```

## Message Types

`getMessageTypeLabel()` derives the raw label. `activityLabel()` adds human-readable summaries. The recognized types map to the wire
protocol's message kinds — `doc`, `awareness`, `presence`, `rpc`, `ack`:

### Document (`doc`) messages

- `sync-step-1`: Initial sync step
- `sync-step-2`: Second sync step
- `update`: Document update
- `sync-done`: Sync completion
- `auth-message`: Authentication message

### Awareness messages

- `awareness-update`: Awareness state update
- `awareness-request`: Awareness state request

### Presence messages

- `presence-join` / `presence-leave` / `presence-heartbeat` / `presence-announce`
  populate the Presence tab.

### RPC messages (`rpc`)

RPC is the transport for milestones (`listMilestones`, …), key registry, file
transfers (`fileUpload` / `fileDownload`), and other request/response methods.
There is **no** standalone `milestone-*` or `file-*` message type. In Raw mode:

- request — the label is the `rpcMethod`
- stream / part — label `<method> (part)`; file chunks
- response — label is the `rpcMethod`

File transfers are grouped into a single call row by `RpcTracker`; upload chunks
never appear as messages (see below).

### ACK messages

- `ack`: Acknowledgment messages. Excluded from the list (`FilterManager`
  drops them) but tracked and linked to the message they acknowledge.

## Connection States

The devtools tracks connection states with visual indicators:

- **Connected** (green): Active connection (transport shown alongside — WebSocket, SSE, etc.)
- **Connecting** (yellow): Connection in progress
- **Disconnected** (gray): No active connection
- **Errored** (red): Connection error occurred (error text shown)

## Filtering

### Document Filter

Select one or more documents to show only messages from those documents. Documents are automatically discovered from incoming messages.

### Message Type Filter

Hide specific message types from the list. Useful for focusing on specific message categories (e.g., hiding all awareness updates).

### Direction Filter

Filter messages by direction:

- **All**: Show both sent and received messages
- **Sent**: Show only outgoing messages
- **Received**: Show only incoming messages

### Search Filter

Search across message IDs, types, activity summaries, textual payload fields and document IDs. Search skips binary data; use Wire to inspect the encoded bytes. The search is case-insensitive and uses a 300ms debounce for performance.

## Settings

### Message Limit

The Activity and RPC toolbar shows captured messages / editable limit across all documents, before filtering and grouping. When the limit is exceeded, older messages are automatically removed. Default: 200 messages.

### Filter Persistence

Search, direction, document and hidden type filters are saved to localStorage, except during temporary document inspection. Raw, Hide noise, sorting and Pause are view controls and are not persisted across reloads.

Document Overview totals accumulate while the document is tracked. Recent activity, Last ACK and Connection capture counts reflect only retained messages. **Clear** removes captured messages across all documents and resets awareness comparisons; it does not clear document totals or History.

## Cleanup

Removing the host releases the layout, timers and render subscriptions. Reattaching it renders current history. Assign `panel.state` to bind a different capture state.

```typescript
devtoolsElement.remove();
```

This detaches the UI (unsubscribes the render listeners and destroys the layout). It does **not** stop the shared state from collecting — call `destroyDevtoolsState()` for a full teardown.

## Styling

The host fills its parent by default. The panel and its styles live inside one open shadow root. Set `--teleportal-accent` on the host to customize the accent color.

## Event System

The devtools integrates with Teleportal's event system through `teleportalEventClient` from `teleportal/providers`. It listens to:

- `received-message`: When a message is received
- `sent-message`: When a message is sent
- `connected`: When connection is established
- `disconnected`: When connection is lost
- `update`: When connection state updates
- `load-subdoc`: When a subdocument is loaded
- `destroy`: When a root or subdocument provider is destroyed. Its document leaves the open roster, but captured messages remain available until cleared or evicted.

## Performance Considerations

- **Message Limit**: The default limit of 200 messages prevents memory issues. Adjust based on your needs.
- **Debounced Search**: Search input is debounced by 300ms to avoid excessive filtering operations.
- **Efficient Rendering**: Components only re-render when their specific data changes.
- **Deduplication**: Shared connections can deliver one message object to multiple providers. These deliveries are counted once; identical messages on reconnect get separate rows.

## Type Definitions

Key types exported from the devtools module:

```typescript
type DevtoolsMessage = {
  id: string;
  message: Message | RawReceivedMessage;
  direction: "sent" | "received";
  timestamp: number;
  document: string | undefined;
  provider: Provider;
  connection: any;
  awarenessChanges?: AwarenessChange[]; // Per-client clock, change kind and field differences
  ackedBy?: {
    ackMessageId: string;
    ackMessage: Message | RawReceivedMessage;
    timestamp: number;
  };
};

type ConnectionStateInfo = {
  type: "connected" | "connecting" | "disconnected" | "errored";
  hosting?: "direct" | "worker";
  transport: string | null;
  availableTransports: string[];
  error?: string;
  timestamp: number;
};

type DocumentState = {
  changes: { timestamp: number; local: boolean; roots: string[]; bytes: number }[];
  offlineChanges: number;
  lastSynced?: number;
  handshakeStart?: number;
  handshakeMs?: number;
  id: string;
  name: string;
  provider: Provider;
  parentId?: string;
  isSubdoc: boolean;
  encrypted: boolean;
  syncPhase: "idle" | "sync-step-1" | "sync-step-2" | "synced";
  messageCount: number;
  bytesSent: number;
  bytesReceived: number;
  lastActivity: number;
};

type ConnectionTimelineEntry = {
  timestamp: number;
  kind: "connected" | "connecting" | "disconnected" | "errored" | "info" | "warn";
  label: string;
  detail?: string;
};

type Statistics = {
  totalMessages: number;
  messagesByType: Record<string, number>;
  sentCount: number;
  receivedCount: number;
  connectionState: ConnectionStateInfo | null;
  documentCount: number;
  messageRate: number; // messages per second
};

type FilterState = {
  documentIds: string[];
  hiddenMessageTypes: string[];
  direction: "all" | "sent" | "received";
  searchText: string;
};
```

## Examples

See the [playground inspector](../../playground/src/components/documentEditor.tsx) for a React integration example.
