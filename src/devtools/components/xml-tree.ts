import { Node as YNode } from "@y/y";
import { button, node } from "./ui";

function token(color: string, value: string) {
  const span = document.createElement("span");
  span.className = color;
  span.textContent = value;
  return span;
}

function tag(name: string, attrs: unknown = {}, empty = false) {
  const el = token("tp-xml-tag", "<" + name);
  if (attrs && typeof attrs === "object") {
    for (const [key, value] of Object.entries(attrs)) {
      el.append(
        token("tp-warn", " " + key),
        "=",
        token("tp-ok", JSON.stringify(value) ?? String(value)),
      );
    }
  }
  el.append(empty ? " />" : ">");
  return el;
}

// Keep formatting marks alongside their text, including link attributes.
function* children(parent: YNode, render: (value: YNode) => HTMLElement) {
  for (const op of parent.toDelta().children) {
    if (!("insert" in op)) continue;
    if (typeof op.insert !== "string") {
      for (const value of op.insert)
        yield value instanceof YNode
          ? render(value)
          : node("tp-sub", JSON.stringify(value) ?? String(value));
      continue;
    }
    const line = node("tp-xml-text");
    const marks = Object.entries(op.format ?? {});
    for (const [name, attrs] of marks) line.append(tag(name, attrs));
    line.append(op.insert);
    for (const [name] of marks.reverse()) line.append(tag("/" + name));
    yield line;
  }
}

/** Read the shared tree directly: never parse document content as HTML. */
export class XmlTree {
  private expanded = new WeakMap<YNode, boolean>();
  private pages = new WeakMap<YNode, number>();

  render(value: YNode, depth = 0): HTMLElement {
    if (!value.name) {
      if (!value.length) return node("tp-sub", "Empty fragment");
      return this.children(value, depth);
    }
    const attrs = value.getAttrs();
    if (!value.length) {
      const line = node("tp-xml-empty");
      line.append(tag(value.name, attrs, true));
      return line;
    }
    const branch = document.createElement("details");
    const header = document.createElement("summary");
    header.append(tag(value.name, attrs), token("tp-xml-fold", ` … </${value.name}>`));
    branch.append(header);
    const populate = () => {
      if (branch.childElementCount > 1) return;
      const end = node("tp-xml-end");
      end.append(tag("/" + value.name));
      branch.append(this.children(value, depth + 1), end);
    };
    branch.open = this.expanded.get(value) ?? depth < 5;
    if (branch.open) populate();
    branch.ontoggle = () => {
      if (!branch.isConnected) return;
      this.expanded.set(value, branch.open);
      if (branch.open) populate();
    };
    return branch;
  }

  private children(parent: YNode, depth: number) {
    const list = node("tp-xml-children");
    const items = children(parent, (child) => this.render(child, depth));
    let next = items.next();
    let index = 0;
    const more = button("Show more", () => page(index + 50));
    const page = (limit: number) => {
      more.remove();
      this.pages.set(parent, limit);
      while (!next.done && index < limit) {
        list.append(next.value);
        index++;
        next = items.next();
      }
      if (!next.done) list.append(more);
    };
    page(this.pages.get(parent) ?? 50);
    return list;
  }
}
