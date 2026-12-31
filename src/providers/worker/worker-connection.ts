import { Observable, type BinaryMessage, type Message, type RawReceivedMessage } from "teleportal";
import { decodeMessage } from "teleportal/protocol";
import { createFanOutWriter, type FanOutReader } from "teleportal/transports";
import type {
  Connection,
  ConnectionDiagnostics,
  ConnectionState,
  ConnectionEvents,
} from "../types";
import type { DownstreamMessage, UpstreamMessage } from "./protocol";
import { decodeError } from "./errors";

const RPC_TIMEOUT_MS = 30_000;
// A 401 can require two full WebSocket + HTTP attempts plus credential refresh.
const CONNECT_TIMEOUT_MS = 60_000;

export class WorkerConnection extends Observable<ConnectionEvents> implements Connection {
  readonly hosting = "worker" as const;

  #port: MessagePort;
  #fanOutWriter = createFanOutWriter<RawReceivedMessage>();

  #state: ConnectionState = { type: "disconnected" };
  #activeTransport: string | null = null;
  #availableTransports: string[] = [];
  #destroyed = false;
  #inFlightMessageCount = 0;
  #diagnostics: ConnectionDiagnostics | null = null;

  #connectedPromise: Promise<void> | null = null;
  #connectedResolve: (() => void) | null = null;
  #connectedReject: ((error: Error) => void) | null = null;

  #pendingRequests = new Map<string, PromiseWithResolvers<void>>();
  #nextRequestId = 0;

  #pendingFileOps = new Map<
    string,
    {
      resolve: (value: any) => void;
      reject: (error: Error) => void;
    }
  >();

  #heartbeatInterval: ReturnType<typeof setInterval> | null = null;
  #missedHeartbeats = 0;
  #heartbeatIntervalMs = 5000;
  #heartbeatMaxMisses = 2;
  /** True after the heartbeat declared the worker dead (see startHeartbeat). */
  #heartbeatDead = false;
  /** State to restore if the worker turns out to be alive after all. */
  #stateBeforeHeartbeatTimeout: ConnectionState | null = null;
  #onWorkerDeath?: () => void;
  #onlineHandler: (() => void) | null = null;
  #offlineHandler: (() => void) | null = null;
  #pagehideHandler: ((event: Event) => void) | null = null;

  constructor(port: MessagePort, options?: { onWorkerDeath?: () => void }) {
    super();
    this.#port = port;
    this.#onWorkerDeath = options?.onWorkerDeath;

    port.onmessage = (event: MessageEvent<DownstreamMessage>) => {
      this.#handleMessage(event.data);
    };

    port.start?.();
  }

  #handleMessage(msg: DownstreamMessage): void {
    // Any downstream traffic proves the worker is alive — count it as a
    // heartbeat ack. When the main thread is congested (e.g. heartbeat-acks
    // queued behind megabyte file-download parts), the acks alone can arrive
    // too late even though the worker is healthy and delivering data.
    this.#missedHeartbeats = 0;
    if (this.#heartbeatDead) {
      this.#reviveFromHeartbeatTimeout();
    }
    switch (msg.type) {
      case "ready":
      case "state-update":
        this.#updateState(
          msg.state.type === "errored"
            ? { type: "errored", error: decodeError(msg.state.error) }
            : msg.state,
        );
        break;

      case "event":
        this.#handleEvent(msg);
        break;

      case "message": {
        const decoded = decodeMessage(msg.encoded as BinaryMessage);
        this.#fanOutWriter.send(decoded);
        this.call("received-message", decoded);
        break;
      }

      case "property":
        this.#inFlightMessageCount = msg.inFlightMessageCount;
        this.#destroyed = msg.destroyed;
        this.#activeTransport = msg.activeTransport;
        this.#availableTransports = msg.availableTransports;
        break;

      case "response": {
        const pending = this.#pendingRequests.get(msg.requestId);
        if (pending) {
          if (msg.error !== undefined) {
            pending.reject(
              typeof msg.error === "string" ? new Error(msg.error) : decodeError(msg.error),
            );
          } else {
            pending.resolve();
          }
        }
        break;
      }

      case "heartbeat-ack":
        this.#missedHeartbeats = 0;
        break;

      case "flush-sync-result":
        // Fire and forget - we don't track the count in WorkerConnection
        // since flushSync can't return it synchronously across the message boundary
        break;

