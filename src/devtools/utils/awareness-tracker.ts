import * as decoding from "lib0/decoding";

type Snapshot = { clientID: number; clock: number; state: unknown };
export type AwarenessChange = {
  clientID: number;
  clock: number;
  previousClock?: number;
  kind: "initial" | "refresh" | "changed" | "duplicate" | "stale" | "removed" | "returned";
  fields: string[];
};

export function decodeAwareness(update: Uint8Array): Snapshot[] {
  const decoder = decoding.createDecoder(update);
  const count = decoding.readVarUint(decoder);
  const clients: Snapshot[] = [];
  for (let i = 0; i < count; i++) {
    const clientID = decoding.readVarUint(decoder);
    const clock = decoding.readVarUint(decoder);
    const state = JSON.parse(decoding.readVarString(decoder));
    clients.push({ clientID, clock, state });
  }
  return clients;
}

function preview(value: unknown) {
  const text = JSON.stringify(value);
  return text.length > 90 ? text.slice(0, 89) + "…" : text;
}

function diff(before: unknown, after: unknown, fields: string[], path = "", depth = 0) {
  if (before === after || fields.length > 50) return;
  if (
    depth < 12 &&
    before &&
    after &&
    typeof before === "object" &&
    typeof after === "object" &&
    Array.isArray(before) === Array.isArray(after)
  ) {
    const a = before as Record<string, unknown>,
      b = after as Record<string, unknown>;
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const field = Array.isArray(before)
        ? `${path}[${key}]`
        : /^[\w$]+$/.test(key)
          ? path
            ? `${path}.${key}`
            : key
          : `${path}[${JSON.stringify(key)}]`;
      if (!Object.hasOwn(b, key)) fields.push(`− ${field}: ${preview(a[key])}`);
      else if (!Object.hasOwn(a, key)) fields.push(`+ ${field}: ${preview(b[key])}`);
      else diff(a[key], b[key], fields, field, depth + 1);
      if (fields.length > 50) break;
    }
  } else if (JSON.stringify(before) !== JSON.stringify(after)) {
    fields.push(`${path || "state"}: ${preview(before)} → ${preview(after)}`);
  }
}

export class AwarenessTracker {
  // Keep one baseline per client, bounded even as short-lived clients leave.
  private latest = new Map<string, Snapshot>();

  record(doc: string, clients: Snapshot[]): AwarenessChange[] {
    return clients.map((current) => {
      const { clientID, clock, state } = current;
      const key = `${doc}:${clientID}`;
      const prev = this.latest.get(key);
      const fields: string[] = [];
      let kind: AwarenessChange["kind"];
      // A peer can remove a client at its last known clock after a timeout.
      if (prev && clock < prev.clock) kind = "stale";
      else if (prev && clock === prev.clock && (state !== null || prev.state === null))
        kind = "duplicate";
      else {
        if (state === null) kind = prev?.state === null ? "refresh" : "removed";
        else if (!prev || prev.state === null) {
          kind = prev ? "returned" : "initial";
          diff({}, state, fields);
        } else {
          diff(prev.state, state, fields);
          kind = fields.length ? "changed" : "refresh";
        }
        this.latest.delete(key);
        this.latest.set(key, current);
        if (this.latest.size > 2000) this.latest.delete(this.latest.keys().next().value!);
      }
      if (fields.length > 50) fields[50] = "More changes in Payload…";
      return { clientID, clock, previousClock: prev?.clock, kind, fields };
    });
  }
}

export function isAwarenessNoise(change: AwarenessChange) {
  return change.kind === "refresh" || change.kind === "duplicate" || change.kind === "stale";
}

export function awarenessSummary(change: AwarenessChange) {
  switch (change.kind) {
    case "initial":
      return "First observed state";
    case "removed":
      return "State removed";
    case "returned":
      return "State restored";
    case "refresh":
      return "Refresh · no fields changed";
    case "duplicate":
      return "Repeated clock · ignored";
    case "stale":
      return "Older clock · ignored";
    case "changed":
      return (
        change.fields[0] + (change.fields.length > 1 ? ` · +${change.fields.length - 1} more` : "")
      );
  }
}
