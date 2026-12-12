const toggle = document.querySelector<HTMLButtonElement>("#live-cursors")!;
const article = document.querySelector("main")!;
const preference = "teleportal:live-cursors";
const colors = ["#9a77ed", "#f38c54", "#389ac7", "#28ad8d", "#e36a9c"];
const peers = new Map<number, { node: HTMLElement; timeout: number }>();
let port: MessagePort | undefined;
let frame: HTMLIFrameElement | undefined;
let idle: number;
let lastSent = 0;
let enabled = localStorage.getItem(preference) !== "off";

function remove(id: number) {
  const peer = peers.get(id);
  if (!peer) return;
  clearTimeout(peer.timeout);
  peer.node.remove();
  peers.delete(id);
}

function fade(id: number) {
  const peer = peers.get(id);
  if (!peer) return;
  peer.node.classList.remove("active");
  clearTimeout(peer.timeout);
  peer.timeout = window.setTimeout(() => remove(id), 260);
}

// A child-index path identifies even nested links and syntax-highlighted tokens
// without sending selectors, text, or generated IDs across the wire.
function locate(path: unknown) {
  if (!Array.isArray(path) || path.length > 64) return;
  let element: Element = article;
  for (const index of path) {
    if (!Number.isInteger(index) || !element.children[index]) return;
    element = element.children[index];
  }
  return element;
}

function characterRect(element: Element, child: number, offset: number) {
  if (!Number.isInteger(child) || !Number.isInteger(offset)) return;
  const text = element.childNodes[child];
  if (!(text instanceof Text) || offset < 0 || offset >= text.length) return;
  const range = document.createRange();
  range.setStart(text, offset);
  range.setEnd(text, offset + 1);
  return range.getBoundingClientRect();
}

function positionAt(element: Element, x: number, y: number) {
  const path: number[] = [];
  for (let node = element; node !== article; node = node.parentElement!) {
    if (!node.parentElement || path.length >= 64) return;
    path.unshift(Array.prototype.indexOf.call(node.parentElement.children, node));
  }
  const rect = element.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const position = { path, x: (x - rect.left) / rect.width, y: (y - rect.top) / rect.height };
  const caret = document.caretPositionFromPoint?.(x, y);
  if (caret?.offsetNode.parentElement === element) {
    const child = Array.prototype.indexOf.call(element.childNodes, caret.offsetNode);
    // The nearest caret can be on either side of the character.
    for (const offset of [caret.offset, caret.offset - 1]) {
      const box = characterRect(element, child, offset);
      if (
        box?.width &&
        box.height &&
        x >= box.left &&
        x <= box.right &&
        y >= box.top &&
        y <= box.bottom
      ) {
        return {
          ...position,
          child,
          offset,
          dx: (x - box.left) / box.width,
          dy: (y - box.top) / box.height,
        };
      }
    }
  }
  return position;
}

function fraction(value: number) {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

function receive({ data: { id, cursor } }: MessageEvent) {
  const anchor = locate(cursor?.path);
  if (!anchor || !fraction(cursor.x) || !fraction(cursor.y)) {
    fade(id);
    return;
  }
  const { child, offset, dx, dy } = cursor;
  const char = characterRect(anchor, child, offset);
  const useChar = char?.width && char.height && fraction(dx) && fraction(dy);
  const rect = useChar ? char : anchor.getBoundingClientRect();
  if (!rect.width || !rect.height) return fade(id);
  const x = useChar ? dx : cursor.x;
  const y = useChar ? dy : cursor.y;
  let peer = peers.get(id);
  if (!peer) {
    if (peers.size >= 5) return;
    const node = document.createElement("div");
    node.className = "reader-cursor";
    node.setAttribute("aria-hidden", "true");
    node.style.color = colors[id % colors.length];
    document.body.append(node);
    peer = { node, timeout: 0 };
    peers.set(id, peer);
  }
  const left = Math.min(rect.left + x * rect.width, document.documentElement.clientWidth - 16);
  peer.node.style.transform = `translate(${left + scrollX}px,${rect.top + scrollY + y * rect.height}px)`;
  peer.node.classList.add("active");
  clearTimeout(peer.timeout);
  peer.timeout = window.setTimeout(() => fade(id), 2800);
}

function clearCursor() {
  clearTimeout(idle);
  port?.postMessage(null);
}

function move(event: PointerEvent) {
  if (!port || event.pointerType === "touch" || performance.now() - lastSent < 60) return;
  if (!(event.target instanceof Element)) return;
  const cursor = positionAt(event.target, event.clientX, event.clientY);
  if (!cursor) return;
  lastSent = performance.now();
  port.postMessage(cursor);
  clearTimeout(idle);
  idle = window.setTimeout(clearCursor, 2500);
}

function stop() {
  clearCursor();
  port?.close();
  port = undefined;
  frame?.remove();
  frame = undefined;
  peers.forEach((_, id) => remove(id));
}

function update() {
  toggle.setAttribute("aria-pressed", String(enabled));
  toggle.title = enabled ? "Stop sharing and seeing live cursors" : "Share and see live cursors";
  if (!enabled || document.hidden) return stop();
  if (frame) return;
  const url = new URL("/docs-cursors", toggle.dataset.origin);
  url.searchParams.set("page", "/home");
  const embed = document.createElement("iframe");
  frame = embed;
  embed.hidden = true;
  embed.referrerPolicy = "no-referrer";
  embed.onload = () => {
    if (frame !== embed) return;
    const channel = new MessageChannel();
    port = channel.port1;
    port.onmessage = receive;
    embed.contentWindow?.postMessage("docs-cursors", url.origin, [channel.port2]);
  };
  embed.src = url.href;
  document.body.append(embed);
}

if (article && toggle) {
  toggle.onclick = () => {
    enabled = !enabled;
    localStorage.setItem(preference, enabled ? "on" : "off");
    update();
  };
  window.addEventListener("storage", (event) => {
    if (event.key !== preference) return;
    enabled = event.newValue !== "off";
    update();
  });
  article.addEventListener("pointermove", move);
  article.addEventListener("pointerleave", clearCursor);
  document.addEventListener("visibilitychange", update);
  window.addEventListener("pagehide", stop);
  window.addEventListener("pageshow", update);
  update();
}
