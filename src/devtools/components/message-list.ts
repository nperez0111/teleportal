import type { FileTransferProgress } from "teleportal/protocols/file";
import type { DevtoolsMessage } from "../types";
import { formatLogEntry, getMessageTypeLabel } from "../utils/message-utils";
import { activityLabel } from "../utils/activity";
import { button, copyAction } from "./ui";
import {
  buildRpcGroups,
  rpcGroupSignature,
  type RpcGroup,
  type RpcGroupIndex,
} from "../utils/rpc-tracker";
import { createMessageItem } from "./message-item";
import { createRpcGroupItem, groupBytes } from "./rpc-group-item";

export type MessageListSelection = { kind: "message"; id: string } | { kind: "group"; key: string };

export type RowModel =
  | { kind: "message"; key: string; msg: DevtoolsMessage }
  | { kind: "group"; key: string; group: RpcGroup }
  | { kind: "child"; key: string; msg: DevtoolsMessage };

/** Freeze only positions, not ACKs or call status. The previous rows also
 * keep evicted messages inspectable until the user catches up. */
export function displayRows(
  current: RowModel[],
  snapshot: RowModel[],
  expanded: ReadonlySet<string>,
  toggled?: string,
) {
  if (!snapshot.length && !expanded.size) return { rows: current, pending: 0, held: false };
  const previous = snapshot.filter((row) => row.kind !== "child");
  const holding = previous.length > 0;
  const known = new Set(snapshot.map((row) => row.key));
  const latest = new Map(current.map((row) => [row.key, row]));
  const ordered = holding ? previous.map((row) => latest.get(row.key) ?? row) : current;
  const reordered =
    holding &&
    (previous.length !== current.length || previous.some((r, i) => r.key !== current[i]?.key));
  let pending = holding ? current.filter((row) => !known.has(row.key)).length : 0;
  const rows: RowModel[] = [];
  for (const row of ordered) {
    rows.push(row);
    if (row.kind !== "group" || !expanded.has(row.group.key)) continue;
    for (const msg of row.group.members) {
      const key = `m:${msg.id}`;
      if (holding && toggled !== row.group.key && !known.has(key)) pending++;
      else rows.push({ kind: "child", key, msg });
    }
  }
  return { rows, pending, held: reordered || pending > 0 };
}

export class MessageList {
  readonly header = document.createElement("div");
  raw = false;
  private rpcOnly = false;
  private columns = document.createElement("div");
  private sortColumn = 0;
  private descending = true;
  private element: HTMLElement;
  private messages: DevtoolsMessage[] = [];
  private selection: MessageListSelection | null = null;
  private listContainer: HTMLElement;
  private titleElement: HTMLElement;
  private rowElements = new Map<string, HTMLElement>();
  private rowSignatures = new Map<string, unknown>();
  private renderedOrder: string[] = [];
  private visibleRows: RowModel[] = [];
  private mode: "live" | "held" | "paused" = "live";
  get paused() {
    return this.mode === "paused";
  }
  setPaused(value: boolean) {
    if (value) {
      this.mode = "paused";
      this.showPending(0);
    } else {
      this.mode = "live";
      this.follow();
    }
  }
  focusSelection() {
    const el = this.rowElements.get(this.selectionKey(this.selection) ?? "");
    (
      el?.querySelector<HTMLElement>(".tp-method") ??
      el ??
      this.columns.querySelector("button")
    )?.focus();
  }
  private query = "";
  readonly catchUp = button("", () => this.onCatchUp(), "devtools-button tp-catch-up");
  private expandedGroups = new Set<string>();
  private rpcIndex?: RpcGroupIndex;

