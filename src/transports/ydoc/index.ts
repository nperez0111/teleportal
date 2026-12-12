import { applyAwarenessUpdate, Awareness, encodeAwarenessUpdate } from "y-protocols/awareness";
import * as Y from "yjs";

import {
  AwarenessMessage,
  type AwarenessUpdateMessage,
  type ClientContext,
  DocMessage,
  Message,
  Observable,
  type Sink,
  type Source,
  type StateVector,
  type SyncStep2UpdateV2,
  type Transport,
  type UpdateV1,
  type UpdateV2,
  type VersionedSyncStep2Update,
  type VersionedUpdate,
} from "teleportal";
import { convertToV2, mergeUpdates } from "teleportal/protocol";
import {
  decodeContentEncryptedPayload,
  encodeContentEncryptedPayload,
  type EncryptedUpdatePayload,
} from "teleportal/protocol/encryption";
import { compose } from "teleportal/transports";
import { createChannel } from "../../lib/iter";

export function getSyncTransactionOrigin(ydoc: Y.Doc) {
  return ydoc.clientID + "-sync";
}

export interface YDocSourceHandler {
  onUpdate(update: VersionedUpdate): Promise<Message>;
  onAwarenessUpdate(update: AwarenessUpdateMessage): Promise<Message>;
  start(): Promise<Message>;
  destroy?: () => void;
}

export interface YDocSinkHandler {
  handleSyncStep1(stateVector: StateVector): Promise<DocMessage<ClientContext>>;
  handleSyncStep2(syncStep2: VersionedSyncStep2Update): Promise<void | Message<ClientContext>>;
  handleUpdate(update: VersionedUpdate): Promise<void>;
  handleAwarenessUpdate(update: AwarenessUpdateMessage): Promise<void>;
  handleAwarenessRequest(update: AwarenessUpdateMessage): Promise<AwarenessMessage<ClientContext>>;
}

/**
 * Makes a {@link Source} from a {@link Y.Doc} and a document name
 */
export function getYDocSource<Context extends ClientContext>({
  ydoc = new Y.Doc(),
  context = { clientId: "local" } as Context,
  document,
  awareness = new Awareness(ydoc),
  observer = new Observable<{
    message: (message: Message) => void;
  }>(),
  updateBatchIntervalMs = 0,
  handler = {
    async onUpdate(update: VersionedUpdate) {
      const v2 = update.version === 2 ? update.data : convertToV2(update);
      const payload = encodeContentEncryptedPayload({
        structureUpdate: v2,
        encryptedSidecars: [],
      });
      return new DocMessage(
        document,
        {
          type: "update",
          update: { version: 2, data: payload } as unknown as VersionedUpdate,
        },
        context,
      );
    },
    async onAwarenessUpdate(update) {
      return new AwarenessMessage(
        document,
        {
          type: "awareness-update",
          update: update as AwarenessUpdateMessage,
        },
        context,
      );
    },
    async start() {
      return new DocMessage(
        document,
        {
          type: "sync-step-1",
          sv: Y.encodeStateVector(ydoc) as StateVector,
        },
        context,
      );
    },
  },
}: {
  ydoc?: Y.Doc;
  context?: Context;
  document: string;
  awareness?: Awareness;
  observer?: Observable<{
    message: (message: Message) => void;
  }>;
  handler?: YDocSourceHandler;
  /**
   * Batch interval in ms for merging cleartext updates before passing them
   * to the handler. When > 0, rapid Y.Doc updates are accumulated and merged
   * via `Y.mergeUpdatesV2` so the handler receives fewer, larger updates.
   * Set to 0 to disable (every update is forwarded immediately).
   *
   * @default 0
   */
  updateBatchIntervalMs?: number;
}): Source<
  Context,
  {
    ydoc: Y.Doc;
    awareness: Awareness;
    handler: YDocSourceHandler;
    drainPendingUpdates: (signal?: AbortSignal) => Promise<void>;
  }
