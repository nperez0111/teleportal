import { mountPanel } from "./panel";

export {
  createTeleportalDevtools,
  defineTeleportalDevtools,
  type TeleportalDevtoolsElement,
} from "./panel";
export * from "./state";

/** Pass directly to the plugins array in @tanstack/devtools. */
export const teleportalDevtoolsPlugin = {
  id: "teleportal",
  name: "Teleportal",
  render: mountPanel,
};
