import type { DevtoolsMessage } from "../types";
import type { RpcGroup } from "./rpc-tracker";
import { formatBytes } from "./message-utils";

function preview(value: unknown): string {
  if (Array.isArray(value)) return `${value.length} item${value.length === 1 ? "" : "s"}`;
  if (typeof value === "bigint") return `${value}n`;
  if (value instanceof Uint8Array) return formatBytes(value.byteLength);
  if (value && typeof value === "object") return `{${Object.keys(value).length} fields}`;
  if (typeof value === "string" && value.length > 56)
    return JSON.stringify(value.slice(0, 55) + "…");
  return JSON.stringify(value) ?? "undefined";
}

/** Describe the application value, without the RPC success wrapper or binary contents. */
export function rpcPreview({ message }: DevtoolsMessage): string {
  if (message.type !== "rpc") return "";
  if (message.payload.type === "error")
    return `${message.payload.statusCode} · ${message.payload.details}`;
  const data = message.payload.payload;
  if (!data || typeof data !== "object" || Array.isArray(data) || data instanceof Uint8Array)
    return preview(data);
  const fields = Object.entries(data).filter(
    ([key, value]) => !(key === "method" && value === message.rpcMethod),
  );
  if (!fields.length) return message.requestType === "request" ? "No arguments" : "Empty result";
  const items = fields.slice(0, 3).map(([key, value]) => `${key}: ${preview(value)}`);
  if (fields.length > 3) items.push(`+${fields.length - 3} more`);
  return items.join("  ·  ");
}

export function rpcOutcome(group: RpcGroup) {
  const { transfer, response, status, parts } = group;
  if (status === "error")
    return group.errorDetails || "The call failed without an error description.";
  if (transfer) {
    const name = transfer.filename || "file";
    if (status === "success")
      return `${transfer.direction === "upload" ? "Uploaded" : "Downloaded"} ${name}`;
    return `${transfer.direction === "upload" ? "Uploading" : "Downloading"} ${name}`;
  }
  if (!response)
    return parts.length
      ? `${parts.length} stream ${parts.length === 1 ? "part" : "parts"} captured. No response recorded.`
      : "Request captured. No response recorded yet.";
  const { message } = response;
  if (message.type === "rpc" && message.payload.type === "success") {
    const data = message.payload.payload;
    if (
      group.method === "milestoneList" &&
      data &&
      typeof data === "object" &&
      "milestones" in data &&
      Array.isArray(data.milestones)
    ) {
      const count = data.milestones.length;
      return `Returned ${count} snapshot${count === 1 ? "" : "s"}.`;
    }
  }
  return `Returned ${rpcPreview(response)}`;
}
