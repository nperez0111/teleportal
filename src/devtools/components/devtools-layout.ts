import { MessageList, type MessageListSelection } from "./message-list";
import { MessageInspector } from "./message-inspector";
import { FiltersPanel } from "./filters-panel";
import { TabBar } from "./tab-bar";
import { ConnectionStatus } from "./connection-status";
import { ConnectionPanel } from "./connection-panel";
import { DocumentsPanel } from "./documents-panel";
import { PresencePanel } from "./presence-panel";
import type { DevtoolsMessage, ConnectionStateInfo, FilterState } from "../types";
import type { FileTransferProgress } from "teleportal/protocols/file";
import type { EventManager } from "../event-manager";
import type { SettingsManager } from "../settings-manager";
import type { FilterManager } from "../filter-manager";
import { button, icon, node, split } from "./ui";
import { isBackground } from "../utils/activity";

type ActivityState = {
  filteredMessages: DevtoolsMessage[];
  filters: FilterState;
  transferProgress: ReadonlyMap<string, FileTransferProgress>;
};

export class DevtoolsLayout {
  private element = node("devtools-container");
  private page = node("tp-page");
  private tabs = new TabBar(
    (["Documents", "Activity", "Presence", "RPC", "Connection"] as const).map((id) => ({
      id,
      label: id,
      icon: id,
    })),
    () => this.showTab(),
  );
  private status: ConnectionStatus;
  private health = button(
    "",
    () => {
      this.tabs.setActive("Connection");
      this.showTab();
    },
    "tp-health",
  );
  private connection: ConnectionPanel;
  private documents: DocumentsPanel;
  private presence = new PresencePanel();
  private activity = node("tp-activity");
  private filters: FiltersPanel;
  private list: MessageList;
  private inspector = new MessageInspector(() => this.closeInspector());
  private selection: MessageListSelection | null = null;
  private selected?: DevtoolsMessage;
  private savedView?: { raw: boolean; quiet: boolean };
  private connectionState?: ConnectionStateInfo | null;
  private activityState?: ActivityState;
  private transferGeneration = -1;
  private timer: ReturnType<typeof setInterval>;
  private frozen?: ActivityState;
  private quiet = button("Hide noise", () => {
    this.quiet.setAttribute(
      "aria-pressed",
      String(this.quiet.getAttribute("aria-pressed") !== "true"),
    );
    this.renderActivity();
  });
  private pause = button("Pause updates", () => this.setPaused(!this.list.paused));
  private raw = button("Raw", () => {
    this.list.raw = !this.list.raw;
    this.raw.setAttribute("aria-pressed", String(this.list.raw));
    this.renderActivity();
  });
  private scope = button(
    "",
    () => {
      this.filters.cancelSearch();
      if (this.filterManager.scoped) this.resetFilters();
      else this.filterManager.updateFilters({ documentIds: [] });
    },
    "tp-scope",
  );
  private main: HTMLElement;

