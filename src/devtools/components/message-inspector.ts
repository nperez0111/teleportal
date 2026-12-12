import type { VersionedUpdate } from "teleportal";
import type { DevtoolsMessage } from "../types";
import { rpcGroupSignature, type RpcGroup } from "../utils/rpc-tracker";
import { toBase64 } from "teleportal/utils";
import { activityLabel } from "../utils/activity";
import { rpcPreview } from "../utils/rpc-summary";
import { awarenessSummary } from "../utils/awareness-tracker";
import { activeElementWithin, button, node, copyAction, pages } from "./ui";
import { payloadTree } from "./payload-tree";
import {
  decryptContentPayload,
  formatBytes,
  formatDuration,
  formatTimestamp,
  formatLogEntry,
  formatEncryptedDocEnvelope,
  formatEncryptedAwarenessEnvelope,
  getMessageTypeLabel,
} from "../utils/message-utils";
import { decodeUpdateOps, formatUpdateOp, type DecodedUpdateOps } from "../utils/update-decoder";
import { TabBar } from "./tab-bar";

import { createRow, createCopyableRow, showPayload } from "./inspector-ui";
import { renderCallOverview, callPayload, memberPicker } from "./rpc-inspector";

export class MessageInspector {
  private tabs = new TabBar(
    ["Overview", "Payload", "Wire"].map((id) => ({ id, label: id })),
    () => this.render(),
  );
  private get view() {
    return this.tabs.getActive();
  }
  private set view(id: string) {
    this.tabs.setActive(id);
  }
  private updatePayload?: (group: RpcGroup) => void;
  private wireId?: string;
  private element: HTMLElement;
  private message: DevtoolsMessage | null = null;
  private group: RpcGroup | null = null;

  constructor(private close: () => void) {
    this.element = document.createElement("div");
    this.element.className = "devtools-inspector";
    this.render();
  }

  setMessage(message: DevtoolsMessage | null) {
    const same =
      message &&
      message.id === this.message?.id &&
      message.awarenessChanges === this.message?.awarenessChanges;
    if (!message || this.group) this.view = "Overview";
    this.message = message;
    this.group = null;
    if (same && this.view !== "Wire") {
      const delivery = this.element.querySelector(".tp-delivery");
      if (delivery) delivery.replaceWith(this.delivery(message));
      return;
    }
    this.render();
  }

  setGroup(group: RpcGroup | null) {
    const previous = this.group;
    this.group = group;
    if (group && previous && previous.key === group.key) {
      if (this.updatePayload) {
        if (
          previous.members.length !== group.members.length ||
          previous.members.some((m, i) => m.id !== group.members[i]?.id)
        )
          this.updatePayload(group);
        return;
      }
      if (
        rpcGroupSignature(previous) === rpcGroupSignature(group) &&
        previous.members.every((m, i) => m === group.members[i])
      )
        return;
    } else {
      this.view = "Overview";
      this.wireId = undefined;
    }
    this.message = null;
    const scroll =
      previous?.key === group?.key ? this.element.querySelector(".tp-inspect-body")?.scrollTop : 0;
    this.render();
    const body = this.element.querySelector(".tp-inspect-body");
    if (body && scroll) body.scrollTop = scroll;
  }

