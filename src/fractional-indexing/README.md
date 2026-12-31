# `teleportal/fractional-indexing`

Give each list item a stable ID and a sortable string `index`. To move an item,
change just its index. The other items keep their positions and IDs.

```ts
import { generateKeyBetween, generateNKeysBetween } from "teleportal/fractional-indexing";

const first = generateKeyBetween(null, null); // "a0"
const last = generateKeyBetween(first, null); // "a1"
generateKeyBetween(null, first); // "Zz"
generateKeyBetween(first, last); // "a0V"
generateNKeysBetween(first, last, 3); // ["a0G", "a0V", "a0l"]
```

## Choosing positions

- `generateKeyBetween(left, right, clientId?)` returns one key strictly inside
  the gap. Use `null` or `undefined` for either open end.
- `generateNKeysBetween(left, right, count, clientId?)` returns `count` keys in
  increasing order. Use it for a paste, import, or multi-item move. It uses
  consecutive integers at open ends while they are available, then splits the
  remaining gap in a balanced order to keep keys short. Repeatedly inserting
  at one edge of a narrow gap grows keys.
- `isFractionalIndex(value)` checks whether a stored value is a valid key.
  In TypeScript it narrows the value to `FractionalIndex`, the branded string
  type returned by the generators.
  The generators throw `TypeError` for malformed keys and `RangeError` for
  equal or reversed bounds, invalid client IDs, or invalid array lengths.

Keys use David Greenspan's variable-length integer scheme with base-62 digits
`0–9`, `A–Z`, `a–z`. Compare keys with JavaScript's `<` and `>` or use a
binary collation in storage. Locale-aware comparisons can change the order.

## Concurrent edits

Pass the current `doc.clientID` as the last argument to either generator.
Distinct writers then get distinct keys even when they insert into the same
gap offline. The generator leaves room for the ID inside the gap; appending
text yourself can put the key past the right neighbor.

```ts
import { compareIndexedItems, generateKeyBetween } from "teleportal/fractional-indexing";

const items = [
  { id: "alice", index: generateKeyBetween("a0", "a1", 1) },
  { id: "bob", index: generateKeyBetween("a0", "a1", 2) },
].sort(compareIndexedItems);

// After syncing, a third writer can still insert between these items.
const index = generateKeyBetween(items[0].index, items[1].index, 3);
```

Client IDs must be non-negative safe integers. The same inputs always give the
same result, so reusing a gap with the same client ID or omitting IDs can lead
to ties. `compareIndexedItems` compares `index` first, then the stable string
`id`, so replicas agree even on ties. Concurrent batches may interleave.

There is no key strictly between two equal keys. To insert inside a tie, sort
the tied items, include the new item at the desired position, then call
`generateNKeysBetween` with the group's **outside** neighbors. Assign the
resulting keys to that group in a single transaction.

See the [Y.js list guide](https://teleportal.tools/guides/fractional-indexing/)
and the [movable-tree sibling example](../movable-tree/README.md#ordering-siblings).
