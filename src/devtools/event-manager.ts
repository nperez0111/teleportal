import { teleportalEventClient } from "teleportal/providers";
import { onFileTransferProgress, type FileTransferProgress } from "teleportal/protocols/file";
import type {
  DevtoolsMessage,
  ConnectionStateInfo,
  ConnectionTimelineEntry,
  DocumentState,
  Statistics,
} from "./types";
import { DocumentTracker } from "./utils/document-tracker";
import { AwarenessTracker, decodeAwareness } from "./utils/awareness-tracker";
import { decryptUpdate } from "teleportal/encryption-key";
import {
  PresenceTracker,
  type PresenceFeedEntry,
  type PresencePeer,
} from "./utils/presence-tracker";
import { formatDuration } from "./utils/message-utils";
import type { SettingsManager } from "./settings-manager";

const TIMELINE_LIMIT = 200;
const TRANSFER_PROGRESS_LIMIT = 100;

export class EventManager {
  private messages: DevtoolsMessage[] = [];
  private connection: any = null;
  private connectionState: ConnectionStateInfo | null = {
    type: "disconnected",
    transport: null,
    availableTransports: [],
    timestamp: Date.now(),
  };

  private tracker = new DocumentTracker(() => {
    this.generation++;
    this.emitChange();
  });
  private presence = new PresenceTracker();
  private awareness = new AwarenessTracker();
  private pendingAwareness?: Promise<void>;
  private awarenessQueue = new Map<string, DevtoolsMessage>();
  private messageRateTimestamps: number[] = [];
  private rateStart = 0;
  private messageGeneration = 0;
  private transferGeneration = 0;
  private sequence = 0;
  private fanout = new WeakMap<object, DevtoolsMessage[]>();

  private unsubscribers: Array<() => void> = [];
  private listeners = new Set<() => void>();
  private pendingNotify = false;
  private settingsManager: SettingsManager;
  private generation = 0;

  private timeline: ConnectionTimelineEntry[] = [];
  private lastConnectedAt: number | null = null;
  private diagnosticUnsubscribe: (() => void) | null = null;

  /**
   * Live file-transfer progress by fileId. Chunk messages deliberately stay
   * off the message pipeline (see Connection.sendStream), so transfer state
   * arrives via the file protocol's tiny progress events instead.
   */
  private transferProgress = new Map<string, FileTransferProgress>();

  constructor(settingsManager: SettingsManager) {
    this.settingsManager = settingsManager;
    this.setupEventListeners();
  }

  /**
   * Captures the connection object and subscribes to its diagnostic events
   * (token refreshes, reconnect scheduling, upgrade probes) for the timeline.
   */
  private attachConnection(connection: any) {
    if (!connection || connection === this.connection) return;
    this.connection = connection;
    this.diagnosticUnsubscribe?.();
    this.diagnosticUnsubscribe = null;
    if (typeof connection.on === "function") {
      try {
        this.diagnosticUnsubscribe = connection.on("diagnostic", (event: any) => {
          this.recordDiagnostic(event);
          this.emitChange();
        });
      } catch {
        // Connection implementation without diagnostic events
      }
    }
  }

  private pushTimeline(entry: ConnectionTimelineEntry) {
    this.timeline.push(entry);
    if (this.timeline.length > TIMELINE_LIMIT) {
      this.timeline.splice(0, this.timeline.length - TIMELINE_LIMIT);
    }
    this.generation++;
  }

  private recordDiagnostic(event: any) {
    switch (event?.type) {
      case "token-refresh":
        this.pushTimeline({
          timestamp: Date.now(),
          kind: "info",
          label: `token refreshed (${event.reason})`,
        });
        break;
      case "token-refresh-error":
        this.pushTimeline({
          timestamp: Date.now(),
          kind: "warn",
          label: "token refresh failed",
          detail: event.error,
        });
        break;
      case "reconnect-scheduled":
        this.pushTimeline({
          timestamp: Date.now(),
          kind: "info",
          label: `reconnect #${event.attempt}/${event.maxAttempts} in ${formatDuration(event.delayMs)}`,
        });
        break;
      case "upgrade-probe":
        this.pushTimeline({
          timestamp: Date.now(),
          kind: "info",
          label:
            event.result === "upgraded"
              ? "upgraded to preferred transport (probe succeeded)"
              : "upgrade probe: preferred transport still unavailable",
        });
        break;
    }
  }