  private render() {
    this.updatePayload = undefined;
    const focused = activeElementWithin(this.tabs.getElement());
    this.element.replaceChildren();
    const group = this.group;
    const entry = this.message;
    if (!group && !entry) return;
    const members = group?.members ?? [entry!];
    const first = members[0]!;
    const name =
      group?.method ??
      (getMessageTypeLabel(first.message) === "update" ? "Document update" : activityLabel(first));
    const doc = group?.document ?? first.document;
    const header = node("devtools-inspector-header");
    const title = node("tp-name", name + (doc ? `  ·  ${doc}` : ""));
    title.title = title.textContent!;
    header.append(
      title,
      copyAction("Copy log", () =>
        (this.group?.members ?? members).map((m) => formatLogEntry(m)).join("\n"),
      ),
      this.closeButton(),
    );
    const tabs = this.tabs.getElement();
    tabs.classList.add("tp-inspect-tabs");
    const body = node("tp-inspect-body");
    this.element.append(header, tabs, body);
    focused?.focus();
    if (this.view === "Wire") {
      const selected = members.find((m) => m.id === this.wireId) ?? first;
      if (group) body.append(memberPicker(members, selected, (m) => this.openWire(m)));
      this.renderWire(body, selected);
    } else if (group) {
      if (this.view === "Payload") {
        this.updatePayload = callPayload(body);
        this.updatePayload(group);
      } else renderCallOverview(body, group, (m) => this.openWire(m));
    } else if (this.view === "Payload") showPayload(body, first);
    else this.renderOverview(body, first);
  }
  private openWire(entry: DevtoolsMessage) {
    this.wireId = entry.id;
    this.view = "Wire";
    this.render();
    this.element.querySelector("select")?.focus();
  }
  private renderWire(body: HTMLElement, entry: DevtoolsMessage) {
    const { message, direction, document: doc, timestamp } = entry;
    const type = getMessageTypeLabel(message);
    const card = node("devtools-inspector-card");
    card.append(
      createCopyableRow("Message ID", message.id),
      createCopyableRow("Timestamp", new Date(timestamp).toISOString()),
      createRow("Protocol", `${message.type} / ${type}`),
      createRow("Direction", direction),
      createRow("Encrypted", message.encrypted ? "Yes" : "No"),
    );
    if (message.type === "rpc") {
      card.append(createRow("Role", message.requestType));
      if (message.originalRequestId)
        card.append(createCopyableRow("Request ID", message.originalRequestId));
    }
    if (doc) card.append(createCopyableRow("Document", doc));
    if (entry.ackedBy) card.append(createCopyableRow("ACK ID", entry.ackedBy.ackMessageId));
    const bytes = message.encoded;
    const bar = node("tp-sync");
    bar.append(
      node("tp-label", `Encoded · ${bytes.length} bytes`),
      copyAction("Copy Base64", () => toBase64(bytes)),
    );
    const dump = node("tp-code");
    for (let i = 0; i < Math.min(bytes.length, 4096); i += 8) {
      const row = bytes.subarray(i, i + 8);
      const hex = Array.from(row, (b) => b.toString(16).padStart(2, "0")).join(" ");
      dump.append(
        `${i.toString(16).padStart(4, "0")}  ${hex.padEnd(23)}  ${Array.from(row, (b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : ".")).join("")}\n`,
      );
    }
    if (bytes.length > 4096) dump.append("Preview limited to 4096 bytes. Copy for full message.");
    body.append(card, bar, dump);
    const envelope = this.getEncryptedEnvelopePayload();
    if (envelope) body.append(node("tp-label", "Encrypted envelope"), payloadTree(envelope));
  }
  private renderOverview(body: HTMLElement, entry: DevtoolsMessage) {
    const { message, direction, timestamp } = entry;
    const type = getMessageTypeLabel(message);
    const facts = node("tp-sync");
    facts.append(
      node("tp-blue", direction === "sent" ? "↑ Sent" : "↓ Received"),
      node("tp-time", formatTimestamp(timestamp)),
      node("tp-time", formatBytes(message.encoded.byteLength)),
      node("tp-sub", message.encrypted ? "Encrypted" : "Plaintext"),
    );
    body.append(facts, this.delivery(entry));
    if (message.type === "doc" && (type === "update" || type === "sync-step-2")) {
      const changes = node("tp-changes", "Decoding changes…");
      body.append(changes);
      this.getUpdateOps().then((decoded) => {
        if (!decoded) {
          changes.textContent = message.encrypted
            ? "Could not decrypt this update. Inspect the envelope in Wire."
            : "Could not decode this update. Inspect the bytes in Wire.";
          return;
        }
        const { ops } = decoded;
        if (!ops.length) {
          changes.textContent = "No document changes in this update.";
          return;
        }
        const clients = new Set(ops.map((op) => op.client)).size;
        changes.replaceChildren(
          node(
            "tp-label",
            `${ops.length} operation${ops.length === 1 ? "" : "s"} · ${clients} client ID${clients === 1 ? "" : "s"}`,
          ),
        );
        pages(changes, ops, (op) => {
          const details = document.createElement("details");
          details.className = `tp-op tp-${op.kind}`;
          const summary = document.createElement("summary");
          summary.textContent = formatUpdateOp(op);
          const end = op.clock + op.length - 1;
          const meta = [
            `Client ${op.client}`,
            `Clock ${op.clock}${end > op.clock ? `–${end}` : ""}`,
          ];
          if (op.parent) meta.push(`Root ${op.parent}`);
          if (op.origin) meta.push(`After ${op.origin.client}:${op.origin.clock}`);
          if (op.rightOrigin) meta.push(`Before ${op.rightOrigin.client}:${op.rightOrigin.clock}`);
          details.append(summary, node("tp-time", meta.join("  ·  ")));
          details.open = ops.length === 1;
          return details;
        })();
      });
    } else if (entry.awarenessChanges) {
      const changes = node("tp-changes");
      body.append(changes);
      if (!entry.awarenessChanges.length) changes.textContent = "No client states in this update.";
      for (const change of entry.awarenessChanges) {
        const { clientID, clock, previousClock, fields, kind } = change;
        const details = document.createElement("details");
        details.className = "tp-op";
        const summary = document.createElement("summary");
        summary.textContent = `Client ${clientID} · Clock ${previousClock === undefined ? clock : `${previousClock} → ${clock}`}`;
        details.append(summary);
        const description =
          kind === "changed"
            ? `${fields.length > 50 ? "50+" : fields.length} field${fields.length === 1 ? "" : "s"} changed`
            : awarenessSummary(change);
        details.append(node("tp-outcome", description));
        if (previousClock !== undefined && clock > previousClock + 1)
          details.append(node("tp-sub", "Clock gap · compared with last observed state"));
        for (const field of fields) details.append(node("tp-field", field));
        details.open = true;
        changes.append(details);
      }
    } else if (message.type === "rpc") {
      const label =
        message.requestType === "request"
          ? "Input"
          : message.requestType === "stream"
            ? "Stream part"
            : "Response";
      body.append(
        node(
          message.payload.type === "error" ? "devtools-inspector-error-box" : "tp-outcome",
          `${label} · ${rpcPreview(entry)}`,
        ),
      );
      if (message.originalRequestId)
        body.append(createCopyableRow("Request ID", message.originalRequestId));
      showPayload(body, entry);
    } else if (message.type === "ack") {
      body.append(createCopyableRow("Acknowledges", message.payload.messageId));
    } else {
      if (message.type === "doc" && type === "sync-step-1")
        body.append(
          node(
            "tp-note",
            "Each client ID maps to the next clock the sender expects. The other side uses these clocks to send missing changes.",
          ),
        );
      else if (message.type === "doc" && type === "sync-done")
        body.append(node("tp-note", "The sender marked this sync exchange complete."));
      else if (message.type === "awareness")
        body.append(
          node(
            "tp-note",
            type === "awareness-request"
              ? "The sender requested current awareness states."
              : "No decoded state available for comparison.",
          ),
        );
      if (type !== "sync-done" && type !== "awareness-request") showPayload(body, entry);
    }
  }

