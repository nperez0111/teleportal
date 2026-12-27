import { createRoot } from "react-dom/client";
import { Shell } from "./components/shell";
import { defineTeleportalDevtools, getDevtoolsState } from "teleportal/devtools/tanstack-devtools";

const elem = document.getElementById("root")!;
const embedded = new URLSearchParams(location.search).get("show-sidebar") === "false";
// Collect the initial handshake even before Pepper opens the inspector.
defineTeleportalDevtools();
getDevtoolsState();
const app = <Shell embedded={embedded} />;

if (import.meta.hot) {
  // With hot module reloading, `import.meta.hot.data` is persisted.
  const root = (import.meta.hot.data.root ??= createRoot(elem));
  root.render(app);
} else {
  // The hot module reloading API is not available in production.
  createRoot(elem).render(app);
}
