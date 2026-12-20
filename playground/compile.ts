import { build } from "bun";

const result = await build({
  entrypoints: ["playground/bun/server.ts"],
  target: "bun",
  // Drop the development HTML import before Bun bundles a second copy of the UI.
  define: { "Bun.isStandaloneExecutable": "true" },
  compile: {
    aot: true,
    outfile: "playground/dist-bin/teleportal",
    assets: [
      "playground/dist",
      "playground/.worker-dist/worker.js",
      "playground/.worker-dist/docs-cursors.js",
    ],
    // Dynamic imports in dependencies prevent automatic trimming. These exclusions
    // apply only to the in-memory playground server, never to the browser or library.
    trim: {
      log: true,
      allow: ["intl"],
      remove: [
        "bundler",
        "spawn",
        "test",
        "inspector",
        "profiler",
        "native-code",
        "webassembly",
        "image",
        "sqlite",
        "sql",
        "redis",
        "s3",
        "temporal",
        "intl-segmenter",
      ],
    },
  },
});

for (const log of result.logs) console.log(log);
const binary = result.outputs[0].path;
console.info(`${binary} (${(Bun.file(binary).size / 1e6).toFixed(1)} MB)`);
