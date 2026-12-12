import type { PresenceFeedEntry, PresencePeer } from "../utils/presence-tracker";
import { formatRelativeTime } from "../utils/message-utils";
import { button, node } from "./ui";

/** Stable, readable color per user for the roster dot. */
function peerColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  }
  const h = Math.abs(hash) % 360;
  const s = 0.65;
  const l = 0.45;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * c)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/**
 * Presence tab: live peer roster (from presence-join/leave/heartbeat) with
 * expandable per-peer data, plus a recent join/leave feed.
 */
export class PresencePanel {
  private element: HTMLElement;
  private listContainer: HTMLElement;
  private peers: PresencePeer[] = [];
  private feed: PresenceFeedEntry[] = [];
  private expandedPeers = new Set<string>();
  private lastFeed?: PresenceFeedEntry;
  private clocks = new Map<HTMLElement, number>();
  private expandedData = new Map<PresencePeer, HTMLElement>();
  private clock(at: number) {
    const el = node("tp-time", formatRelativeTime(at));
    this.clocks.set(el, at);
    return el;
  }
  tick() {
    for (const [el, at] of this.clocks) {
      const text = formatRelativeTime(at);
      if (el.textContent !== text) el.textContent = text;
    }
    for (const [peer, el] of this.expandedData) {
      const text = JSON.stringify(
        {
          clientId: peer.clientId,
          presence: peer.data,
          awareness: this.session(peer)?.getStates().get(peer.awarenessId),
        },
        null,
        2,
      );
      if (el.textContent !== text) el.textContent = text;
    }
  }
  private session(peer: PresencePeer) {
    return this.documents.find((d) => d.id === peer.document && d.provider?.document === d.id)
      ?.provider.awareness;
  }

  constructor() {
    this.element = document.createElement("div");
    this.element.className = "tp-presence devtools-flex devtools-flex-col devtools-bg-white";

    this.listContainer = document.createElement("div");
    this.listContainer.className = "devtools-flex-1 devtools-overflow-y-auto";
    this.element.append(this.listContainer);

    this.render();
  }

  private documents: import("../types").DocumentState[] = [];
  update(
    peers: PresencePeer[],
    feed: PresenceFeedEntry[],
    documents: import("../types").DocumentState[],
  ) {
    this.documents = documents;
    if (
      this.lastFeed === feed.at(-1) &&
      peers.length === this.peers.length &&
      peers.every((p, i) => p === this.peers[i])
    )
      return;
    this.lastFeed = feed.at(-1);
    this.peers = peers;
    this.feed = feed;
    this.render();
  }

  private render() {
    this.clocks.clear();
    this.expandedData.clear();
    this.listContainer.replaceChildren();

    if (this.peers.length === 0 && this.feed.length === 0) {
      const empty = document.createElement("div");
      empty.className = "devtools-p-4 devtools-text-center devtools-text-xs devtools-text-gray-500";
      empty.textContent = "No peers yet — presence-join messages will appear here";
      this.listContainer.append(empty);
      return;
    }

    const columns = node("tp-peer tp-label");
    columns.append(
      ...["Person", "Document", "Client ID", "Last seen", "Joined"].map((s) => node("", s)),
    );
    this.listContainer.append(columns);
    for (const peer of this.peers) {
      this.listContainer.append(this.renderPeer(peer));
    }

    if (this.feed.length > 0) {
      const divider = document.createElement("div");
      divider.className = "devtools-presence-divider";
      divider.textContent = "recent";
      this.listContainer.append(divider);

      for (let i = this.feed.length - 1; i >= 0; i--) {
        this.listContainer.append(this.renderFeedEntry(this.feed[i]));
      }
    }
  }

  private renderPeer(peer: PresencePeer): HTMLElement {
    const item = document.createElement("div");
    item.className =
      "devtools-px-2 devtools-py-1.5 devtools-border-b devtools-border-gray-200 devtools-cursor-pointer devtools-hover:bg-gray-50 devtools-transition-colors devtools-text-xs";
    const dataBox = document.createElement("pre");
    dataBox.className = "devtools-presence-data";
    const row = button(
      "",
      () => {
        if (this.expandedPeers.has(peer.clientId)) this.expandedPeers.delete(peer.clientId);
        else this.expandedPeers.add(peer.clientId);
        toggle();
      },
      "tp-peer",
    );
    const toggle = () => {
      const expanded = this.expandedPeers.has(peer.clientId);
      row.setAttribute("aria-expanded", String(expanded));
      if (expanded) {
        item.append(dataBox);
        this.expandedData.set(peer, dataBox);
        this.tick();
      } else {
        dataBox.remove();
        this.expandedData.delete(peer);
      }
    };

    const dot = document.createElement("span");
    dot.className = "devtools-presence-dot";
    dot.style.background = peerColor(peer.userId);
    const person = node("tp-event-title");
    person.append(dot);
    row.append(person);

    const user = document.createElement("span");
    user.className = "devtools-presence-user";
    const session = this.session(peer);
    user.textContent = peer.userId + (session?.clientID === peer.awarenessId ? " · You" : "");
    person.append(user);

    row.title = `Session: ${peer.clientId}`;

    const awareness = document.createElement("span");
    awareness.className = "devtools-doc-meta";
    awareness.textContent = String(peer.awarenessId);
    awareness.title = "Y.js awareness clientID (equals the peer's Y.Doc clientID)";

    if (peer.document) {
      const docEl = document.createElement("span");
      docEl.className = "devtools-message-doc";
      docEl.textContent = peer.document;
      row.append(docEl);
    } else {
      const spacer = document.createElement("span");
      spacer.className = "devtools-flex-1";
      row.append(spacer);
    }

    row.append(awareness, this.clock(peer.lastSeen), this.clock(peer.joinedAt));

    item.append(row);

    toggle();
    return item;
  }

  private renderFeedEntry(entry: PresenceFeedEntry): HTMLElement {
    const row = document.createElement("div");
    row.className = "devtools-presence-feed-row";

    const arrow = document.createElement("span");
    arrow.className = `devtools-presence-feed-arrow ${
      entry.kind === "join" ? "devtools-text-green-600" : "devtools-text-red-600"
    }`;
    arrow.textContent = entry.kind === "join" ? "→" : "←";
    row.append(arrow);

    const text = document.createElement("span");
    text.className = "devtools-presence-feed-text";
    text.textContent = `${entry.userId} ${entry.kind === "join" ? "joined" : "left"}`;
    row.append(text);

    row.title = entry.clientId;

    row.append(this.clock(entry.timestamp));

    return row;
  }

  getElement(): HTMLElement {
    return this.element;
  }
}
