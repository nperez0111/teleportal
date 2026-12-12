import { copyAction, node } from "./ui";
import { payloadTree } from "./payload-tree";
import { formatMessagePayload } from "../utils/message-utils";
import type { DevtoolsMessage } from "../types";

export function createRow(label: string, value: string) {
  const row = node("devtools-inspector-row");
  row.append(node("devtools-inspector-label", label), node("devtools-inspector-value", value));
  return row;
}
export function createCopyableRow(label: string, value: string) {
  const row = createRow(label, value);
  const valueContainer = row.lastElementChild!;
  valueContainer.classList.add("devtools-inspector-value-copyable");
  valueContainer.replaceChildren(
    node("devtools-inspector-value-text devtools-inspector-value-mono", value),
  );
  valueContainer.append(
    copyAction(`Copy ${label}`, () => value, "devtools-inspector-copy-icon", true),
  );
  return row;
}

export async function showPayload(body: HTMLElement, entry: DevtoolsMessage, label = "Payload") {
  const box = node("tp-payload", "Decoding…");
  body.append(box);
  try {
    const text = await formatMessagePayload(entry.message, entry.provider);
    if (!text) {
      box.textContent = "This message has no payload.";
      return;
    }
    const bar = node("tp-sync");
    bar.append(
      node("tp-label", label),
      copyAction("Copy payload", () => text),
    );
    box.replaceChildren(bar, payloadTree(text));
  } catch {
    box.textContent = "Could not decode the payload. Inspect the bytes in Wire.";
  }
}
