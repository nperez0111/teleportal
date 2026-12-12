import type { DocumentState, DevtoolsMessage } from "../types";
import { formatBytes, formatDuration, formatTimestamp } from "../utils/message-utils";
import { activityLabel } from "../utils/activity";
import { button, icon, node } from "./ui";
import { TabBar } from "./tab-bar";
import { createAckBadge, directionCell } from "./message-item";
import { XmlFragment, XmlText } from "yjs";
import { XmlTree } from "./xml-tree";
import { payloadValue } from "./payload-tree";
import { documentFields } from "../utils/document-tracker";

function phase(doc: DocumentState) {
  if (doc.offlineChanges) return `${doc.offlineChanges} offline`;
  if (doc.syncPhase === "synced") return "Synced";
  return doc.syncPhase === "idle" ? "Idle" : "Syncing";
}

function metric(label: string) {
  const box = node("tp-metric");
  box.append(node("tp-label", label), node("tp-value"));
  return box;
}

function columns(...labels: string[]) {
  const row = node("tp-line tp-label");
  row.append(...labels.map((label) => node("", label)));
  return row;
}

export class DocumentsPanel {
  readonly list = node("tp-doc-list");
  private body = node("tp-body");
  private heading = node("tp-title");
  private tabs = new TabBar(
    ["Overview", "Data", "History"].map((id) => ({ id, label: id })),
    () => {
      this.body.scrollTop = 0;
      this.renderBody();
    },
  );
  readonly element = node("tp-detail");
  private selected?: DocumentState;
  private messages: DevtoolsMessage[] = [];
  private generation = -1;
  private recentGeneration = -1;
  private recentDocument?: DocumentState;
  private recent: DevtoolsMessage[] = [];
  private status = node("tp-sync");
  private summary = node("tp-summary");
  private metrics = ["Total messages", "Sent", "Received", "Last ACK", "Encryption"].map(metric);
  private rows = node("tp-recent");
  private rendered = new Map<object, HTMLElement>();
  private rootState = new WeakMap<object, boolean>();
  private xml = new XmlTree();
  private fields: ReturnType<typeof documentFields> = [];
  private lastChange?: DocumentState["changes"][number];

  constructor(
    private inspect: (id: string, message?: DevtoolsMessage) => void,
    private open: () => void,
  ) {
    this.summary.append(...this.metrics);
    const bar = node("tp-bar");
    const picker = document.createElement("select");
    picker.className = "tp-picker";
    picker.setAttribute("aria-label", "Switch document");
    picker.onchange = () => this.choose(picker.value);
    this.picker = picker;
    bar.append(
      icon("Documents"),
      this.heading,
      picker,
      this.tabs.getElement(),
      button("View activity →", () => {
        if (this.selected) this.inspect(this.selected.id);
      }),
    );
    this.element.append(bar, this.body);
  }

  private picker: HTMLSelectElement;
  private selectedId?: string;
  private listKey = "";

  private choose(id: string) {
    this.selectedId = id;
    this.body.scrollTop = 0;
    this.open();
  }

  updateList(docs: DocumentState[], active: boolean) {
    if (!docs.some((d) => d.id === this.selectedId)) this.selectedId = docs[0]?.id;
    const key = JSON.stringify([
      active,
      this.selectedId,
      docs.map((d) => [d.id, d.name, d.parentId, phase(d)]),
    ]);
    if (key === this.listKey) return;
    this.listKey = key;
    this.list.replaceChildren(node("tp-label", "Open documents"));
    this.picker.replaceChildren();
    this.picker.hidden = docs.length < 2;
    for (const doc of docs) {
      this.picker.append(new Option(doc.name, doc.id, false, doc.id === this.selectedId));
      const item = button(
        "",
        () => this.choose(doc.id),
        `tp-doc ${active && doc.id === this.selectedId ? "tp-current" : ""}`,
      );
      item.title = `${doc.id} · ${phase(doc)}`;
      const name = node("tp-name", `${doc.parentId ? "↳ " : ""}${doc.name}`);
      const status = node(phase(doc) === "Synced" ? "tp-ok" : "tp-warn", "●");
      status.setAttribute("aria-label", phase(doc));
      item.append(icon("Documents"), name, status);
      this.list.append(item);
    }
  }

  update(docs: DocumentState[], messages: DevtoolsMessage[], generation: number) {
    const prev = this.selected;
    const doc = (this.selected = docs.find((d) => d.id === this.selectedId));
    const title = doc?.name ?? "No documents";
    if (this.heading.textContent !== title) this.heading.textContent = title;
    if (this.heading.title !== (doc?.id ?? "")) this.heading.title = doc?.id ?? "";
    this.messages = messages;
    this.generation = generation;
    const unchanged = prev === doc && !!doc && this.lastChange === doc.changes[0];
    if (unchanged && this.tabs.getActive() === "History") return;
    this.renderBody(unchanged);
  }

  // Remove stale nodes first so prepends never move surviving rows.
  private reconcile<T extends object>(items: T[], render: (item: T) => HTMLElement, empty: string) {
    const next = new Map<object, HTMLElement>();
    for (const item of items) next.set(item, this.rendered.get(item) ?? render(item));
    for (const [item, row] of this.rendered) if (!next.has(item)) row.remove();
    if (!next.size) {
      if (!this.rows.firstChild) this.rows.append(node("tp-empty", empty));
    } else {
      if (!this.rendered.size) this.rows.replaceChildren();
      let ref = this.rows.firstChild;
      for (const row of next.values()) {
        if (row !== ref) this.rows.insertBefore(row, ref);
        else ref = row.nextSibling;
      }
    }
    this.rendered = next;
  }

