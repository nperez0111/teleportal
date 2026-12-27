import { mountPanel } from "./panel";

export { defineTeleportalDevtools } from "./panel";
export * from "./state";

/** Register with the Devframe hub's docks.register(). */
export function teleportalDevframe(importFrom = "teleportal/devtools/devframe") {
  return {
    id: "teleportal",
    title: "Teleportal",
    icon: "ph:plugs-connected",
    type: "custom-render" as const,
    renderer: { importFrom },
  };
}

interface DockContext {
  current: {
    domElements: { panel?: HTMLDivElement | null };
    events: {
      on(event: "dom:panel:mounted", listener: (panel: HTMLDivElement) => void): unknown;
    };
  };
}

/** Devframe caches the client script, but may replace the panel DOM. */
export default function setup({ current }: DockContext) {
  current.events.on("dom:panel:mounted", mountPanel);
  if (current.domElements.panel) mountPanel(current.domElements.panel);
}