  /**
   * Single write path for connection state: dedupes repeats (multiple
   * providers observe the same connection) and records real transitions on
   * the timeline.
   */
  private applyConnectionState(newState: ConnectionStateInfo) {
    const prev = this.connectionState;
    if (
      prev &&
      prev.type === newState.type &&
      prev.transport === newState.transport &&
      prev.error === newState.error
    ) {
      return;
    }

    this.connectionState = newState;
    if (newState.type === "connected") {
      this.lastConnectedAt = newState.timestamp;
    }

    const label =
      newState.type === "connected" || newState.type === "connecting"
        ? `${newState.type}${newState.transport ? ` (${newState.transport})` : ""}`
        : newState.type;
    this.pushTimeline({
      timestamp: newState.timestamp,
      kind: newState.type,
      label,
      detail: newState.error,
    });
  }

  private trimMessages() {
    const excess = this.messages.length - this.settingsManager.getSettings().messageLimit;
    if (excess <= 0) return false;
    const removed = this.messages.splice(0, excess);
    if (this.awarenessQueue.size) for (const msg of removed) this.awarenessQueue.delete(msg.id);
    return true;
  }

  // Keep the exact sliding window even when the capture limit is smaller.
  // Each timestamp is visited once on expiry, not once per subsequent packet.
  private expireRate(now: number) {
    const timestamps = this.messageRateTimestamps;
    while (this.rateStart < timestamps.length && timestamps[this.rateStart] <= now - 10000)
      this.rateStart++;
    if (this.rateStart >= 256 && this.rateStart * 2 >= timestamps.length) {
      timestamps.splice(0, this.rateStart);
      this.rateStart = 0;
    }
  }

  private messagesChanged() {
    this.messageGeneration++;
    this.generation++;
    this.emitChange();
  }

  private captureAwareness(entry: DevtoolsMessage) {
    const { message, id } = entry;
    if (message.type !== "awareness" || message.payload.type !== "awareness-update") return;
    const { update } = message.payload;
    const tracker = this.awareness;
    const doc = entry.document ?? "";
    if (!message.encrypted) {
      try {
        entry.awarenessChanges = tracker.record(doc, decodeAwareness(update));
      } catch {
        // Keep malformed packets available in Wire without changing the baseline.
      }
      return;
    }

    // Wait for synchronous fan-out to supply the owner. Eviction removes queued
    // packets, so a slow decrypt can't pin an unbounded chain of old messages.
    this.awarenessQueue.set(id, entry);
    this.pendingAwareness ??= Promise.resolve().then(() => this.drainAwareness());
  }

  private async drainAwareness() {
    for (const [id, entry] of this.awarenessQueue) {
      this.awarenessQueue.delete(id);
      const { message, provider, document } = entry;
      if (message.type !== "awareness" || message.payload.type !== "awareness-update") continue;
      try {
        const key = provider.encryptionKey;
        if (!key || provider.document !== document) continue;
        const data = await decryptUpdate(key, message.payload.update);
        const index = this.messages.findIndex((m) => m.id === id);
        if (index < 0) continue;
        const awarenessChanges = this.awareness.record(document, decodeAwareness(data));
        this.messages[index] = { ...this.messages[index]!, awarenessChanges };
        this.messagesChanged();
      } catch {
        // Undecryptable packets have no comparable state.
      }
    }
    this.pendingAwareness = undefined;
  }

