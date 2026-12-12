import type { DevtoolsMessage } from "../types";
import type { VersionedUpdate } from "teleportal";
import { decodeUpdateOps, formatUpdateOp } from "./update-decoder";
import { getMessageTypeLabel } from "./message-utils";
import { awarenessSummary, isAwarenessNoise } from "./awareness-tracker";

const labels: Record<string, string> = {
  "sync-step-1": "Sync · state vector",
  "sync-step-2": "Sync · missing changes",
  "sync-done": "Sync complete",
  "presence-join": "Peer joined",
  "presence-leave": "Peer left",
  "presence-announce": "Announce presence",
  "presence-heartbeat": "Presence heartbeat",
  "awareness-update": "Awareness changed",
  "awareness-request": "Request awareness",
};

const summaries = new WeakMap<object, string>();
export function activityLabel({ message, awarenessChanges }: DevtoolsMessage) {
  if (awarenessChanges?.length) {
    const primary = awarenessChanges.find((c) => !isAwarenessNoise(c)) ?? awarenessChanges[0]!;
    return (
      `Awareness · ${awarenessSummary(primary)}` +
      (awarenessChanges.length > 1 ? ` · ${awarenessChanges.length} clients` : "")
    );
  }
  const cached = summaries.get(message);
  if (cached) return cached;
  const type = getMessageTypeLabel(message);
  let label = Object.hasOwn(labels, type) ? labels[type] : type;
  if (message.type === "doc" && message.payload.type === "update") {
    label = message.encrypted ? "Encrypted update" : "Document update";
    if (!message.encrypted && message.encoded.byteLength < 32768) {
      try {
        const { ops } = decodeUpdateOps(message.payload.update as VersionedUpdate);
        if (ops.length)
          label = formatUpdateOp(ops[0]) + (ops.length > 1 ? ` · +${ops.length - 1} more` : "");
      } catch {
        // Keep malformed payloads inspectable in the protocol view.
      }
    }
  }
  summaries.set(message, label);
  return label;
}

export function isBackground({ message, awarenessChanges }: DevtoolsMessage) {
  return (
    (message.type === "awareness" &&
      (message.payload.type === "awareness-request" ||
        awarenessChanges?.every(isAwarenessNoise) === true)) ||
    (message.type === "presence" && message.payload.type === "presence-heartbeat")
  );
}
