import { expect, test } from "bun:test";
import { AwarenessTracker } from "./awareness-tracker";
import { activityLabel, isBackground } from "./activity";
import type { DevtoolsMessage } from "../types";

test("a mixed batch surfaces the changed client even after a refresh", () => {
  const tracker = new AwarenessTracker();
  const clients = [1, 2].map((clientID) => ({
    clientID,
    clock: 1,
    state: { selection: { start: 3, end: 5 } },
  }));
  tracker.record("doc", clients);
  const update = clients.map((c) => ({ ...c, clock: 2 }));
  const entry = {
    message: { type: "awareness", payload: { type: "awareness-update" } },
    awarenessChanges: tracker.record("doc", update),
  } as DevtoolsMessage;
  expect(isBackground(entry)).toBe(true);
  entry.awarenessChanges = tracker.record("doc", [
    update[0]!,
    { clientID: 2, clock: 3, state: { selection: { start: 3, end: 12 } } },
  ]);
  expect(isBackground(entry)).toBe(false);
  expect(activityLabel(entry)).toContain("selection.end: 5 → 12");
});

test("awareness diffs use the latest accepted clock, scoped to a document and client", () => {
  const tracker = new AwarenessTracker();
  const record = (clock: number, state: unknown, doc = "a", clientID = 8) =>
    tracker.record(doc, [{ clientID, clock, state }])[0]!;
  expect(record(1, { user: { name: "Maya" }, x: 1 }).kind).toBe("initial");
  expect(record(2, { x: 1, user: { name: "Maya" } }).kind).toBe("refresh");
  expect(record(2, {}, "b").kind).toBe("initial");
  expect(record(3, {}, "a", 9).kind).toBe("initial");
  expect(record(2, { x: 999 }).kind).toBe("duplicate");
  expect(record(1, null).kind).toBe("stale");
  const change = record(5, { user: { name: "Leo" }, active: false });
  expect(change.previousClock).toBe(2);
  expect(change.fields).toEqual(["− x: 1", 'user.name: "Maya" → "Leo"', "+ active: false"]);
  expect(record(5, null).kind).toBe("removed");
  expect(record(5, {}).kind).toBe("duplicate");
  expect(record(6, {}).kind).toBe("returned");
});