  private capture(
    { message, provider, connection }: Pick<DevtoolsMessage, "message" | "provider" | "connection">,
    direction: DevtoolsMessage["direction"],
  ) {
    // Shared connections synchronously fan the same object out to each provider.
    // Content hashes, in contrast, legitimately recur on retries and reconnects.
    const docId = message.document || "unknown";
    let seen = this.fanout.get(message);
    if (!seen) {
      seen = [];
      this.fanout.set(message, seen);
      queueMicrotask(() => this.fanout.delete(message));
    }
    const prior = seen.find((m) => m.direction === direction && m.connection === connection);
    if (prior) {
      if (provider.document === docId && prior.provider !== provider) {
        const hadOwner = prior.provider.document === docId;
        prior.provider = provider;
        this.tracker.addDocument(docId, provider);
        if (!hadOwner) this.tracker.recordMessage(docId, message, direction);
      }
      return;
    }
    this.attachConnection(connection);

    // Check connection state from the connection object if available
    const connState = connection?.state;
    if (connState?.type) {
      const transport = connState.type === "connected" ? (connState.transport ?? null) : null;
      if (
        connState.type === "errored" ||
        connState.type !== this.connectionState?.type ||
        transport !== this.connectionState?.transport
      ) {
        this.applyConnectionState({
          type: connState.type,
          hosting: connection.hosting,
          transport,
          availableTransports: connection.availableTransports ?? [],
          error:
            connState.type === "errored"
              ? connState.error?.message || String(connState.error)
              : undefined,
          timestamp: Date.now(),
        });
      }
    }

    if (message.type === "ack" && message.payload.type === "ack") {
      const { messageId } = message.payload;
      const index = this.messages.findLastIndex(
        (m) =>
          m.connection === connection && m.direction !== direction && m.message.id === messageId,
      );
      if (index < 0) return;
      const original = this.messages[index];
      if (original.ackedBy) return;
      this.messages[index] = {
        ...original,
        ackedBy: { ackMessageId: message.id, ackMessage: message, timestamp: Date.now() },
      };
      this.messagesChanged();
      return;
    }
    // A surviving sibling can still receive late traffic for a closed document.
    // Keep the wire entry, but only the owner can put it on the open roster.
    if (message.document && provider.document === docId) {
      this.tracker.addDocument(docId, provider);
      this.tracker.recordMessage(docId, message, direction);
    }
    if (direction === "received" && this.presence.recordMessage(message))
      this.presencePeersCache = null;
    const messageId = `${direction}:${message.id}`;
    const devtoolsMessage: DevtoolsMessage = {
      id: `${messageId}:${++this.sequence}`,
      message,
      direction,
      timestamp: Date.now(),
      document: docId,
      provider,
      connection,
    };
    this.captureAwareness(devtoolsMessage);
    this.messages.push(devtoolsMessage);
    seen.push(devtoolsMessage);
    this.trimMessages();
    this.expireRate(devtoolsMessage.timestamp);
    this.messageRateTimestamps.push(devtoolsMessage.timestamp);
    this.messagesChanged();
  }

