---
title: Concurrency-Safe Y.js Patterns
impact: CRITICAL
tags: yjs, concurrency, ymap, yarray, ytext, fractional-indexing
---

## Concurrency-Safe Y.js Patterns

**Impact: CRITICAL**

When deciding how granular your Y.js structure should be, the key question is:

> **"Will two users ever edit these values at the same time — and what do we want to happen?"**

Yjs's merge behavior is **different for each shared type**. Knowing which type gives you which semantics is the core of getting concurrent editing right.

### Node Attributes: Last-Writer-Wins by `clientID` (not timestamp)

Per the Yjs internals: _"Maps are lists of entries. The last inserted entry for each key is used, and all other duplicates for each key are flagged as deleted."_

When two clients concurrently write different values to the **same key**, Yjs deterministically picks one to win — the client with the **higher `clientID`**, not the later wall-clock timestamp. This matters:

- Concurrent writes **do not merge character-by-character**. `ymap.setAttr("role", "editor")` vs. a concurrent `ymap.setAttr("role", "reader")` resolves to one of those two values atomically, never something like `"readitor"`.
- LWW-by-clientID is deterministic but **not intuitive**: a later edit on the lower-`clientID` peer can lose to an earlier edit on the higher-`clientID` peer.
- **Counters and other read-modify-write patterns silently lose writes.** If both clients read `5`, both write `6`, one write is discarded. Use per-client keys (`ymap.setAttr(ydoc.clientID, value)`) and sum on read, or use a dedicated LWW-with-timestamp library.

> text in a `Y.Node` is the exception — it uses a character-level CRDT that _does_ merge concurrent keystrokes. See below.

### Group Values by How They Change, Not by What They Describe

