declare module "@excalidraw/excalidraw/index.css";

declare module "pica/dist/pica.js" {
  const pica: (...args: unknown[]) => unknown;
  export = pica;
}
