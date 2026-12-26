import * as Y from "@y/y";

// Yjs requires ArrayBuffer-backed views for merging. Copy shared buffers only.
function localView(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return bytes.buffer instanceof ArrayBuffer
    ? (bytes as Uint8Array<ArrayBuffer>)
    : new Uint8Array(bytes);
}
export function mergeUpdatesV2(updates: Uint8Array[]) {
  return Y.mergeUpdatesV2(updates.map(localView));
}
export function mergeUpdates(updates: Uint8Array[]) {
  return Y.mergeUpdates(updates.map(localView));
}

// Sidecar indexes use the bounding clock interval for each client.
function updateMeta({ inserts }: Y.ContentIds) {
  const from = new Map<number, number>();
  const to = new Map<number, number>();
  inserts.forEach(({ clock, len }, client) => {
    if (!from.has(client)) from.set(client, clock);
    to.set(client, clock + len);
  });
  return { from, to };
}
export function parseUpdateMetaV2(update: Uint8Array) {
  return updateMeta(Y.createContentIdsFromUpdateV2(update));
}
export function parseUpdateMeta(update: Uint8Array) {
  return updateMeta(Y.createContentIdsFromUpdate(update));
}