- **Always change together** (e.g. `updatedBy` + `updatedAt`): store as a single atomic value. Splitting them into separate node attributes entries adds CRDT overhead without concurrent-edit benefit, and observers can fire with a `updatedBy` that doesn't match the current `updatedAt`.
- **Can change independently** (e.g. a document's `title` and its `status`): store as separate entries so concurrent edits to one don't overwrite the other.
- **User-editable text** (e.g. a title a user types into): use text in a `Y.Node` for character-level merging.
- **Value selected from a set** (e.g. a dropdown): use a plain value that overwrites atomically (LWW-by-clientID).

Match Y.js granularity to how your UI actually works.

```typescript
// These always change together — combine into one value
yDoc.setAttr("lastUpdate", `${userId}|${Date.now()}`);
// Read: const [updatedBy, updatedAt] = value.split("|");

// These change independently — keep separate
yDoc.setAttr("name", new Y.Node()); // user types into this
yDoc.setAttr("role", 0); // user selects from dropdown
yDoc.setAttr("archived", true); // user toggles a checkbox
```

### `Array<Object>` → `Map<id, Object>`

A sequence of children is correct for append-only sequences (logs, chat messages). For user-editable collections, it has four real problems:

1. **"Move" is actually delete + insert.** Once a shared type is inserted into a document it cannot be relocated. A UI-level reorder must delete the original item and insert a new one. Concurrent edits to the "moved" original are lost because the original item is gone.
2. **Reorder collisions produce duplicates.** Two clients dragging the same item to different positions delete once and insert twice — the item now appears in two places and Yjs can't tell it's the same thing.
3. **Index-based references are unstable.** "The item at index 3" changes meaning whenever anyone inserts at a lower index.
4. **Range-insert interleaving.** Two clients inserting ranges at the same position can produce interleaved output.

Give each entity its own `Y.Node`, stored as an attribute under its stable ID. Keep its position in a separate `index` attribute on that node so a move can merge with edits to other fields.

### Ordering with `teleportal/fractional-indexing`

Read the current order on drop. Exclude the moving item when choosing its new neighbors. Use `null` or `undefined` for a missing neighbor at either end.

```typescript
import * as Y from "@y/y";
import {
  compareIndexedItems,
  generateKeyBetween,
  isFractionalIndex,
} from "teleportal/fractional-indexing";

function orderedItems(doc: Y.Doc) {
  return Object.entries(doc.get("items").getAttrs())
    .map(([id, node]) => {
      if (!(node instanceof Y.Node)) throw new Error("Invalid item");
      const index = node.getAttr("index");
      if (!isFractionalIndex(index)) throw new Error("Invalid position");
      return { id, index, node };
    })
    .sort(compareIndexedItems);
}

// Move the third item between the first two when their positions are distinct.
function moveThirdItem(doc: Y.Doc) {
  const [left, right, item] = orderedItems(doc);
  if (!item || left.index === right.index) return;
  item.node.setAttr("index", generateKeyBetween(left.index, right.index, doc.clientID));
}
```

Pass `doc.clientID` to distinguish concurrent writers in the same gap. Appending it yourself can cross the right bound. For multiple items, use `generateNKeysBetween(left.index, right.index, count, doc.clientID)` and assign the keys in one transaction. Concurrent batches can interleave.

`compareIndexedItems` uses case-sensitive string order and breaks ties by stable item ID. Locale-sensitive sorting can disagree across replicas. If two neighbors have the same key, include the new item in the tied group and generate fresh keys for that group between its distinct outside neighbors. See the [complete move example](https://teleportal.tools/guides/fractional-indexing/#move-a-card).

### Known Set of Strings → Number

When a field is an enum — a known, finite set like `"editor" | "reader"` or `"table" | "kanban"` — prefer a numeric code to the string label.

Concurrent writes don't corrupt either form (both are LWW-by-clientID on node attributes, not character-merged). The reasons are:

- **Smaller encoding** in the Yjs binary format.
- **Cheap to rename labels** without touching documents.
- **Intent:** numeric code signals "this is a selection, not typed text" — matches the text in a `Y.Node` vs. plain-value split in the next section.

```typescript
// OK: string enum — correct but larger and label-coupled
yMap.setAttr("role", "editor");

// Better: numeric enum — compact, label-independent
const ROLES = ["editor", "reader"] as const;
yMap.setAttr("role", 0);
// Read: ROLES[yMap.getAttr("role")] → "editor"
```

### Text in a `Y.Node` Only for Collaboratively Edited Strings

Text in a `Y.Node` uses a character-level CRDT that merges concurrent keystrokes into a single readable result. Use it where two users might realistically type at the same time — a document title, a paragraph of prose.

For strings that are swapped wholesale — dropdown selections, enum labels — use a plain value. text in a `Y.Node` for these is overkill (unused CRDT metadata per character) and wrong (text in a `Y.Node` can't cleanly "replace" — it appends/deletes, producing odd histories and diffs).

```typescript
// Document title — users may type simultaneously
const yTitle = new Y.Node();
yTitle.insert(0, "My Document");
yDoc.setAttr("title", yTitle);

// View type — user picks from a dropdown, no concurrent typing
yView.setAttr("type", 0); // 0 = "table"
```

### Awareness, Not the Y.Doc, for Ephemeral State

Cursor positions, text selections, typing indicators, "who's viewing," hover state — this kind of per-session signal should live in the **Awareness** protocol, not the Y.Doc.

Awareness is a separate channel that Yjs providers expose alongside document sync:

- **Ephemeral:** state exists only while a client is connected, and auto-cleans when the client disconnects.
- **Per-client state:** Awareness maps `clientID → state`, so each client writes its own slot — no concurrent-write conflicts on the same key.
- **Not persisted:** Awareness doesn't go into the Y.Doc's update stream or history.

```typescript
// Good: cursor in Awareness
provider.awareness.setLocalStateField("cursor", { x, y, selection });

// Read other users' cursors
for (const [clientID, state] of provider.awareness.getStates()) {
  renderRemoteCursor(clientID, state.cursor);
}
```

Putting ephemeral state in the Y.Doc has three real costs: history pollution (every cursor move is a permanent edit), **tombstone accumulation** (see `optimization.md` on node attributes tombstones), and sync amplification (every move syncs to every peer forever, not just currently-connected ones).

Rule of thumb: if the state should disappear when the tab closes, it belongs in Awareness.

### Single-Writer Keys for Counters and Shared Tallies

Because Each node attribute is last-writer-wins by `clientID`, **read-modify-write loses writes** under concurrency:

```typescript
// Bad: concurrent increments silently drop one
ymap.setAttr("count", (ymap.getAttr("count") ?? 0) + 1);
// Both clients read 5, both write 6, one increment is lost
```

The fix is to give each client its own sub-key and aggregate on read:

```typescript
// Good: each client writes only to its own slot
const counts = ymap.getAttr("counts") as Y.Node;
const myKey = String(ydoc.clientID);
counts.setAttr(myKey, (counts.getAttr(myKey) ?? 0) + 1);

// Read: sum across all clients
const total = [...counts.values()].reduce((a, b) => a + b, 0);
```

Apply this to:

- **View/reaction counters** — each client tallies its own contribution.
- **"Who's in this room" sets** — each client writes its presence to `clientID`, others read the map.
- **Per-client state that shouldn't overwrite other clients** — settings, drafts, saved positions.

For counters that need to survive disconnects but still need proper last-write-wins semantics (e.g. across multiple sessions of the same user), use an external library like [`y-lwwmap`](https://github.com/rozek/y-lwwmap) that attaches explicit timestamps.

### Match Granularity to the Editing Surface

Not every field needs a CRDT entry of its own:

- **UI-editable fields** (filters, column widths, sort orders) → decomposed node attributes / node children for concurrent safety.
- **Write-once metadata** (`createdAt`, `createdBy`) → a plain value is fine.
- **Small, rarely-edited data** (enum option lists) → a JSON string is acceptable.

```typescript
// Filters: users edit via UI → use node attributes for concurrent safety
const yFilters = new Y.Node();

// Enum options: rarely edited, small → JSON string is fine
ySchema.setAttr("enum", JSON.stringify(enumOptions));

// createdAt: set once, never edited → plain value
yDoc.setAttr("createdAt", Date.now());
```
