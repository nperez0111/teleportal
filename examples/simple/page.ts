// Bundle once so the guides always use the same Teleportal and Y.js as the server.
let page: Promise<string> | undefined;
export function simplePage() {
  return (page ??= buildPage());
}
async function buildPage() {
  const { outputs } = await Bun.build({
    entrypoints: [`${import.meta.dir}/client.ts`],
    target: "browser",
    minify: true,
  });
  const script = await outputs[0].text();
  const html = await Bun.file(`${import.meta.dir}/index.html`).text();
  return html.replace("/* client */", () => script.replace(/<\/script/gi, "<\\/script"));
}
