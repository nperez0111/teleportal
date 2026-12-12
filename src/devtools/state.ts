import { SettingsManager } from "./settings-manager";
import { EventManager } from "./event-manager";
import { FilterManager } from "./filter-manager";

export type DevtoolsState = ReturnType<typeof createDevtoolsState>;

/**
 * Creates a fresh, isolated devtools state. Most integrations should use
 * {@link getDevtoolsState} instead so history survives panel close/open.
 */
export function createDevtoolsState() {
  const settingsManager = new SettingsManager();
  const eventManager = new EventManager(settingsManager);
  const filterManager = new FilterManager(settingsManager);
  return {
    settingsManager,
    eventManager,
    filterManager,
  };
}

let sharedState: DevtoolsState | null = null;

/**
 * Returns the shared devtools state, creating it on first call. The state
 * keeps collecting messages, documents, presence, and the connection timeline
 * while the panel is closed (bounded by the message limit), so reopening the
 * devtools shows history instead of starting empty.
 */
export function getDevtoolsState(): DevtoolsState {
  if (!sharedState) {
    sharedState = createDevtoolsState();
  }
  return sharedState;
}

/**
 * Tears down the shared state entirely: unsubscribes from all teleportal
 * events and drops collected history. Only needed when the host app wants to
 * stop background collection — closing the panel doesn't require this.
 */
export function destroyDevtoolsState() {
  if (sharedState) {
    sharedState.eventManager.destroy();
    sharedState = null;
  }
}
