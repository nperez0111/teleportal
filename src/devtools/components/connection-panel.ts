import { node } from "./ui";
import type { ConnectionTimelineEntry } from "../types";
import type { EventManager } from "../event-manager";
import { formatDuration } from "../utils/message-utils";

type Stat = [label: string, value: string, tooltip?: string];

const TIMELINE_DOT_COLOR: Record<ConnectionTimelineEntry["kind"], string> = {
  connected: "devtools-bg-green-500",
  connecting: "devtools-bg-yellow-500",
  disconnected: "devtools-bg-gray-400",
  errored: "devtools-bg-red-500",
  info: "devtools-bg-blue-500",
  warn: "devtools-bg-yellow-600",
};

function formatClock(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/**
 * Panel with connection internals: live stats (in-flight, buffering,
 * AIMD batch window, reconnects), SharedWorker pooling details, and the
 * connection timeline (state transitions, token refreshes, probes).
 */
export class ConnectionPanel {
  private element = node("tp-connection");
  private connectionGrid = node("devtools-connection-panel-grid");
  private workerGrid = node("devtools-connection-panel-grid");
  private list = node("devtools-connection-panel-timeline");
  private lastEvent?: ConnectionTimelineEntry;
  constructor(private source: EventManager) {
    for (const [title, content] of [
      ["Connection", this.connectionGrid],
      ["SharedWorker", this.workerGrid],
      ["Timeline", this.list],
    ] as const) {
      const section = node("devtools-connection-panel-section");
      section.append(node("devtools-connection-panel-section-title", title), content);
      this.element.append(section);
    }
  }
  render() {
    const state = this.source.getConnectionState();
    const connection = this.source.getConnection();
    const statistics = this.source.getStatistics();
    const diagnostics = connection?.diagnostics;

    const timeline = this.source.getConnectionTimeline();
    const latest = timeline.at(-1);
    const worker = diagnostics?.worker;
    const grid: Stat[] = [];
    const workerGrid: Stat[] = [];
    const stateText = state ? state.type : "disconnected";
    grid.push(["State", `${stateText}${state?.transport ? ` (${state.transport})` : ""}`]);

    if (state?.hosting) {
      grid.push(["Hosting", state.hosting === "worker" ? "SharedWorker" : "main thread"]);
    }
    if (state?.availableTransports?.length) {
      grid.push(["Transports", state.availableTransports.join(", ")]);
    }

    const lastConnectedAt = this.source.getLastConnectedAt();
    if (state?.type === "connected" && lastConnectedAt) {
      grid.push(["Uptime", formatDuration(Date.now() - lastConnectedAt)]);
    }

    grid.push(["Captured", `${statistics.sentCount} sent · ${statistics.receivedCount} received`]);

    if (typeof connection?.inFlightMessageCount === "number") {
      grid.push(["In flight", String(connection.inFlightMessageCount)]);
    }

    if (diagnostics) {
      grid.push(["Buffered", String(diagnostics.bufferedMessageCount)]);
      grid.push([
        "Batch window",
        `${diagnostics.batchIntervalMs}ms (max ${formatDuration(diagnostics.maxBatchIntervalMs)})`,
        "AIMD update batching: shrinks on ACKs, doubles on in-flight timeouts",
      ]);
      grid.push([
        "Reconnects",
        `${diagnostics.reconnectAttempt}/${diagnostics.maxReconnectAttempts}`,
      ]);
      grid.push(["Browser online", diagnostics.online ? "yes" : "no"]);
    }

    this.updateStats(this.connectionGrid, grid);

    // --- SharedWorker section ---
    if (worker) {
      workerGrid.push([
        "Tabs",
        `${worker.tabIds.length} sharing this connection`,
        worker.tabIds.join("\n"),
      ]);
      workerGrid.push([
        "Pooling key",
        worker.connectionKey,
        "Tabs whose options produce the same key share one transport",
      ]);
      workerGrid.push([
        "Grace period",
        formatDuration(worker.gracePeriodMs),
        "How long the worker keeps the connection alive after the last tab leaves",
      ]);
      if (typeof connection?.missedHeartbeats === "number") {
        workerGrid.push([
          "Heartbeat",
          connection.missedHeartbeats === 0
            ? "ok"
            : `${connection.missedHeartbeats} missed (worker considered dead after 2)`,
        ]);
      }
    }
    this.workerGrid.parentElement!.hidden = !worker;
    this.updateStats(this.workerGrid, workerGrid);
    const list = this.list;
    if (this.lastEvent === latest && list.childElementCount) return;
    this.lastEvent = latest;
    list.replaceChildren();
    let nextState: ConnectionTimelineEntry | undefined;
    if (timeline.length === 0) {
      const empty = document.createElement("div");
      empty.className = "devtools-connection-panel-empty";
      empty.textContent = "No connection events yet";
      list.append(empty);
    }

    for (let i = timeline.length - 1; i >= 0; i--) {
      const entry = timeline[i];
      const row = document.createElement("div");
      row.className = "devtools-connection-panel-timeline-row";
      if (entry.detail) row.title = entry.detail;

      const time = document.createElement("span");
      time.className = "devtools-connection-panel-timeline-time";
      time.textContent = formatClock(entry.timestamp);
      row.append(time);

      const dot = document.createElement("span");
      dot.className = `devtools-connection-panel-timeline-dot ${TIMELINE_DOT_COLOR[entry.kind]}`;
      row.append(dot);

      const label = document.createElement("span");
      label.className = "devtools-connection-panel-timeline-label";
      label.textContent = entry.label;
      row.append(label);

      const next = nextState;
      if (entry.kind !== "info" && entry.kind !== "warn") nextState = entry;
      if (next && entry.kind !== "info" && entry.kind !== "warn") {
        const duration = document.createElement("span");
        duration.className = "devtools-connection-panel-timeline-duration";
        duration.textContent = formatDuration(next.timestamp - entry.timestamp);
        row.append(duration);
      }

      list.append(row);
    }
  }

  private updateStats(grid: HTMLElement, stats: Stat[]) {
    stats.forEach(([label, value, tooltip], index) => {
      if (!grid.children[2 * index])
        grid.append(
          node("devtools-connection-panel-stat-label"),
          node("devtools-connection-panel-stat-value"),
        );
      for (const [offset, text] of [label, value].entries()) {
        const field = grid.children[2 * index + offset] as HTMLElement;
        if (field.textContent !== text) field.textContent = text;
        if (field.title !== (tooltip ?? "")) field.title = tooltip ?? "";
      }
    });
    while (grid.childElementCount > stats.length * 2) grid.lastElementChild!.remove();
  }

  getElement(): HTMLElement {
    return this.element;
  }
}
