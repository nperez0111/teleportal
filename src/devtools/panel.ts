import { DevtoolsLayout } from "./components/devtools-layout";
import { getDevtoolsState, type DevtoolsState } from "./state";
import { devtoolsStyles } from "./styles";

const tag = "teleportal-devtools";

/** Hosts can render repeatedly into the same container. */
export function mountPanel(container: HTMLElement) {
  if (container.querySelector(`:scope > ${tag}`)) return;
  defineTeleportalDevtools();
  // Use the registered element's state even when the renderer is bundled separately.
  container.append(document.createElement(tag));
}

export interface TeleportalDevtoolsElement extends HTMLElement {
  state: DevtoolsState;
}

declare global {
  interface HTMLElementTagNameMap {
    "teleportal-devtools": TeleportalDevtoolsElement;
  }
}

/** Call once for declarative markup. Importing the module alone is SSR-safe. */
export function defineTeleportalDevtools() {
  if (customElements.get(tag)) return;

  class TeleportalDevtools extends HTMLElement implements TeleportalDevtoolsElement {
    #root = this.attachShadow({ mode: "open" });
    #state?: DevtoolsState;
    #detach?: () => void;

    constructor() {
      super();
      const style = document.createElement("style");
      style.textContent = devtoolsStyles;
      this.#root.append(style);
      // Upgrade a property assigned before the element was registered.
      if (Object.hasOwn(this, "state")) {
        this.#state = this.state;
        Reflect.deleteProperty(this, "state");
      }
    }

    get state() {
      return this.#state ?? getDevtoolsState();
    }

    set state(value: DevtoolsState) {
      if (value === this.#state) return;
      this.#state = value;
      this.#unmount();
      if (this.isConnected) this.#mount();
    }

    connectedCallback() {
      if (this.isConnected && !this.#detach) this.#mount();
    }

    disconnectedCallback() {
      // Reparenting a connected panel should preserve its selection and scroll.
      if (!this.isConnected) this.#unmount();
    }

    #unmount() {
      this.#detach?.();
      this.#detach = undefined;
    }

    #mount() {
      const { settingsManager, filterManager, eventManager } = this.state;
      const layout = new DevtoolsLayout(settingsManager, filterManager, eventManager);
      const element = layout.getElement();
      this.#root.append(element);
      const unsubscribe = subscribeToUpdates(this.state, layout);
      this.#detach = () => {
        unsubscribe();
        layout.destroy();
        element.remove();
      };
      layout.update();
    }
  }

  customElements.define(tag, TeleportalDevtools);
}

export function createTeleportalDevtools(state = getDevtoolsState()): TeleportalDevtoolsElement {
  defineTeleportalDevtools();
  const element = document.createElement(tag);
  element.state = state;
  return element;
}

// Capture is synchronous. Sample live traffic at most ten times per second;
// filters and settings bypass the sample interval, tabs render directly.
function subscribeToUpdates(
  { eventManager, filterManager, settingsManager }: DevtoolsState,
  layout: DevtoolsLayout,
) {
  let frame: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let nextPaint = 0;
  const cancel = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = timer = undefined;
  };
  const schedule = () => {
    if (document.hidden || frame !== undefined) return;
    clearTimeout(timer);
    timer = undefined;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (document.hidden) return;
      nextPaint = performance.now() + 100;
      layout.update();
    });
  };
  const unsubscribeEventManager = eventManager.subscribe(() => {
    if (document.hidden || timer !== undefined || frame !== undefined) return;
    const delay = nextPaint - performance.now();
    if (delay > 0) timer = setTimeout(schedule, delay);
    else schedule();
  });
  const visibility = () => (document.hidden ? cancel() : schedule());
  document.addEventListener("visibilitychange", visibility);
  const unsubscribeFilterManager = filterManager.subscribe(schedule);
  const unsubscribeSettingsManager = settingsManager.subscribe(schedule);
  return () => {
    cancel();
    document.removeEventListener("visibilitychange", visibility);
    unsubscribeEventManager();
    unsubscribeFilterManager();
    unsubscribeSettingsManager();
  };
}
