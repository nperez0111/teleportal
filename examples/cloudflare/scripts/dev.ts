import { Miniflare } from "miniflare";
import config from "../wrangler.toml";

const root = `${import.meta.dir}/..`;

// Serve workerd directly: Wrangler's dev proxy cannot forward requests under Bun.
export async function createLocalWorker(port = 0) {
  const { outputs } = await Bun.build({
    entrypoints: [`${root}/${config.main}`],
    target: "browser",
    external: ["cloudflare:*"],
  });
  const { name: binding, class_name: exportName } = config.durable_objects.bindings[0];
  return new Miniflare({
    port,
    cf: false,
    enableDevRegistry: false,
    resourcePersistencePath: port ? `${root}/.wrangler/state` : undefined,
    workers: [
      {
        config: {
          name: config.name,
          compatibilityDate: config.compatibility_date,
          compatibilityFlags: config.compatibility_flags,
          manifest: {
            mainModule: "worker.mjs",
            modules: { "worker.mjs": { type: "esm", contents: await outputs[0].text() } },
          },
          env: { [binding]: { type: "durable-object", worker: config.name, exportName } },
          exports: { [exportName]: { type: "durable-object", storage: "sqlite" } },
          assets: { directory: `${root}/${config.assets.directory}`, hasUserWorker: true },
        },
      },
    ],
  });
}

if (import.meta.main) {
  const worker = await createLocalWorker(Number(Bun.env.PORT ?? 8787));
  console.log(`Server running on ${await worker.ready}`);
  process.once("SIGINT", () => worker.dispose());
  process.once("SIGTERM", () => worker.dispose());
}
