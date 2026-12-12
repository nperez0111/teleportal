import { XmlElement, XmlFragment, XmlText } from "yjs";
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
function textLine(text: XmlText) {
  const line = node("tp-xml-text");
  for (const { insert, attributes } of text.toDelta()) {
    const marks = Object.entries(attributes ?? {});
    for (const [name, attrs] of marks) line.append(tag(name, attrs));
    line.append(typeof insert === "string" ? insert : JSON.stringify(insert));
    for (const [name] of marks.reverse()) line.append(tag("/" + name));
  }
  return line;
}

/** Read the shared tree directly: never parse document content as HTML. */
export class XmlTree {
  private expanded = new WeakMap<XmlElement, boolean>();
  private pages = new WeakMap<XmlFragment, number>();

  render(value: XmlFragment | XmlText, depth = 0): HTMLElement {
    if (value instanceof XmlText) return textLine(value);
    if (!(value instanceof XmlElement)) {
      if (!value.length) return node("tp-sub", "Empty fragment");
      return this.children(value, depth);
    }
    const attrs = value.getAttributes();
    if (!value.length) {
      const line = node("tp-xml-empty");
      line.append(tag(value.nodeName, attrs, true));
      return line;
    }
    const branch = document.createElement("details");
    const header = document.createElement("summary");
    header.append(tag(value.nodeName, attrs), token("tp-xml-fold", ` … </${value.nodeName}>`));
    branch.append(header);
    const populate = () => {
      if (branch.childElementCount > 1) return;
      const end = node("tp-xml-end");
      end.append(tag("/" + value.nodeName));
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

  private children(parent: XmlFragment, depth: number) {
    const list = node("tp-xml-children");
    let index = 0;
    const more = button("", () => page(index + 50));
    const page = (limit: number) => {
      more.remove();
      this.pages.set(parent, limit);
      for (; index < Math.min(limit, parent.length); index++) {
        const child = parent.get(index);
        if (child instanceof XmlFragment || child instanceof XmlText) {
          list.append(this.render(child, depth));
        } else list.append(node("tp-sub", String(child)));
      }
      if (index < parent.length) {
        more.textContent = `Show ${Math.min(50, parent.length - index)} more · ${parent.length - index} remaining`;
        list.append(more);
      }
    };
    page(this.pages.get(parent) ?? 50);
    return list;
  }
}
