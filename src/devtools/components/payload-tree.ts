import { pages, node } from "./ui";

/** Expand small objects inline; materialize large collections one page at a time. */
export function payloadTree(text: string) {
  try {
    return payloadValue(JSON.parse(text));
  } catch {
    return node("tp-code", text);
  }
}

export function payloadValue(value: unknown) {
  return branch("", value, 0);
}

function branch(key: string, value: unknown, depth: number): HTMLElement {
  const label = key ? `${key}: ` : "";
  if (!value || typeof value !== "object") {
    const leaf = node("tp-leaf", label);
    const literal = document.createElement("span");
    literal.className = typeof value === "string" ? "tp-ok" : "tp-blue";
    literal.textContent = JSON.stringify(value);
    leaf.append(literal);
    return leaf;
  }
  const keys = Object.keys(value);
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = label + (Array.isArray(value) ? `[${keys.length}]` : `{${keys.length}}`);
  details.append(summary);
  const page = pages(details, keys, (name) =>
    branch(name, (value as Record<string, unknown>)[name], depth + 1),
  );
  if (depth === 0 || (depth === 1 && keys.length <= 8)) {
    details.open = true;
    page();
  } else {
    details.ontoggle = () => {
      if (details.open) {
        details.ontoggle = null;
        page();
      }
    };
  }
  return details;
}
