import type { DevtoolsMessage } from "../types";
import type { RpcGroup } from "../utils/rpc-tracker";
import { formatBytes, formatDuration, formatTimestamp } from "../utils/message-utils";
import { rpcOutcome, rpcPreview } from "../utils/rpc-summary";
import { createCopyableRow, createRow, showPayload } from "./inspector-ui";
import { createStatusPill, createTransferProgress, groupBytes } from "./rpc-group-item";
import { button, node, pages } from "./ui";

function role(entry: DevtoolsMessage) {
  const msg = entry.message;
  if (msg.type !== "rpc") return "Message";
  return msg.requestType === "request"
    ? "Request"
    : msg.requestType === "response"
      ? "Response"
      : "Stream part";
}

export function memberPicker(
  entries: DevtoolsMessage[],
  selected: DevtoolsMessage,
  change: (entry: DevtoolsMessage) => void,
) {
  const picker = document.createElement("select");
  picker.className = "tp-member-picker";
  picker.setAttribute("aria-label", "Inspect RPC message");
  entries.forEach((entry, index) => {
    const option = document.createElement("option");
    option.textContent = `${index + 1}. ${role(entry)} · ${formatTimestamp(entry.timestamp)} · ${formatBytes(entry.message.encoded.length)}`;
    option.selected = entry === selected;
    picker.append(option);
  });
  picker.onchange = () => change(entries[picker.selectedIndex]!);
  return picker;
}

/** Keep already decoded trees mounted as replies and stream parts arrive. */
export function callPayload(body: HTMLElement) {
  const request = node(""),
    response = node(""),
    part = node(""),
    picker = node("");
  body.append(request, response, picker, part);
  function update(box: HTMLElement, entry: DevtoolsMessage | null, label: string) {
    if (box.dataset.id === (entry?.id ?? "")) return;
    box.dataset.id = entry?.id ?? "";
    box.replaceChildren();
    if (entry) showPayload(box, entry, label);
    else box.append(node("tp-note", `${label} not captured in this view.`));
  }
  return (group: RpcGroup) => {
    update(request, group.request, "Request");
    update(response, group.response, "Response");
    const selected = group.parts.find((m) => m.id === part.dataset.id) ?? group.parts[0];
    if (!selected) {
      picker.replaceChildren();
      part.replaceChildren();
      delete part.dataset.id;
      return;
    }
    const show = (entry: DevtoolsMessage) => update(part, entry, "Stream part");
    picker.replaceChildren(memberPicker(group.parts, selected, show));
    show(selected);
  };
}

export function renderCallOverview(
  body: HTMLElement,
  group: RpcGroup,
  inspect: (entry: DevtoolsMessage) => void,
) {
  const { members, request, transfer } = group;
  const facts = node("tp-sync");
  facts.append(
    createStatusPill(group),
    node("tp-time", formatTimestamp(members[0]!.timestamp)),
    node(
      "tp-time",
      `${members.length} message${members.length === 1 ? "" : "s"} · ${formatBytes(groupBytes(group))}`,
    ),
  );
  body.append(
    facts,
    node(
      group.status === "error" ? "devtools-inspector-error-box" : "tp-outcome",
      rpcOutcome(group),
    ),
  );
  if (request) body.append(node("tp-note", `Input · ${rpcPreview(request)}`));
  else
    body.append(node("tp-note", "Request not captured in this view. Round-trip time unavailable."));

  if (transfer) {
    const info = node("devtools-inspector-card");
    const progress = createTransferProgress(group);
    if (progress) info.append(progress);
    if (transfer.fileId) info.append(createCopyableRow("File ID", transfer.fileId));
    if (transfer.mimeType) info.append(createRow("MIME type", transfer.mimeType));
    info.append(
      createRow(
        "Chunks",
        transfer.direction === "upload"
          ? `${transfer.chunksSeen} sent · ${transfer.chunksAcked} acknowledged`
          : `${transfer.chunksSeen} received`,
      ),
      createRow(
        "Transferred",
        formatBytes(transfer.bytesTransferred) +
          (transfer.size === undefined ? "" : ` of ${formatBytes(transfer.size)}`),
      ),
      createRow("Encrypted", transfer.encrypted ? "Yes" : "No"),
    );
    body.append(info);
  }

  body.append(node("tp-label", "Timeline · inspect wire"));
  const list = node("tp-trace");
  body.append(list);
  pages(list, members, (entry) => {
    const row = button("", () => inspect(entry), "tp-trace-row");
    row.append(
      node("tp-name", `${entry.direction === "sent" ? "↑" : "↓"} ${role(entry)}`),
      node("tp-time", formatBytes(entry.message.encoded.length)),
      node(
        "tp-time",
        request
          ? `+${formatDuration(Math.max(0, entry.timestamp - request.timestamp))}`
          : formatTimestamp(entry.timestamp),
      ),
      node("tp-blue", "›"),
    );
    row.title = `Inspect ${role(entry)} · ${formatTimestamp(entry.timestamp)}`;
    return row;
  })();
  const meta = node("devtools-inspector-card");
  meta.append(createCopyableRow("Method", group.method));
  if (group.document) meta.append(createCopyableRow("Document", group.document));
  if (request) meta.append(createCopyableRow("Request ID", request.message.id));
  if (group.latencyMs !== undefined)
    meta.append(createRow("Round trip", formatDuration(group.latencyMs)));
  if (group.parts.length && group.durationMs !== undefined)
    meta.append(createRow("Last activity", `+${formatDuration(group.durationMs)}`));
  body.append(meta);
}
