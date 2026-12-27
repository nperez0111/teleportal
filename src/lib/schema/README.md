# `teleportal/schema`

Use `StandardSchemaV1` in public APIs. Teleportal RPC methods already accept
Standard Schema validators directly. Convert only at a boundary that requires
a different interface.

```ts
import { $delta } from "lib0/delta";
import { fromStandard, type StandardSchemaV1 } from "teleportal/schema";

function noteSchema(title: StandardSchemaV1<string>) {
  return $delta({ attrs: { title: fromStandard(title) }, text: true });
}
```

`fromStandard` returns a lib0 guard. Use synchronous, pure validators with
matching input and output types. The validator sees the original value.
The guard throws on asynchronous validation and ignores parsed output, so
avoid coercion, trimming, defaults, and stripping unknown keys.

For Yjs, check a snapshot with `noteSchema(title).check(node.toDelta({ deep: true }))`.
Delta attributes are partial: this checks a title when present. `Y.$node`
alone checks node identity and name. Neither check enforces future edits.

To expose a lib0 guard to Standard Schema consumers, use `toStandard`:

```ts
import * as s from "lib0/schema";
import { toStandard } from "teleportal/schema";

const request = toStandard(s.$object({ title: s.$string }), "Expected a title");
```

Successful validation returns the original value. Failures produce one issue
with the supplied message (default: `Invalid content`).
