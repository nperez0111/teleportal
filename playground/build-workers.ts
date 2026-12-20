import { $ } from "bun";

// lib0 needs the browser base64 code path in SharedWorkers, which lack window.
const banner =
  'if(typeof globalThis.window==="undefined")globalThis.window=globalThis;' +
  'if(typeof globalThis.document==="undefined")globalThis.document={};';

await $`bun build src/worker.ts src/docs-cursors.ts --outdir .worker-dist --target browser --format esm --banner=${banner}`.cwd(
  import.meta.dir,
);
