import type { FilterState } from "../types";
import type { SettingsManager } from "../settings-manager";
import { activeElementWithin, button, icon, node } from "./ui";

/** Shared Activity and RPC search, filters and capture limit. */
export class FiltersPanel {
  readonly toolbar = node("tp-toolbar");
  readonly element = node("tp-filters devtools-border-b");
  private content = document.createElement("fieldset");
  private search = document.createElement("input");
  private limit = document.createElement("input");
  private captured = document.createElement("span");
  private direction = document.createElement("select");
  private toggle = button(
    "▶ Filters",
    () => {
      this.content.hidden = !this.content.hidden;
      if (this.expanded) this.refresh();
      this.toggle.setAttribute("aria-expanded", String(!this.content.hidden));
      this.toggle.textContent = this.content.hidden ? "▶ Filters" : "▼ Filters";
    },
    "devtools-filters-button",
  );
  private reset = button("Reset", () => {
    this.cancelSearch();
    this.clear();
  });
  private timer?: ReturnType<typeof setTimeout>;
  private filters: FilterState;
  private docs = this.options("documentIds");
  private types = this.options("hiddenMessageTypes");

  constructor(
    private settings: SettingsManager,
    private change: (updates: Partial<FilterState>) => void,
    private clear: () => void,
    private refresh: () => void,
  ) {
    this.filters = settings.getSettings().filters;
    this.search.className = "devtools-input tp-search";
    this.search.type = "search";
    this.search.placeholder = "Search events, IDs, documents…";
    this.search.setAttribute("aria-label", "Search activity and RPC");
    this.search.oninput = () => {
      this.cancelSearch();
      this.timer = setTimeout(() => {
        this.timer = undefined;
        this.change({ searchText: this.search.value });
      }, 300);
    };
    const searchBox = document.createElement("label");
    searchBox.className = "tp-search-box";
    searchBox.append(icon("Search"), this.search);
    const limitBox = document.createElement("label");
    limitBox.className = "tp-controls tp-sub";
    limitBox.title =
      "Captured messages / limit across all documents. Oldest messages expire first.";
    this.limit.type = "number";
    this.limit.min = "1";
    this.limit.setAttribute("aria-label", "Capture limit");
    this.limit.className = "devtools-input";
    this.limit.style.width = "4rem";
    this.limit.onchange = () => {
      if (this.limit.validity.valid && this.limit.value)
        settings.updateMessageLimit(this.limit.valueAsNumber);
      this.limit.value = String(settings.getSettings().messageLimit);
    };
    limitBox.append(this.captured, this.limit);
    this.toggle.setAttribute("aria-expanded", "false");
    this.toolbar.append(searchBox, this.toggle, this.reset, limitBox);
    this.direction.className = "devtools-select";
    this.direction.append(
      new Option("All", "all"),
      new Option("Sent", "sent"),
      new Option("Received", "received"),
    );
    this.direction.onchange = () =>
      this.change({ direction: this.direction.value as FilterState["direction"] });
    const label = document.createElement("label");
    label.append("Direction: ", this.direction);
    this.content.hidden = true;
    this.content.append(label, this.docs.element, this.types.element);
    this.element.append(this.toolbar, this.content);
  }

  private options(key: "documentIds" | "hiddenMessageTypes") {
    const docs = key === "documentIds";
    const element = node("");
    const heading = node("tp-label");
    const list = node("devtools-max-h-24 devtools-overflow-y-auto");
    element.append(heading, list);
    const inputs = new Map<string, HTMLInputElement>();
    return {
      element,
      update: (values: string[]) => {
        const selected = this.filters[key];
        element.hidden = !values.length;
        heading.textContent = docs
          ? `Documents (${selected.length} selected)`
          : `Types (${selected.length} hidden)`;
        const available = new Set(values);
        for (const [value, input] of inputs)
          if (!available.has(value)) {
            input.parentElement?.remove();
            inputs.delete(value);
          }
        values.forEach((value, i) => {
          let input = inputs.get(value);
          if (!input) {
            input = document.createElement("input");
            input.type = "checkbox";
            input.className = "devtools-checkbox";
            input.onchange = () => {
              const current = this.filters[key];
              this.change({
                [key]: current.includes(value)
                  ? current.filter((v) => v !== value)
                  : [...current, value],
              });
            };
            const label = document.createElement("label");
            label.className =
              "devtools-flex devtools-items-center devtools-gap-2 devtools-font-mono";
            label.append(input, value);
            list.insertBefore(label, list.children[i] ?? null);
            inputs.set(value, input);
          }
          const included = selected.includes(value);
          input.checked = docs ? included : !included;
        });
      },
    };
  }

  get expanded() {
    return !this.content.hidden;
  }

  updateOptions(docs: string[], types: string[]) {
    this.docs.update(docs);
    this.types.update(types);
  }

  update(filters: FilterState, captured: number, scoped: boolean) {
    if (this.filters.searchText !== filters.searchText) this.cancelSearch();
    this.filters = filters;
    if (!this.timer && this.search.value !== filters.searchText)
      this.search.value = filters.searchText;
    this.direction.value = filters.direction;

    const active = !!(
      scoped ||
      filters.documentIds.length ||
      filters.hiddenMessageTypes.length ||
      filters.searchText ||
      filters.direction !== "all"
    );
    this.toggle.classList.toggle("tp-blue", active);
    this.reset.hidden = !active;
    const reset = scoped ? "Restore filters" : "Reset";
    if (this.reset.textContent !== reset) this.reset.textContent = reset;
    const limit = this.settings.getSettings().messageLimit;
    if (this.captured.textContent !== `${captured} /`) this.captured.textContent = `${captured} /`;
    this.captured.classList.toggle("tp-warn", captured >= limit);
    if (!activeElementWithin(this.limit)) this.limit.value = String(limit);
  }

  setPaused(paused: boolean) {
    for (const control of [this.content, this.search, this.limit, this.reset])
      control.disabled = paused;
    if (paused) {
      this.cancelSearch();
      this.search.value = this.filters.searchText;
    }
  }

  cancelSearch() {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
}