  constructor(
    private onSelectMessage: (message: DevtoolsMessage) => void,
    private onSelectGroup: (group: RpcGroup) => void,
    private onCatchUp: () => void,
    onClearMessages?: () => void,
  ) {
    this.element = document.createElement("div");
    this.element.className = "devtools-flex devtools-flex-col devtools-h-full devtools-bg-white";

    // Header
    const header = this.header;
    header.className = "tp-controls";
    this.titleElement = document.createElement("h2");
    this.titleElement.className = "devtools-list-header-title";
    this.catchUp.title = "Show incoming rows and return to the top";
    this.catchUp.hidden = true;
    header.append(this.titleElement);
    this.columns.className = "tp-columns";
    for (const [index, text] of [
      "Time",
      "Event",
      "Direction",
      "Document",
      "Size",
      "ACK",
    ].entries()) {
      const cell = button(
        text,
        () => {
          this.descending =
            this.sortColumn === index ? !this.descending : index === 0 || index >= 4;
          this.sortColumn = index;
          this.updateColumns();
          this.follow();
          this.reconcile();
        },
        "tp-property",
      );
      this.columns.append(cell);
    }
    this.updateColumns();
    this.element.append(this.columns);

    const btnGroup = document.createElement("div");
    btnGroup.className = "tp-controls";

    const copyAllBtn = copyAction(
      "Copy log",
      () => {
        const visible = new Set(
          this.visibleRows.flatMap((row) => (row.kind === "group" ? row.group.members : [row.msg])),
        );
        return Array.from(visible)
          .sort((a, b) => a.timestamp - b.timestamp)
          .map((m) => formatLogEntry(m))
          .join("\n");
      },
      "devtools-button devtools-text-xs",
    );
    copyAllBtn.title = "Copy visible messages in capture order";
    btnGroup.append(copyAllBtn);
    if (onClearMessages) {
      const clear = button("Clear", onClearMessages);
      clear.title = "Clear captured messages across all documents";
      btnGroup.append(clear);
    }

    header.append(btnGroup);

    // List container
    this.listContainer = document.createElement("div");
    this.element.classList.add("tp-table");
    this.element.append(this.listContainer);

    this.updateTitle();
  }

  setMessages(
    messages: DevtoolsMessage[],
    transferProgress?: ReadonlyMap<string, FileTransferProgress>,
    rpcOnly = false,
    query = "",
  ) {
    if (query !== this.query || this.rpcOnly !== rpcOnly || !messages.length) {
      this.follow();
      this.query = query;
    }
    this.rpcOnly = rpcOnly;
    this.updateColumns();
    this.messages = messages;
    this.rpcIndex = this.raw && !rpcOnly ? undefined : buildRpcGroups(messages, transferProgress);
    this.reconcile();
  }

  private follow() {
    if (!this.paused) this.mode = "live";
    this.element.scrollTop = 0;
    this.visibleRows = [];
    this.showPending(0);
  }

  private showPending(count: number) {
    if (this.mode !== "held") {
      if (!this.catchUp.hidden) this.catchUp.hidden = true;
      return;
    }
    this.catchUp.hidden = false;
    const text = count ? `Show ${count} new` : "Refresh order";
    if (this.catchUp.textContent !== text) this.catchUp.textContent = text;
  }

  visibleMessage(id: string) {
    const row = this.visibleRows.find((row) => row.kind !== "group" && row.msg.id === id);
    return row && row.kind !== "group" ? row.msg : undefined;
  }

  getGroup(key: string): RpcGroup | undefined {
    const row = this.visibleRows.find((row) => row.kind === "group" && row.group.key === key);
    return row?.kind === "group" ? row.group : this.rpcIndex?.groups.get(key);
  }

  setSelection(selection: MessageListSelection | null) {
    const prevKey = this.selectionKey(this.selection);
    const nextKey = this.selectionKey(selection);
    this.selection = selection;

    if (prevKey === nextKey) return;

    if (prevKey) {
      const oldEl = this.rowElements.get(prevKey);
      if (oldEl) oldEl.classList.remove("devtools-bg-blue-50");
    }
    if (nextKey) {
      const newEl = this.rowElements.get(nextKey);
      if (newEl) newEl.classList.add("devtools-bg-blue-50");
    }
  }