      case "diagnostics":
        this.#diagnostics = msg.diagnostics;
        break;

      case "file-upload-result": {
        const op = this.#pendingFileOps.get(msg.requestId);
        if (op) {
          this.#pendingFileOps.delete(msg.requestId);
          op.resolve(msg.fileId);
        }
        break;
      }

      case "file-upload-error": {
        const op = this.#pendingFileOps.get(msg.requestId);
        if (op) {
          this.#pendingFileOps.delete(msg.requestId);
          op.reject(new Error(msg.error));
        }
        break;
      }

      case "file-download-result": {
        const op = this.#pendingFileOps.get(msg.requestId);
        if (op) {
          this.#pendingFileOps.delete(msg.requestId);
          op.resolve(msg.file);
        }
        break;
      }

      case "file-download-error": {
        const op = this.#pendingFileOps.get(msg.requestId);
        if (op) {
          this.#pendingFileOps.delete(msg.requestId);
          op.reject(new Error(msg.error));
        }
        break;
      }
    }
  }

  #handleEvent(msg: DownstreamMessage & { type: "event" }): void {
    const { event } = msg;
    if (event === "sent-message" && "encoded" in msg && msg.encoded) {
      const decoded = decodeMessage(msg.encoded as BinaryMessage);
      this.call("sent-message", decoded);
      return;
    }
    (this as any).call(event, ...(msg.args ?? []));
  }

  // `#updateState` is the *sole* emitter of the `update`/`connected`/
  // `disconnected` events on the client side. The worker forwards state via
  // `ready`/`state-update` messages (not as generic events) precisely so these
  // aren't dispatched twice — see ConnectionWorkerManager.#setupEventForwarding.
  // The transition conditions and emission order mirror DirectConnection.#setState:
  // `update` fires first, then `connected`/`disconnected`.
  #updateState(newState: ConnectionState): void {
    const prev = this.#state;
    this.#state = newState;

    this.call("update", newState);

    if (newState.type === "connected") {
      if (this.#connectedResolve) {
        this.#connectedResolve();
        this.#connectedPromise = null;
        this.#connectedResolve = null;
        this.#connectedReject = null;
      }
      if (prev.type !== "connected") {
        this.call("connected");
      }
    } else if (newState.type === "disconnected") {
      if (prev.type !== "disconnected") {
        this.call("disconnected");
      }
    } else if (newState.type === "errored") {
      if (this.#connectedReject) {
        this.#connectedReject(newState.error);
        this.#connectedPromise = null;
        this.#connectedResolve = null;
        this.#connectedReject = null;
      }
    }
  }

  #postUpstream(msg: UpstreamMessage, transfer?: Transferable[]): void {
    this.#port.postMessage(msg, transfer ?? []);
  }

  async #rpc(msg: UpstreamMessage & { requestId: string }, signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted();
    const timeout = msg.type === "connect" ? CONNECT_TIMEOUT_MS : RPC_TIMEOUT_MS;
    const pending = Promise.withResolvers<void>();
    const cancel = () => {
      pending.reject(
        signal?.aborted
          ? signal.reason
          : new Error(`Worker RPC "${msg.type}" timed out after ${timeout}ms`),
      );
      if (msg.type === "flush-async") {
        this.#postUpstream({ type: "cancel-flush", requestId: msg.requestId });
      }
    };
    const timer = setTimeout(cancel, timeout);
    signal?.addEventListener("abort", cancel, { once: true });
    this.#pendingRequests.set(msg.requestId, pending);
    try {
      this.#postUpstream(msg);
      await pending.promise;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
      this.#pendingRequests.delete(msg.requestId);
    }
  }

  #transferEncoded(encoded: Uint8Array): { copy: Uint8Array; transfer: Transferable[] } {
    const buf = encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength);
    const copy = new Uint8Array(buf);
    return { copy, transfer: [copy.buffer as ArrayBuffer] };
  }

  // --- Public API (mirrors Connection) ---

  get state(): ConnectionState {
    return this.#state;
  }

  get activeTransport(): string | null {
    return this.#activeTransport;
  }

  get availableTransports(): string[] {
    return this.#availableTransports;
  }

  get destroyed(): boolean {
    return this.#destroyed;
  }

  get inFlightMessageCount(): number {
    return this.#inFlightMessageCount;
  }

  /** Consecutive tab↔worker heartbeats without an ack (resets on each ack). */
  get missedHeartbeats(): number {
    return this.#missedHeartbeats;
  }

  /**
   * Last diagnostics snapshot received from the worker. Reading it requests a
   * fresh snapshot, so pollers (e.g. devtools) see at-most-one-read-stale data.
   */
  get diagnostics(): ConnectionDiagnostics {
    if (!this.#destroyed) {
      this.#postUpstream({ type: "get-diagnostics" });
    }
    return (
      this.#diagnostics ?? {
        batchIntervalMs: 0,
        maxBatchIntervalMs: 0,
        bufferedMessageCount: 0,
        reconnectAttempt: 0,
        maxReconnectAttempts: 0,
        online: true,
      }
    );
  }

  get connected(): Promise<void> {
    if (this.#state.type === "connected") return Promise.resolve();
    if (this.#state.type === "errored") return Promise.reject(this.#state.error);

    if (!this.#connectedPromise) {
      this.#connectedPromise = new Promise((resolve, reject) => {
        this.#connectedResolve = resolve;
        this.#connectedReject = reject;
      });
    }
    return this.#connectedPromise;
  }

  getReader(): FanOutReader<RawReceivedMessage> {
    return this.#fanOutWriter.getReader();
  }

  async send(message: Message): Promise<void> {
    if (this.#destroyed) return;
    const { copy, transfer } = this.#transferEncoded(message.encoded);
    this.#postUpstream({ type: "send", encoded: copy }, transfer);
  }

  sendStream(message: Message): void {
    if (this.#destroyed) return;
    const { copy, transfer } = this.#transferEncoded(message.encoded);
    this.#postUpstream({ type: "send-stream", encoded: copy }, transfer);
  }

  async connect(): Promise<void> {
    const requestId = String(this.#nextRequestId++);
    await this.#rpc({ type: "connect", requestId });
    return this.connected;
  }

  async disconnect(): Promise<void> {
    const requestId = String(this.#nextRequestId++);
    await this.#rpc({ type: "disconnect", requestId });
  }

  async switchTransport(transport: string): Promise<void> {
    const requestId = String(this.#nextRequestId++);
    await this.#rpc({ type: "switch-transport", transport, requestId });
  }

  flushSync(): number {
    // For worker connections, we can't get a synchronous return value across the postMessage boundary
    // So we post the message and return 0 (unknown count)
    // The actual flush happens asynchronously in the worker
    this.#postUpstream({ type: "flush-sync" });
    return 0;
  }

  async flushAsync(signal?: AbortSignal): Promise<void> {
    if (this.#destroyed) throw new Error("Connection destroyed");
    const requestId = String(this.#nextRequestId++);
    await this.#rpc({ type: "flush-async", requestId }, signal);
  }

  async destroy(): Promise<void> {
    if (this.#destroyed) return;
    this.#destroyed = true;
    this.#stopHeartbeat();
    this.#stopListeningForNetworkStatus();
    this.#stopListeningForPageHide();
    this.#postUpstream({ type: "destroy", tabId: "" });
    this.#fanOutWriter.close();
    this.#port.close();
    for (const [, pending] of this.#pendingRequests) {
      pending.reject(new Error("Connection destroyed"));
    }
    this.#pendingRequests.clear();
    for (const [, op] of this.#pendingFileOps) {
      op.reject(new Error("Connection destroyed"));
    }
    this.#pendingFileOps.clear();
    this.#connectedReject?.(new Error("Connection destroyed"));
    super.destroy();
  }

  // --- File operations (offloaded to worker) ---

  uploadFile(
    file: File,
    document: string,
    options?: { fileId?: string; encryptionKey?: CryptoKey },
  ): Promise<string> {
    const requestId = String(this.#nextRequestId++);
    return new Promise((resolve, reject) => {
      this.#pendingFileOps.set(requestId, { resolve, reject });
      this.#postUpstream({
        type: "file-upload",
        requestId,
        file,
        document,
        fileId: options?.fileId,
        encryptionKey: options?.encryptionKey,
      });
    });
  }

  downloadFile(
    fileId: string,
    document: string,
    options?: { encryptionKey?: CryptoKey; timeout?: number },
  ): Promise<File> {
    const requestId = String(this.#nextRequestId++);
    return new Promise((resolve, reject) => {
      this.#pendingFileOps.set(requestId, { resolve, reject });
      this.#postUpstream({
        type: "file-download",
        requestId,
        fileId,
        document,
        encryptionKey: options?.encryptionKey,
        timeout: options?.timeout,
      });
    });
  }

  // --- Init ---

  init(options: import("./protocol").SerializedConnectionOptions, tabId: string): void {
    this.#postUpstream({ type: "init", options, tabId });
  }

  // --- Network status forwarding ---

  forwardNetworkStatus(online: boolean): void {
    this.#postUpstream({ type: "network-status", online });
  }

  listenForNetworkStatus(): void {
    this.#stopListeningForNetworkStatus();
    if (typeof globalThis.addEventListener !== "function") return;
    this.#onlineHandler = () => this.forwardNetworkStatus(true);
    this.#offlineHandler = () => this.forwardNetworkStatus(false);
    globalThis.addEventListener("online", this.#onlineHandler);
    globalThis.addEventListener("offline", this.#offlineHandler);
  }

  #stopListeningForNetworkStatus(): void {
    if (this.#onlineHandler) {
      globalThis.removeEventListener("online", this.#onlineHandler);
      this.#onlineHandler = null;
    }
    if (this.#offlineHandler) {
      globalThis.removeEventListener("offline", this.#offlineHandler);
      this.#offlineHandler = null;
    }
  }

  // --- Page lifecycle ---

  /**
   * Destroy the connection when the page is being discarded, so the worker
   * releases this tab's port (and retracts its presence) immediately instead
   * of waiting for the port `close` event or the stale sweep. Skipped when the
   * page enters the back/forward cache (`persisted`), since it may come back
   * with this connection still live.
   */
  listenForPageHide(): void {
    this.#stopListeningForPageHide();
    if (typeof globalThis.addEventListener !== "function") return;
    this.#pagehideHandler = (event: Event) => {
      if ((event as PageTransitionEvent).persisted) return;
      void this.destroy();
    };
    globalThis.addEventListener("pagehide", this.#pagehideHandler);
  }

  #stopListeningForPageHide(): void {
    if (this.#pagehideHandler) {
      globalThis.removeEventListener("pagehide", this.#pagehideHandler);
      this.#pagehideHandler = null;
    }
  }

  // --- Heartbeat ---

  startHeartbeat(intervalMs = 5000, maxMisses = 2): void {
    this.#stopHeartbeat();
    this.#heartbeatIntervalMs = intervalMs;
    this.#heartbeatMaxMisses = maxMisses;
    this.#missedHeartbeats = 0;
    this.#heartbeatDead = false;
    this.#heartbeatInterval = setInterval(() => {
      this.#missedHeartbeats++;
      if (this.#missedHeartbeats > maxMisses) {
        // Presumed dead — but not terminal: if any downstream message arrives
        // later (the worker was alive and merely starved of event-loop time),
        // #handleMessage revives the connection. Without that path a single
        // false positive bricked the tab until a full page reload.
        this.#stopHeartbeat();
        this.#heartbeatDead = true;
        this.#stateBeforeHeartbeatTimeout = this.#state;
        this.#updateState({ type: "errored", error: new Error("Worker heartbeat timeout") });
        this.#onWorkerDeath?.();
        return;
      }
      this.#postUpstream({ type: "heartbeat" });
    }, intervalMs);
  }

  /**
   * The heartbeat declared the worker dead, yet a message just arrived from
   * it — the timeout was a false positive (typically a congested main thread
   * delaying ack delivery, not an actual worker crash). Restore the last live
   * state and restart the heartbeat. If the underlying connection state
   * really changed meanwhile, the worker's next `state-update` corrects it.
   */
  #reviveFromHeartbeatTimeout(): void {
    if (this.#destroyed) return;
    this.#heartbeatDead = false;
    const prior = this.#stateBeforeHeartbeatTimeout;
    this.#stateBeforeHeartbeatTimeout = null;
    if (prior && this.#state.type === "errored") {
      this.#updateState(prior);
    }
    this.startHeartbeat(this.#heartbeatIntervalMs, this.#heartbeatMaxMisses);
  }

  #stopHeartbeat(): void {
    if (this.#heartbeatInterval) {
      clearInterval(this.#heartbeatInterval);
      this.#heartbeatInterval = null;
    }
  }
}