  private renderedTab?: string;
  private renderBody(unchanged = false) {
    const doc = this.selected;
    const tab = this.tabs.getActive();
    const fields = doc && tab === "Data" ? documentFields(doc) : undefined;
    // Providers and placeholders can change without a Y.Doc transaction.
    if (
      unchanged &&
      fields &&
      fields.length === this.fields.length &&
      fields.every(([, type], i) => type === this.fields[i][1])
    )
      return;
    this.fields = fields ?? [];
    const reuse = doc && this.renderedTab === tab && !fields;
    if (!reuse) {
      this.body.replaceChildren();
      this.rows.replaceChildren();
      this.rendered.clear();
      this.recentDocument = undefined;
      this.recent = [];
    }
    this.renderedTab = doc ? tab : undefined;
    if (!doc) {
      this.body.append(
        node(
          "tp-empty",
          "Waiting for a provider. Open a shared document to inspect its state and traffic.",
        ),
      );
      return;
    }
    this.lastChange = doc.changes[0];
    if (fields) {
      this.renderData(doc);
      return;
    }
    if (tab === "History") {
      if (!reuse)
        this.body.append(columns("Time ↓", "Changed fields", "Origin", "Size (V2)"), this.rows);
      this.reconcile(
        doc.changes,
        (change) => {
          const row = node("tp-line");
          row.append(
            node("tp-time", formatTimestamp(change.timestamp)),
            node("tp-name", change.roots.join(", ") || "Document update"),
            node(change.local ? "tp-blue" : "tp-ok", change.local ? "Local" : "Remote"),
            node("tp-time", formatBytes(change.bytes)),
          );
          return row;
        },
        "Edit this document to see which shared fields changed, even while offline.",
      );
      return;
    }
    if (!reuse)
      this.body.append(
        this.status,
        this.summary,
        columns("Time ↓", "Recent activity", "Direction", "Size", "ACK"),
        this.rows,
      );
    const synced = phase(doc) === "Synced";
    const detail = doc.offlineChanges
      ? `Local edits observed while disconnected · waiting for sync`
      : synced
        ? `Handshake completed at ${formatTimestamp(doc.lastSynced!)}${doc.handshakeMs !== undefined ? ` in ${formatDuration(doc.handshakeMs)}` : ""}`
        : doc.syncPhase === "idle"
          ? "Waiting for a sync handshake"
          : `Last observed: ${doc.syncPhase}`;
    const label = `●  ${phase(doc)}`;
    if (this.status.textContent !== label + detail)
      this.status.replaceChildren(
        node(synced ? "tp-ok tp-tag" : "tp-warn tp-tag", label),
        node("tp-sub", detail),
      );
    const changed = this.recentDocument !== doc || this.recentGeneration !== this.generation;
    if (changed) {
      this.recentDocument = doc;
      this.recentGeneration = this.generation;
      this.recent = this.messages.filter((m) => m.document === doc.id).reverse();
    }
    const last = this.recent.find((m) => m.direction === "sent" && m.ackedBy);
    [
      String(doc.messageCount),
      formatBytes(doc.bytesSent),
      formatBytes(doc.bytesReceived),
      last ? formatDuration(last.ackedBy!.timestamp - last.timestamp) : "—",
      doc.encrypted || doc.provider?.encryptionKey ? "Enabled" : "Not observed",
    ].forEach((value, i) => {
      const box = this.metrics[i];
      if (box.title !== value) box.lastChild!.textContent = box.title = value;
    });
    if (!changed) return;
    this.reconcile(
      this.recent,
      (m) => {
        const row = button("", () => this.inspect(doc.id, m), "tp-line");
        row.append(
          node("tp-time", formatTimestamp(m.timestamp)),
          node("tp-name", activityLabel(m)),
          directionCell(m.direction),
          node("tp-time", formatBytes(m.message.encoded.byteLength)),
          createAckBadge(m) ?? node("tp-sub", "—"),
        );
        return row;
      },
      "No messages in the current capture.",
    );
  }

  private renderData(doc: DocumentState) {
    if (!this.fields.length) {
      this.body.append(node("tp-empty", "No shared types available on this client."));
      return;
    }
    this.body.append(node("tp-label", `Live shared types · client ${doc.provider.doc.clientID}`));
    for (const [key, type] of this.fields) {
      const entry = document.createElement("details");
      const header = document.createElement("summary");
      const xml = type instanceof XmlFragment || type instanceof XmlText;
      header.textContent = `${key}   ·   ${type.constructor.name}`;
      if (type instanceof XmlFragment)
        header.append(`   ·   ${type.length} child${type.length === 1 ? "" : "ren"}`);
      if (doc.changes[0]?.roots.includes(key)) header.className = "tp-blue";
      const content = node(xml ? "tp-xml" : "tp-payload");
      entry.append(header, content);
      entry.open = this.rootState.get(type) ?? this.fields.length === 1;
      const show = () => {
        if (content.hasChildNodes()) return;
        try {
          if (xml) {
            content.append(this.xml.render(type));
            return;
          }
          const value = type.toJSON();
          if (typeof value === "string") {
            const pre = document.createElement("pre");
            pre.textContent = value;
            content.append(pre);
          } else
            content.append(
              value === undefined
                ? node("tp-code", "Type not initialized on this client")
                : payloadValue(value),
            );
        } catch {
          content.textContent = "Unable to inspect this shared type.";
        }
      };
      if (entry.open) show();
      entry.ontoggle = () => {
        if (!entry.isConnected) return;
        this.rootState.set(type, entry.open);
        if (entry.open) show();
      };
      this.body.append(entry);
    }
  }
}