> {
  // Numeric markers acknowledge a drain only after the consumer processes its batch.
  const channel = createChannel<Message<Context> | number>();
  const drains = new Map<number, PromiseWithResolvers<void>>();
  let nextDrain = 0;
  let isDestroyed = false;

  function stopDraining() {
    isDestroyed = true;
    for (const drain of drains.values()) drain.reject(new Error("Y.Doc source closed"));
    drains.clear();
  }

  let pendingUpdates: UpdateV2[] = [];
  let batchTimer: ReturnType<typeof setTimeout> | null = null;

  function clearBatchTimer() {
    if (batchTimer !== null) {
      clearTimeout(batchTimer);
      batchTimer = null;
    }
  }

  // Start encryption concurrently but release each result in Y.js clock order.
  let sends = Promise.resolve();
  // Hold successful messages behind a failed edit. Only retry failed encodings:
  // a successful handler may already have accumulated an encrypted sidecar.
  type Held = VersionedUpdate | Message<Context>;
  let failure: { error: unknown; reported: boolean; held: Held[] } | undefined;

  function enqueue(update: VersionedUpdate) {
    // Observe rejections immediately, even when an earlier update is still pending.
    const encoded = Promise.try(() => handler.onUpdate(update));
    sends = Promise.allSettled([sends, encoded]).then(([, result]) => {
      if (result.status === "rejected") {
        failure ??= { error: result.reason, reported: false, held: [] };
        failure.held.push(update);
      } else if (failure) failure.held.push(result.value);
      else channel.trySend(result.value);
    });
  }

  async function retryHeld(held: Held[]) {
    for (const [index, item] of held.entries()) {
      if (isDestroyed) return;
      try {
        channel.trySend("version" in item ? await handler.onUpdate(item) : item);
      } catch (error) {
        failure = { error, reported: false, held: held.slice(index) };
        return;
      }
    }
    failure = undefined;
  }

  function drainPendingUpdates(signal?: AbortSignal) {
    if (isDestroyed) return Promise.reject(new Error("Y.Doc source closed"));
    if (signal?.aborted) return Promise.reject(signal.reason);
    flushBatch();
    const id = nextDrain++;
    const drain = Promise.withResolvers<void>();
    drains.set(id, drain);
    const abort = () => drain.reject(signal?.reason);
    signal?.addEventListener("abort", abort, { once: true });
    // Concurrent drains observe the same attempt. A later drain may retry it.
    const retry = failure?.reported ? failure : undefined;
    sends = sends.then(async () => {
      if (isDestroyed || signal?.aborted) return;
      if (retry && retry === failure) await retryHeld(retry.held);
      if (isDestroyed || signal?.aborted) return;
      if (failure) {
        failure.reported = true;
        drain.reject(failure.error);
      } else {
        channel.send(id);
      }
    });
    return drain.promise.finally(() => {
      drains.delete(id);
      signal?.removeEventListener("abort", abort);
    });
  }

  function flushBatch() {
    clearBatchTimer();
    const updates = pendingUpdates;
    if (updates.length === 0) return;
    pendingUpdates = [];

    const merged: VersionedUpdate = {
      version: 2,
      data: updates.length === 1 ? updates[0] : mergeUpdates(updates),
    };
    enqueue(merged);
  }

  const onUpdate = ydoc.on("update", (update: Uint8Array, origin: any) => {
    if (origin === getSyncTransactionOrigin(ydoc) || isDestroyed) {
      return;
    }

    if (updateBatchIntervalMs <= 0) {
      const versioned: VersionedUpdate = { version: 1, data: update as UpdateV1 };
      enqueue(versioned);
      return;
    }

    const v2 = convertToV2({ version: 1, data: update as UpdateV1 });
    pendingUpdates.push(v2);
    if (batchTimer === null) {
      batchTimer = setTimeout(() => {
        batchTimer = null;
        flushBatch();
      }, updateBatchIntervalMs);
    }
  });

  // Shared teardown for both ydoc and awareness `destroy` events.
  async function shutdown() {
    if (isDestroyed) return;
    stopDraining();
    flushBatch();
    await sends;
    if (handler.destroy) await handler.destroy();
    channel.close();
  }

  const onDestroy = ydoc.on("destroy", shutdown);

  const onAwarenessUpdate = async (_clients: any, origin: any) => {
    if (origin === getSyncTransactionOrigin(ydoc) || isDestroyed) return;
    const update = encodeAwarenessUpdate(awareness, [awareness.clientID]) as AwarenessUpdateMessage;
    channel.trySend(await handler.onAwarenessUpdate(update));
  };
  awareness.on("update", onAwarenessUpdate);

  const onAwarenessDestroy = shutdown;
  awareness.on("destroy", onAwarenessDestroy);

  const onMessage = (message: Message) => {
    channel.trySend(message as Message<Context>);
  };
  observer.on("message", onMessage);

  // Wrap the channel with cleanup on iteration end
  async function* sourceWithCleanup(): AsyncIterable<Message<Context>[]> {
    try {
      for await (const batch of channel) {
        // Resume after yield only once the consumer has processed the batch.
        if (batch.every((item) => typeof item !== "number")) {
          yield batch;
          continue;
        }
        const messages = batch.filter((item) => typeof item !== "number");
        if (messages.length) yield messages;
        for (const item of batch) {
          if (typeof item === "number") drains.get(item)?.resolve();
        }
      }
    } finally {
      stopDraining();
      clearBatchTimer();
      pendingUpdates = [];
      ydoc.off("update", onUpdate);
      ydoc.off("destroy", onDestroy);
      awareness.off("update", onAwarenessUpdate);
      awareness.off("destroy", onAwarenessDestroy);
      observer.off("message", onMessage);
    }
  }

  return {
    ydoc,
    awareness,
    handler,
    drainPendingUpdates,
    source: sourceWithCleanup(),
  };
}