  private selectionKey(selection: MessageListSelection | null): string | null {
    if (!selection) return null;
    return selection.kind === "group" ? `g:${selection.key}` : `m:${selection.id}`;
  }

  private isRowSelected(row: RowModel): boolean {
    if (!this.selection) return false;
    if (row.kind === "group") {
      return this.selection.kind === "group" && this.selection.key === row.group.key;
    }
    return this.selection.kind === "message" && this.selection.id === row.msg.id;
  }

  private updateTitle() {
    const count = this.visibleRows.reduce((n, row) => n + Number(row.kind !== "child"), 0);
    const text = `${count} ${this.rpcOnly ? "calls" : "events"}`;
    if (this.titleElement.textContent === text) return;
    this.titleElement.textContent = text;
    this.titleElement.title = "Rows shown, excluding expanded call details";
  }

  private updateColumns() {
    const labels = [
      "Time",
      this.rpcOnly ? "Method" : "Event",
      "Direction",
      "Document",
      "Size",
      this.rpcOnly ? "Status / time" : this.raw ? "ACK" : "ACK / Status",
    ];
    labels.forEach((label, i) => {
      const cell = this.columns.children[i] as HTMLElement;
      const active = this.sortColumn === i;
      const text = label + (active ? (this.descending ? " ↓" : " ↑") : "");
      if (cell.textContent !== text) cell.textContent = text;
      cell.title =
        i === 5
          ? this.rpcOnly
            ? "Sort by round-trip time or call duration"
            : "Sort by acknowledgment or call duration"
          : `Sort by ${label.toLowerCase()}`;
      cell.classList.toggle("tp-sorted", active);
    });
  }

  private sortValue(row: RowModel) {
    const group = row.kind === "group" ? row.group : undefined;
    const msg = row.kind === "group" ? this.messages[row.group.firstIndex] : row.msg;
    switch (this.sortColumn) {
      case 1:
        return group?.method ?? (this.raw ? getMessageTypeLabel(msg.message) : activityLabel(msg));
      case 2:
        return msg.direction;
      case 3:
        return msg.document ?? "";
      case 4:
        return group ? groupBytes(group) : msg.message.encoded.byteLength;
      case 5:
        return group
          ? (group.latencyMs ?? group.durationMs)
          : msg.ackedBy && msg.ackedBy.timestamp - msg.timestamp;
      default:
        return msg.timestamp;
    }
  }

  /**
   * Sort top-level rows (newest first by default). RPC messages collapse into one group
   * row anchored at the call's oldest visible message; expanding a group
   * inserts its members in capture order below.
   */
  private buildRows(): RowModel[] {
    const rows: RowModel[] = [];
    for (let i = this.messages.length - 1; i >= 0; i--) {
      const msg = this.messages[i];
      if (msg.message.type === "rpc" && this.rpcIndex) {
        const key = this.rpcIndex.groupKeyByMessageId.get(msg.id)!;
        const group = this.rpcIndex.groups.get(key)!;
        if (group.firstIndex !== i) continue;
        rows.push({ kind: "group", key: `g:${group.key}`, group });
      } else {
        rows.push({ kind: "message", key: `m:${msg.id}`, msg });
      }
    }
    if (this.sortColumn !== 0 || !this.descending) {
      const values = new Map(rows.map((row) => [row, this.sortValue(row)]));
      rows.sort((a, b) => {
        const x = values.get(a),
          y = values.get(b);
        if (x === undefined || y === undefined)
          return Number(x === undefined) - Number(y === undefined);
        return (this.descending ? -1 : 1) * (x < y ? -1 : x > y ? 1 : 0);
      });
    }
    return rows;
  }