  private delivery(entry: DevtoolsMessage) {
    const line = node("tp-delivery");
    if (entry.message.type === "ack") return line;
    const ack = entry.ackedBy;
    if (!ack) return node("tp-delivery tp-sub", "No acknowledgment recorded");
    line.append(
      node("tp-ok", entry.direction === "sent" ? "✓ Server acknowledged" : "✓ Client acknowledged"),
      node("tp-time", formatTimestamp(ack.timestamp)),
      node("tp-ok", `+${formatDuration(Math.max(0, ack.timestamp - entry.timestamp))}`),
    );
    return line;
  }

  private getEncryptedEnvelopePayload(): string | null {
    if (!this.message?.message.encrypted) return null;

    const msg = this.message.message;
    if (msg.type === "doc") {
      const payloadType = msg.payload.type;
      if (payloadType === "update" || payloadType === "sync-step-2") {
        return formatEncryptedDocEnvelope(msg.payload.update.data as Uint8Array);
      }
    }
    if (msg.type === "awareness" && msg.payload.type === "awareness-update") {
      return formatEncryptedAwarenessEnvelope(msg.payload.update);
    }
    return null;
  }

  private async getUpdateOps(): Promise<DecodedUpdateOps | null> {
    const devtoolsMessage = this.message;
    if (!devtoolsMessage) return null;
    const msg = devtoolsMessage.message;
    if (msg.type !== "doc") return null;
    const payload = msg.payload;
    if (payload.type !== "update" && payload.type !== "sync-step-2") return null;

    let update = payload.update as VersionedUpdate;
    if (msg.encrypted) {
      const key = devtoolsMessage.provider.encryptionKey;
      if (!key) return null;
      const decrypted = await decryptContentPayload(update.data as Uint8Array, key);
      if (!decrypted) return null;
      update = decrypted.update as unknown as VersionedUpdate;
    }

    try {
      return decodeUpdateOps(update);
    } catch {
      return null;
    }
  }

  private closeButton() {
    const close = button("×", this.close);
    close.title = "Close inspector (Esc)";
    close.setAttribute("aria-label", "Close inspector");
    return close;
  }

  getElement(): HTMLElement {
    return this.element;
  }
}