/** Makes a {@link Sink} from a {@link Y.Doc} and a document name. */
export function getYDocSink<Context extends ClientContext>({
  ydoc = new Y.Doc(),
  context,
  document,
  awareness = new Awareness(ydoc),
  observer = new Observable<{
    message: (message: Message) => void;
  }>(),
  handler = {
    async handleAwarenessUpdate(update) {
      applyAwarenessUpdate(awareness, update, getSyncTransactionOrigin(ydoc));
    },
    async handleAwarenessRequest(update) {
      return new AwarenessMessage(
        document,
        {
          type: "awareness-update",
          update,
        },
        context,
      );
    },
    async handleSyncStep1(stateVector) {
      const diff = Y.encodeStateAsUpdateV2(ydoc, stateVector);
      const payload = encodeContentEncryptedPayload({
        structureUpdate: diff,
        encryptedSidecars: [],
      });
      return new DocMessage(
        document,
        {
          type: "sync-step-2",
          update: {
            version: 2,
            data: payload as unknown as SyncStep2UpdateV2,
          },
        },
        context,
      );
    },
    async handleSyncStep2(syncStep2) {
      const decoded = decodeContentEncryptedPayload(
        syncStep2.data as unknown as EncryptedUpdatePayload,
      );
      if (decoded.structureUpdate.length > 0) {
        Y.applyUpdateV2(ydoc, decoded.structureUpdate, getSyncTransactionOrigin(ydoc));
      }
    },
    async handleUpdate(update) {
      const decoded = decodeContentEncryptedPayload(update.data as EncryptedUpdatePayload);
      if (decoded.structureUpdate.length > 0) {
        Y.applyUpdateV2(ydoc, decoded.structureUpdate, getSyncTransactionOrigin(ydoc));
      }
    },
  },
}: {
  ydoc?: Y.Doc;
  context?: Context;
  document: string;
  awareness?: Awareness;
  observer?: Observable<{
    message: (message: Message) => void;
  }>;
  handler?: YDocSinkHandler;
}): Sink<
  Context,
  {
    ydoc: Y.Doc;
    awareness: Awareness;
    synced: Promise<void>;
  }
