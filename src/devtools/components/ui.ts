import { cloneSvg, ICON_CHECK, ICON_COPY } from "../utils/svg-cache";

export function activeElementWithin(element: HTMLElement) {
  const root = element.getRootNode();
  const focused = root instanceof ShadowRoot ? root.activeElement : document.activeElement;
  return focused instanceof HTMLElement && element.contains(focused) ? focused : null;
}

export function node(className: string, text?: string) {
  const el = document.createElement("div");
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

export function button(text: string, click: () => void, className = "devtools-button") {
  const el = document.createElement("button");
  el.type = "button";
  el.className = className;
  el.textContent = text;
  el.onclick = click;
  return el;
}

export function split(left: HTMLElement, right: HTMLElement, width: string) {
  const pane = node("tp-split");
  const handle = node("tp-handle");
  handle.title = "Drag or use arrow keys to resize";
  handle.tabIndex = 0;
  handle.setAttribute("role", "separator");
  handle.setAttribute("aria-label", "Activity and inspector width");
  handle.setAttribute("aria-orientation", "vertical");
  const resize = (percent: number) => {
    const value = Math.max(0, Math.min(100, Math.round(percent)));
    pane.style.setProperty("--split", `${value}%`);
    handle.setAttribute("aria-valuenow", String(value));
  };
  handle.onkeydown = (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    resize((100 * left.offsetWidth) / pane.clientWidth + (e.key === "ArrowRight" ? 5 : -5));
  };
  handle.onpointerdown = (e) => handle.setPointerCapture(e.pointerId);
  handle.onpointermove = (e) => {
    if (!handle.hasPointerCapture(e.pointerId)) return;
    const rect = pane.getBoundingClientRect();
    resize((100 * (e.clientX - rect.left)) / rect.width);
  };
  resize(parseFloat(width));
  pane.append(left, handle, right);
  return pane;
}
const paths = {
  Documents: "M5 3h9l5 5v13H5z M14 3v6h5 M9 13h6 M9 17h4",
  Activity: "M2 12h5l3-9 4 18 3-9h5",
  Presence:
    "M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1 M17 5a4 4 0 0 1 0 7 M19 15q3 1 3 5",
  RPC: "m7 6-5 6 5 6m10-12 5 6-5 6M14 4l-4 16",
  Connection: "M3 9a14 14 0 0 1 18 0M6 13a9 9 0 0 1 12 0M9 17a5 5 0 0 1 6 0M12 20h.01",
  Sidebar: "M3 4h18v16H3z M9 4v16",
  Search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6",
};

export function icon(name: keyof typeof paths) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("tp-icon");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  return svg;
}

export function copyAction(
  label: string,
  value: () => string,
  className = "tp-copy",
  iconOnly = false,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const action = button(
    "",
    async () => {
      try {
        await navigator.clipboard.writeText(value());
        show("Copied");
      } catch {
        show("Copy failed");
      }
      clearTimeout(timer);
      timer = setTimeout(() => show(label), 1500);
    },
    className,
  );
  function show(text: string) {
    action.title = text;
    action.setAttribute("aria-label", text);
    if (iconOnly)
      action.replaceChildren(
        text === "Copy failed" ? "!" : cloneSvg(text === "Copied" ? ICON_CHECK : ICON_COPY),
      );
    else action.textContent = text;
  }
  show(label);
  return action;
}

/** Returns the first-page loader so collapsed branches can remain lazy. */
export function pages<T>(
  parent: HTMLElement,
  items: readonly T[],
  render: (item: T) => HTMLElement,
) {
  let index = 0;
  const more = button("Show more", page);
  function page() {
    more.remove();
    for (const item of items.slice(index, index + 50)) {
      parent.append(render(item));
      index++;
    }
    if (index < items.length) parent.append(more);
  }
  return page;
}
