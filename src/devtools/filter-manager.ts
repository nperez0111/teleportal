import type { DevtoolsMessage, FilterState } from "./types";
import { activityLabel } from "./utils/activity";
import { getMessageTypeLabel } from "./utils/message-utils";
import type { SettingsManager } from "./settings-manager";

const searchCache = new WeakMap<DevtoolsMessage["message"], string>();

function getSearchString(msg: DevtoolsMessage): string {
  let cached = searchCache.get(msg.message);
  if (cached === undefined) {
    // The message's toJSON adds the entire encoded packet. Search its public
    // fields instead and skip binary values, including nested RPC payloads.
    try {
      cached = JSON.stringify({ ...msg.message }, (_, value) => {
        if (ArrayBuffer.isView(value)) return undefined;
        return typeof value === "bigint" ? String(value) : value;
      }).toLowerCase();
    } catch {
      // Custom RPC values or context may be circular. Metadata still matches.
      cached = "";
    }
    searchCache.set(msg.message, cached);
  }
  return cached;
}

export class FilterManager {
  private settingsManager: SettingsManager;
  private listeners = new Set<() => void>();
  private pendingNotify = false;

  private cachedFiltered: DevtoolsMessage[] | null = null;
  private cachedFilters?: FilterState;
  private cachedGeneration = -1;
  private cachedDocs: string[] | null = null;
  private cachedDocsGen = -1;
  private cachedDocsLen = -1;
  private cachedTypes: string[] | null = null;
  private cachedTypesGen = -1;
  private cachedTypesLen = -1;

  constructor(settingsManager: SettingsManager) {
    this.settingsManager = settingsManager;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange() {
    if (this.pendingNotify) return;
    this.pendingNotify = true;
    queueMicrotask(() => {
      this.pendingNotify = false;
      this.listeners.forEach((l) => l());
    });
  }

  private scope?: FilterState;

  get scoped() {
    return !!this.scope;
  }

  scopeDocument(id: string) {
    this.scope = { documentIds: [id], hiddenMessageTypes: [], direction: "all", searchText: "" };
    this.emitChange();
  }

  getFilters() {
    return this.scope ?? this.settingsManager.getSettings().filters;
  }

  getFilteredMessages(messages: DevtoolsMessage[], generation: number): DevtoolsMessage[] {
    const filters = this.getFilters();
    if (
      this.cachedGeneration === generation &&
      this.cachedFilters === filters &&
      this.cachedFiltered
    ) {
      return this.cachedFiltered;
    }

    const searchLower = filters.searchText.toLowerCase();
    const result = messages.filter((msg) => {
      if (msg.message.type === "ack") {
        return false;
      }

      if (
        filters.documentIds.length > 0 &&
        msg.document &&
        !filters.documentIds.includes(msg.document)
      ) {
        return false;
      }

      if (filters.direction !== "all" && msg.direction !== filters.direction) {
        return false;
      }

      if (!searchLower && !filters.hiddenMessageTypes.length) return true;
      const type = getMessageTypeLabel(msg.message);
      if (filters.hiddenMessageTypes.includes(type)) return false;
      if (searchLower) {
        const docStr = (msg.document || "").toLowerCase();
        if (
          !type.toLowerCase().includes(searchLower) &&
          !msg.message.id.toLowerCase().includes(searchLower) &&
          !docStr.includes(searchLower) &&
          !activityLabel(msg).toLowerCase().includes(searchLower) &&
          !getSearchString(msg).includes(searchLower)
        ) {
          return false;
        }
      }

      return true;
    });

    this.cachedGeneration = generation;
    this.cachedFilters = filters;
    const previous = this.cachedFiltered;
    if (previous && previous.length === result.length && result.every((m, i) => m === previous[i]))
      return previous;
    this.cachedFiltered = result;
    return result;
  }

  getAvailableDocuments(messages: DevtoolsMessage[], generation: number): string[] {
    if (
      this.cachedDocs &&
      this.cachedDocsGen === generation &&
      this.cachedDocsLen === messages.length
    ) {
      return this.cachedDocs;
    }

    const docs = new Set<string>();
    for (const msg of messages) {
      if (msg.document) {
        docs.add(msg.document);
      }
    }
    const result = Array.from(docs).sort();
    this.cachedDocs = result;
    this.cachedDocsGen = generation;
    this.cachedDocsLen = messages.length;
    return result;
  }

  getAvailableMessageTypes(messages: DevtoolsMessage[], generation: number): string[] {
    if (
      this.cachedTypes &&
      this.cachedTypesGen === generation &&
      this.cachedTypesLen === messages.length
    ) {
      return this.cachedTypes;
    }

    const types = new Set<string>();
    for (const msg of messages) {
      if (msg.message.type !== "ack") {
        types.add(getMessageTypeLabel(msg.message));
      }
    }
    const result = Array.from(types).sort();
    this.cachedTypes = result;
    this.cachedTypesGen = generation;
    this.cachedTypesLen = messages.length;
    return result;
  }

  updateFilters(updates: Partial<FilterState>) {
    if (this.scope) this.scope = { ...this.scope, ...updates };
    else this.settingsManager.updateFilters(updates);
    this.emitChange();
  }

  clearFilters() {
    if (this.scope) this.scope = undefined;
    else this.settingsManager.clearFilters();
    this.emitChange();
  }
}