> {
  let onSynced: (success: boolean, error?: Error) => void;
  let closed = false;

  // Settle the `synced` promise exactly once; later calls are no-ops.
  const settleSync = (success: boolean, error?: Error) => {
    onSynced(success, error);
    onSynced = () => {};
  };

  const synced = new Promise<void>((resolve, reject) => {
    onSynced = (success: boolean, error?: Error) => {
      if (success) resolve();
      else reject(error ?? new Error("YDoc cancelled"));
    };
  });
  // Awaiting `synced` is optional. `close()` rejects it (e.g. switching
  // documents before sync completes), so attach a no-op rejection handler to
  // keep an unconsumed `synced` from surfacing as an unhandled rejection. Real
  // consumers attach their own handlers and still observe the rejection.
  synced.catch(() => {});

  return {
    synced,
    ydoc,
    awareness,
    async write(chunk) {
      if (closed) return;
      try {
        if (
          (chunk.type === "doc" || chunk.type === "awareness") &&
          (chunk.document !== document || chunk.context.clientId === "local")
        ) {
          return;
        }
        if (ydoc.isDestroyed) {
          throw new Error("YDoc is destroyed");
        }
        switch (chunk.type) {
          case "awareness": {
            switch (chunk.payload.type) {
              case "awareness-update": {
                handler.handleAwarenessUpdate(chunk.payload.update);
                break;
              }
              case "awareness-request": {
                const update = encodeAwarenessUpdate(awareness, [
                  awareness.clientID,
                ]) as AwarenessUpdateMessage;
                observer.call("message", await handler.handleAwarenessRequest(update));
                break;
              }
              default: {
                const _exhaustive: never = chunk.payload;
                throw new Error("Invalid chunk.payload.type", {
                  cause: { chunk: _exhaustive },
                });
              }
            }
            break;
          }
          case "doc": {
            switch (chunk.payload.type) {
              case "sync-step-1": {
                const response = await handler.handleSyncStep1(chunk.payload.sv);
                observer.call("message", response);
                break;
              }
              case "sync-step-2": {
                const compaction = await handler.handleSyncStep2(chunk.payload.update);
                if (compaction) {
                  observer.call("message", compaction);
                }
                break;
              }
              case "update": {
                await handler.handleUpdate(chunk.payload.update);
                break;
              }
              case "sync-done": {
                settleSync(true);
                break;
              }
              case "auth-message": {
                throw new Error(chunk.payload.reason);
              }
              default: {
                const _exhaustive: never = chunk.payload;
                throw new Error("Invalid chunk.payload.type", {
                  cause: { chunk: _exhaustive },
                });
              }
            }
            break;
          }
          case "rpc":
          case "ack":
          case "presence":
            break;
          default: {
            const _exhaustive: never = chunk;
            void _exhaustive;
            break;
          }
        }
      } catch (err) {
        settleSync(false, err instanceof Error ? err : new Error(String(err)));
        throw err;
      }
    },
    close() {
      closed = true;
      settleSync(false);
    },
  };
}

/** Makes a {@link Transport} from a {@link Y.Doc} and a document name. */
export function getYTransportFromYDoc<Context extends ClientContext>({
  ydoc = new Y.Doc(),
  context = { clientId: "local" } as Context,
  document,
  awareness = new Awareness(ydoc),
  handler,
  observer = new Observable<{
    message: (message: Message) => void;
  }>(),
}: {
  ydoc?: Y.Doc;
  context?: Context;
  document: string;
  awareness?: Awareness;
  handler?: YDocSinkHandler & YDocSourceHandler;
  /** An observer which can inject messages into the source stream. */
  observer?: Observable<{
    message: (message: Message) => void;
  }>;
}): Transport<
  Context,
  {
    ydoc: Y.Doc;
    awareness: Awareness;
    synced: Promise<void>;
    handler: Pick<YDocSourceHandler, "start">;
    drainPendingUpdates: (signal?: AbortSignal) => Promise<void>;
  }
> {
  return compose(
    getYDocSource<Context>({
      ydoc,
      awareness,
      document,
      observer,
      handler,
      context,
    }),
    getYDocSink<Context>({
      ydoc,
      awareness,
      document,
      observer,
      handler,
      context,
    }),
  );
}
