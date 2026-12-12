import { ClientContext, Message, Observable, type Transport } from "teleportal";
import { Awareness } from "y-protocols/awareness.js";
import * as Y from "yjs";
import { compose } from "../utils";
import { getYDocSink, getYDocSource } from "../ydoc";
import { EncryptionClient } from "./client";
export { EncryptionClient } from "./client";

/**
 * Wraps a transport in encryption, encrypting all document messages that are sent through the transport.
 */
export function getEncryptedTransport(
  handler: EncryptionClient,
  options?: { updateBatchIntervalMs?: number },
): Transport<
  ClientContext,
  {
    ydoc: Y.Doc;
    awareness: Awareness;
    synced: Promise<void>;
    handler: EncryptionClient;
    drainPendingUpdates: (signal?: AbortSignal) => Promise<void>;
  }
> {
  const observer = new Observable<{
    message: (message: Message) => void;
  }>();

  handler.on("send-message", (message) => {
    observer.call("message", message);
  });

  const source = getYDocSource({
    ydoc: handler.ydoc,
    document: handler.document,
    awareness: handler.awareness,
    observer,
    handler,
    updateBatchIntervalMs: options?.updateBatchIntervalMs,
  });
  const sink = getYDocSink({
    ydoc: handler.ydoc,
    document: handler.document,
    awareness: handler.awareness,
    observer,
    handler,
  });

  const transport = compose(source, sink);

  return {
    ...transport,
    handler,
  };
}