  constructor(
    settings: SettingsManager,
    private filterManager: FilterManager,
    private events: EventManager,
  ) {
    this.connection = new ConnectionPanel(events);
    this.status = new ConnectionStatus((name) => events.switchTransport(name));
    const header = node("devtools-header-bar");
    const sidebar = node("tp-sidebar");
    const toggle = button(
      "",
      () => {
        const compact = sidebar.clientWidth > 100;
        this.element.classList.toggle("tp-compact", compact);
        this.element.classList.toggle("tp-expanded", !compact);
      },
      "devtools-button tp-toggle",
    );
    toggle.append(icon("Sidebar"));
    toggle.title = "Toggle sidebar";
    toggle.setAttribute("aria-label", toggle.title);
    header.append(toggle, this.page, this.health, this.status.getElement());
    this.documents = new DocumentsPanel(
      (id, msg) => {
        this.savedView ??= {
          raw: this.list.raw,
          quiet: this.quiet.getAttribute("aria-pressed") === "true",
        };
        this.quiet.setAttribute("aria-pressed", "false");
        this.list.raw = msg?.message.type === "rpc";
        this.raw.setAttribute("aria-pressed", String(this.list.raw));
        this.filters.cancelSearch();
        this.filterManager.scopeDocument(id);
        this.tabs.setActive("Activity");
        this.setPaused(false, false);
        this.select(msg ? { kind: "message", id: msg.id } : null, msg);
        this.showTab();
      },
      () => {
        this.tabs.setActive("Documents");
        this.showTab();
      },
    );
    sidebar.append(node("tp-brand", "Teleportal"), this.tabs.getElement(), this.documents.list);
    this.filters = new FiltersPanel(
      settings,
      (updates) => this.filterManager.updateFilters(updates),
      () => this.resetFilters(),
      () => this.update(),
    );
    this.list = new MessageList(
      (m) => this.select({ kind: "message", id: m.id }, m),
      (g) => this.select({ kind: "group", key: g.key }),
      () => {
        this.select(null);
        this.setPaused(false);
      },
      () => {
        events.clearMessages();
        this.setPaused(false);
      },
    );
    const toolbar = this.filters.toolbar;
    this.pause.title = "Freeze visible updates while capture continues";
    this.quiet.classList.add("tp-secondary");
    this.raw.classList.add("tp-secondary");
    this.quiet.title =
      "Hide awareness requests, refreshes, repeated or stale clocks and presence heartbeats";
    this.raw.title = "Show wire labels and individual RPC messages";
    toolbar.append(
      this.scope,
      this.quiet,
      this.raw,
      this.pause,
      this.list.catchUp,
      this.list.header,
    );
    this.main = split(this.list.getElement(), this.inspector.getElement(), "63%");
    this.main.classList.add("tp-full");
    this.activity.onkeydown = (e) => {
      if (e.key === "Escape" && this.selection) {
        e.stopPropagation();
        this.closeInspector();
      }
    };
    this.activity.append(this.filters.element, this.main);
    const workspace = node("tp-workspace");
    workspace.append(
      header,
      this.documents.element,
      this.activity,
      this.presence.getElement(),
      this.connection.getElement(),
    );
    this.element.append(sidebar, workspace);
    this.showTab(false);
    this.timer = setInterval(() => {
      if (document.hidden || !this.element.isConnected) return;
      this.status.tick();
      this.updateHealth();
      if (this.tabs.getActive() === "Presence") this.presence.tick();
      if (this.tabs.getActive() === "Connection") this.connection.render();
    }, 1000);
  }

  private resetFilters() {
    if (this.savedView) {
      this.list.raw = this.savedView.raw;
      this.raw.setAttribute("aria-pressed", String(this.savedView.raw));
      this.quiet.setAttribute("aria-pressed", String(this.savedView.quiet));
      this.savedView = undefined;
    }
    this.filterManager.clearFilters();
  }

  private setPaused(value: boolean, refresh = true) {
    if (value && this.activityState) {
      const { filteredMessages, transferProgress, filters } = this.activityState;
      this.frozen = { filteredMessages, transferProgress: new Map(transferProgress), filters };
    } else this.frozen = undefined;
    this.list.setPaused(value);
    this.pause.textContent = value ? "Resume" : "Pause updates";
    this.pause.setAttribute("aria-pressed", String(value));
    this.filters.setPaused(value);
    this.raw.disabled = this.quiet.disabled = this.scope.disabled = value;
    if (!value && refresh) this.renderActivity();
  }

  private closeInspector() {
    this.main.classList.add("tp-full");
    this.list.focusSelection();
    this.select(null);
  }

  private select(selection: MessageListSelection | null, msg?: DevtoolsMessage) {
    this.selection = selection;
    this.selected = msg;
    this.list.setSelection(selection);
    if (selection?.kind === "group")
      this.inspector.setGroup(this.list.getGroup(selection.key) ?? null);
    else this.inspector.setMessage(msg ?? null);
    this.main.classList.toggle("tp-full", !selection);
  }

  private showTab(refresh = true) {
    const id = this.tabs.getActive();
    this.page.textContent = id;
    const log = id === "Activity" || id === "RPC";
    this.documents.element.style.display = id === "Documents" ? "" : "none";
    this.presence.getElement().style.display = id === "Presence" ? "" : "none";
    this.connection.getElement().style.display = id === "Connection" ? "" : "none";
    this.activity.style.display = log ? "" : "none";
    if (log) {
      this.raw.style.display = id === "RPC" ? "none" : "";
      this.quiet.style.display = this.raw.style.display;
    }
    if (refresh) this.update(true);
  }