  private setupEventListeners() {
    this.unsubscribers.push(
      teleportalEventClient.on("teleportal-provider:received-message", (event) =>
        this.capture(event.payload, "received"),
      ),
      teleportalEventClient.on("teleportal-provider:sent-message", (event) =>
        this.capture(event.payload, "sent"),
      ),
    );

    this.unsubscribers.push(
      teleportalEventClient.on("teleportal-provider:load-subdoc", ({ payload }) => {
        const { document, parentProvider, provider, subdoc } = payload;
        this.tracker.addDocument(document, parentProvider);
        this.tracker.addDocument(provider.document, provider, subdoc.guid, {
          parentId: document,
          isSubdoc: true,
        });
        this.generation++;
        this.emitChange();
      }),
      teleportalEventClient.on("teleportal-provider:destroy", ({ payload: { provider } }) => {
        if (this.tracker.getDocument(provider.document)?.provider !== provider) return;
        this.tracker.removeDocument(provider.document);
        this.generation++;
        this.emitChange();
      }),
    );

    // Listen to connection events
    const unsubConnected = teleportalEventClient.on("teleportal-provider:connected", (event) => {
      const connection = event.payload.connection;
      this.attachConnection(connection);
      const connState = connection?.state;
      this.applyConnectionState({
        type: "connected",
        hosting: connection?.hosting,
        transport: connState?.type === "connected" ? (connState.transport ?? null) : null,
        availableTransports: connection?.availableTransports ?? [],
        timestamp: Date.now(),
      });
      this.emitChange();
    });
    this.unsubscribers.push(unsubConnected);

    const unsubDisconnected = teleportalEventClient.on(
      "teleportal-provider:disconnected",
      (_event) => {
        this.applyConnectionState({
          type: "disconnected",
          hosting: this.connection?.hosting,
          transport: null,
          availableTransports: this.connection?.availableTransports ?? [],
          timestamp: Date.now(),
        });
        // Every document re-syncs on the next connection.
        this.tracker.resetSyncState();
        // Peers re-join on the next connection.
        if (this.presence.clearPeers()) this.presencePeersCache = null;
        this.generation++;
        this.emitChange();
      },
    );
    this.unsubscribers.push(unsubDisconnected);

    const unsubUpdate = teleportalEventClient.on("teleportal-provider:update", (event) => {
      const { state, connection } = event.payload;
      this.attachConnection(connection);
      this.applyConnectionState({
        type: state.type,
        hosting: this.connection?.hosting,
        transport: state.type === "connected" ? (state.transport ?? null) : null,
        availableTransports: this.connection?.availableTransports ?? [],
        error: state.type === "errored" ? state.error?.message || String(state.error) : undefined,
        timestamp: Date.now(),
      });
      this.emitChange();
    });
    this.unsubscribers.push(unsubUpdate);

    // File-transfer progress (uploads have no visible chunk messages)
    this.unsubscribers.push(
      onFileTransferProgress((progress) => {
        // Delete-then-set keeps insertion order = recency for eviction.
        this.transferGeneration++;
        this.transferProgress.delete(progress.fileId);
        this.transferProgress.set(progress.fileId, progress);
        if (this.transferProgress.size > TRANSFER_PROGRESS_LIMIT) {
          const oldest = this.transferProgress.keys().next().value;
          if (oldest !== undefined) this.transferProgress.delete(oldest);
        }
        this.generation++;
        this.emitChange();
      }),
    );

    // Listen to settings changes to update message limit.
    // Track the unsubscriber so destroy() detaches it — otherwise the
    // SettingsManager retains this (destroyed) EventManager forever via the
    // closure and keeps mutating its orphaned state on every settings change.
    this.unsubscribers.push(
      this.settingsManager.subscribe(() => {
        if (this.trimMessages()) this.messagesChanged();
      }),
    );
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange() {
    if (!this.listeners.size || this.pendingNotify) return;
    this.pendingNotify = true;
    queueMicrotask(() => {
      this.pendingNotify = false;
      this.listeners.forEach((l) => l());
    });
  }

  getMessages(): DevtoolsMessage[] {
    return this.messages;
  }

  getMessageGeneration() {
    return this.messageGeneration;
  }
  getTransferGeneration() {
    return this.transferGeneration;
  }

  getGeneration(): number {
    return this.generation;
  }

  getConnectionState(): ConnectionStateInfo | null {
    return this.connectionState;
  }

  getConnectionTimeline(): ConnectionTimelineEntry[] {
    return this.timeline;
  }

  getTransferProgress(): ReadonlyMap<string, FileTransferProgress> {
    return this.transferProgress;
  }

  getConnection(): any {
    return this.connection;
  }

  /** Timestamp of the last transition into "connected", for uptime display. */
  getLastConnectedAt(): number | null {
    return this.lastConnectedAt;
  }

  getPresenceCount() {
    return this.presence.size;
  }

  getPresencePeers(): PresencePeer[] {
    return (this.presencePeersCache ??= this.presence.getPeers());
  }

  getPresenceFeed(): PresenceFeedEntry[] {
    return this.presence.getFeed();
  }

  private presencePeersCache: PresencePeer[] | null = null;

  getDocuments(): DocumentState[] {
    return this.tracker.getAllDocuments();
  }

  getStatistics(): Statistics {
    this.expireRate(Date.now());
    const messagesByType: Record<string, number> = {};
    let sentCount = 0;
    for (const { message, direction } of this.messages) {
      const type = message.type === "doc" ? message.payload.type : message.type;
      messagesByType[type] = (messagesByType[type] ?? 0) + 1;
      if (direction === "sent") sentCount++;
    }
    return {
      totalMessages: this.messages.length,
      messagesByType,
      sentCount,
      receivedCount: this.messages.length - sentCount,
      messageRate: (this.messageRateTimestamps.length - this.rateStart) / 10,
      documentCount: this.getDocuments().length,
      connectionState: this.connectionState,
    };
  }

  async switchTransport(name: string): Promise<void> {
    if (this.connection && typeof this.connection.switchTransport === "function") {
      await this.connection.switchTransport(name);
    }
  }

  clearMessages() {
    this.awareness = new AwarenessTracker();
    this.awarenessQueue.clear();
    this.messages = [];
    this.fanout = new WeakMap();

    this.rateStart = 0;
    this.messageRateTimestamps = [];
    this.messagesChanged();
  }

  destroy() {
    this.awarenessQueue.clear();
    this.messages = [];
    this.awareness = new AwarenessTracker();
    this.unsubscribers.forEach((unsub) => unsub());
    this.unsubscribers = [];
    this.diagnosticUnsubscribe?.();
    this.diagnosticUnsubscribe = null;
    this.tracker.clear();
    this.listeners.clear();
  }
}
