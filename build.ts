import { $ } from "bun";
import pkg from "./package.json";

// Keep every public subpath and its declarations in sync with the published exports.
const entrypoints = Object.values(pkg.exports).map((path) =>
  path.replace("./dist/", "./src/").replace(/\.mjs$/, ".ts"),
);

await $`rm -rf dist`;
await Bun.build({
  entrypoints,
  root: "./src",
  outdir: "./dist",
  naming: { entry: "[dir]/[name].mjs" },
  format: "esm",
  packages: "external",
  splitting: true,
  dts: true,
});