  private lastRows?: DevtoolsMessage[];
  private renderActivity(force = true) {
    const state = this.frozen ?? {
      filters: this.filterManager.getFilters(),
      filteredMessages: this.filterManager.getFilteredMessages(
        this.events.getMessages(),
        this.events.getMessageGeneration(),
      ),
      transferProgress: this.events.getTransferProgress(),
    };
    const transfers = this.events.getTransferGeneration();
    const sameView =
      !force &&
      this.activityState?.filters === state.filters &&
      this.transferGeneration === transfers;
    if (sameView && this.activityState?.filteredMessages === state.filteredMessages) return;
    this.activityState = state;
    this.transferGeneration = transfers;
    const rpc = this.tabs.getActive() === "RPC";
    const rows = rpc
      ? state.filteredMessages.filter((m) => m.message.type === "rpc")
      : this.quiet.getAttribute("aria-pressed") === "true"
        ? state.filteredMessages.filter((m) => !isBackground(m))
        : state.filteredMessages;
    // RPC and noise suppression can discard the entire batch.
    const previous = this.lastRows;
    if (sameView && previous?.length === rows.length && rows.every((m, i) => m === previous[i]))
      return;
    this.lastRows = rows;
    this.list.setMessages(
      rows,
      state.transferProgress,
      rpc,
      JSON.stringify([state.filters, this.list.raw, this.quiet.getAttribute("aria-pressed")]),
    );
    const selection = this.selection;
    if (
      selection?.kind === "group" &&
      this.list.getGroup(selection.key) &&
      (!this.list.raw || rpc)
    ) {
      this.select(selection);
    } else if (selection?.kind === "message") {
      const current =
        this.list.visibleMessage(selection.id) ?? rows.find((m) => m.id === selection.id);
      if (!current) this.select(null);
      else if (this.selected !== current) this.select(selection, current);
    } else if (selection) this.select(null);
  }

  private updateHealth() {
    const docs = this.events.getDocuments();
    let count = 0,
      offline = 0;
    for (const doc of docs) {
      if (doc.syncPhase === "synced") count++;
      offline += doc.offlineChanges;
    }
    const conn = this.events.getConnection();
    const pending = conn?.inFlightMessageCount;
    const health = `${count}/${docs.length} synced${offline ? ` · ${offline} offline edit${offline === 1 ? "" : "s"}` : typeof pending === "number" ? ` · ${pending} in flight` : ""}`;
    if (this.health.textContent === health) return;
    this.health.textContent = health;
    this.health.title = "Document handshakes · transport diagnostics";
    this.health.classList.toggle("tp-warn", !!offline || count < docs.length);
  }

  update(force = false) {
    const connection = this.events.getConnectionState();
    if (this.connectionState !== connection) this.status.update(connection);
    this.connectionState = connection;
    this.updateHealth();
    const docs = this.events.getDocuments();
    this.tabs.setBadge("Documents", String(docs.length));
    this.tabs.setBadge("Presence", String(this.events.getPresenceCount()));
    this.documents.updateList(docs, this.tabs.getActive() === "Documents");
    const messages = this.events.getMessages();
    const generation = this.events.getMessageGeneration();
    switch (this.tabs.getActive()) {
      case "Documents":
        this.documents.update(docs, messages, generation);
        break;
      case "Presence":
        this.presence.update(this.events.getPresencePeers(), this.events.getPresenceFeed(), docs);
        break;
      case "Connection":
        this.connection.render();
        break;
      default: {
        const filters = this.filterManager.getFilters();
        this.filters.update(filters, messages.length, this.filterManager.scoped);
        if (this.filters.expanded)
          this.filters.updateOptions(
            this.filterManager.getAvailableDocuments(messages, generation),
            this.filterManager.getAvailableMessageTypes(messages, generation),
          );
        const scope = filters.documentIds.length ? `${filters.documentIds.join(", ")} ×` : "";
        if (this.scope.textContent !== scope) this.scope.textContent = scope;
        if (force || !this.list.paused) this.renderActivity(force);
      }
    }
  }

  getElement() {
    return this.element;
  }
  destroy() {
    clearInterval(this.timer);
    this.filters.cancelSearch();
  }
}