  private renderRow(row: RowModel): HTMLElement {
    const selected = this.isRowSelected(row);
    switch (row.kind) {
      case "message":
        return createMessageItem(row.msg, selected, () => this.onSelectMessage(row.msg), {
          raw: this.raw,
        });
      case "child":
        return createMessageItem(row.msg, selected, () => this.onSelectMessage(row.msg), {
          child: true,
        });
      case "group":
        return createRpcGroupItem(
          row.group,
          selected,
          this.expandedGroups.has(row.group.key),
          () => this.onSelectGroup(row.group),
          () => {
            if (this.expandedGroups.has(row.group.key)) {
              this.expandedGroups.delete(row.group.key);
            } else {
              this.expandedGroups.add(row.group.key);
            }
            this.reconcile(row.group.key);
            this.rowElements.get(row.key)?.querySelector("button")?.focus({ preventScroll: true });
          },
        );
    }
  }

  private rowSignature(row: RowModel): unknown {
    if (row.kind === "group") {
      return `${rpcGroupSignature(row.group)}|${this.expandedGroups.has(row.group.key) ? 1 : 0}`;
    }
    // Message objects are replaced on change (e.g. ackedBy), so identity works.
    return this.raw ? `raw:${row.msg.id}:${row.msg.ackedBy?.timestamp}` : row.msg;
  }

  private reconcile(toggledGroup?: string) {
    const reading =
      this.element.scrollTop > 0 || this.selection || this.listContainer.matches(":hover");
    const hold = this.mode !== "live" || (reading && !toggledGroup);
    const { rows, pending, held } = displayRows(
      this.buildRows(),
      hold ? this.visibleRows : [],
      this.expandedGroups,
      toggledGroup,
    );
    if (!this.paused) {
      this.mode = held ? "held" : "live";
      this.showPending(pending);
    }
    if (this.rpcIndex)
      for (const key of this.expandedGroups)
        if (!this.rpcIndex.groups.has(key) && !rows.some((row) => row.key === `g:${key}`))
          this.expandedGroups.delete(key);
    this.visibleRows = rows;
    this.updateTitle();

    if (rows.length === 0) {
      if (
        this.renderedOrder.length > 0 ||
        !this.listContainer.firstChild ||
        this.listContainer.dataset.empty !== String(this.rpcOnly)
      ) {
        this.listContainer.dataset.empty = String(this.rpcOnly);
        this.listContainer.innerHTML = "";
        this.rowElements.clear();
        this.rowSignatures.clear();
        this.renderedOrder = [];
        const emptyState = document.createElement("div");
        emptyState.className =
          "devtools-p-4 devtools-text-center devtools-text-xs devtools-text-gray-500";
        emptyState.textContent = this.rpcOnly
          ? "No matching calls. Run an RPC or file transfer, or reset filters."
          : "No matching events. Edit a document or reset filters.";
        this.listContainer.append(emptyState);
      }
      return;
    }

    const newOrder = rows.map((r) => r.key);
    const newSet = new Set(newOrder);

    // Remove rows no longer present
    for (const key of this.renderedOrder) {
      if (!newSet.has(key)) {
        const el = this.rowElements.get(key);
        if (el) el.remove();
        this.rowElements.delete(key);
        this.rowSignatures.delete(key);
      }
    }

    // Remove empty state if it was showing
    if (this.renderedOrder.length === 0 && this.listContainer.firstChild) {
      this.listContainer.innerHTML = "";
    }

    // Build/reorder rows — walk the desired order and ensure DOM matches
    let refNode: ChildNode | null = null;
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];
      const key = row.key;
      const signature = this.rowSignature(row);
      let el = this.rowElements.get(key);

      if (!el) {
        el = this.renderRow(row);
        this.rowElements.set(key, el);
        this.rowSignatures.set(key, signature);
        this.listContainer.insertBefore(el, refNode);
      } else {
        if (this.rowSignatures.get(key) !== signature) {
          const newEl = this.renderRow(row);
          this.listContainer.replaceChild(newEl, el);
          this.rowElements.set(key, newEl);
          this.rowSignatures.set(key, signature);
          el = newEl;
        }

        // Ensure correct position
        if (el.nextSibling !== refNode) {
          this.listContainer.insertBefore(el, refNode);
        }
      }
      refNode = el;
    }

    this.renderedOrder = newOrder;
  }

  getElement(): HTMLElement {
    return this.element;
  }
}
