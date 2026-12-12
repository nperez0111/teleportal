import type { Provider } from "teleportal/providers";
import type { Message, RawReceivedMessage } from "teleportal";
import type { DocumentState } from "../types";
import { AbstractType } from "yjs";

export function documentFields(state: DocumentState) {
  const doc = state.provider?.document === state.id ? state.provider.doc : undefined;
  // Remote updates can register bare AbstractType placeholders before the
  // application declares its shared types. Concrete types may legitimately be empty.
  return doc ? [...doc.share].filter(([, type]) => type.constructor !== AbstractType) : [];
}

export class DocumentTracker {
  private roster: DocumentState[] = [];
  private documents = new Map<string, DocumentState>();
  private detach = new Map<string, () => void>();
  constructor(private onChange?: () => void) {}

  private observe(state: DocumentState) {
    const doc = state.provider?.doc;
    if (!doc || state.provider.document !== state.id) return;
    const record = (
      update: Uint8Array,
      _origin: unknown,
      _doc: unknown,
      transaction: import("yjs").Transaction,
    ) => {
      const roots: string[] = [];
      for (const [key, value] of doc.share)
        if (transaction.changedParentTypes.has(value)) roots.push(key);
      state.changes.unshift({
        timestamp: Date.now(),
        local: transaction.local,
        roots,
        bytes: update.byteLength,
      });
      if (state.changes.length > 100) state.changes.pop();
      // Use edit order even when two updates share a millisecond.
      if (this.roster[0] !== state) {
        this.roster = [state, ...this.roster.filter((doc) => doc !== state)];
      }
      if (transaction.local && state.provider.state.type !== "connected") state.offlineChanges++;
      this.onChange?.();
    };
    doc.on("updateV2", record);
    this.detach.set(state.id, () => doc.off("updateV2", record));
  }

  addDocument(
    id: string,
    provider: Provider,
    name?: string,
    options?: { parentId?: string; isSubdoc?: boolean },
  ): DocumentState {
    let doc = this.documents.get(id);
    if (!doc) {
      doc = {
        changes: [],
        offlineChanges: 0,
        id,
        name: name || id,
        provider,
        parentId: options?.parentId,
        isSubdoc: options?.isSubdoc ?? false,
        encrypted: false,
        syncPhase: "idle",
        messageCount: 0,
        bytesSent: 0,
        bytesReceived: 0,
        lastActivity: Date.now(),
      };
      this.roster = [...this.roster, doc];
      this.documents.set(id, doc);
      this.observe(doc);
    } else if (provider?.document === id && doc.provider !== provider) {
      this.detach.get(id)?.();
      doc.provider = provider;
      this.observe(doc);
    }
    if (options?.parentId && !doc.parentId) {
      doc.parentId = options.parentId;
      doc.isSubdoc = true;
    }
    return doc;
  }

  removeDocument(id: string): void {
    this.detach.get(id)?.();
    this.detach.delete(id);
    this.roster = this.roster.filter((doc) => doc.id !== id);
    this.documents.delete(id);
  }

  /**
   * Records a message against its document: activity, traffic counters,
   * encryption, and the sync handshake phase.
   */
  recordMessage(
    id: string,
    message: Message | RawReceivedMessage,
    direction: "sent" | "received",
  ): void {
    const doc = this.documents.get(id);
    if (!doc) return;

    doc.lastActivity = Date.now();
    doc.messageCount++;
    const bytes = message.encoded.byteLength;
    if (direction === "sent") doc.bytesSent += bytes;
    else doc.bytesReceived += bytes;

    if (message.encrypted) doc.encrypted = true;

    if (message.type === "doc") {
      switch (message.payload.type) {
        case "sync-step-1":
          if (doc.syncPhase === "synced" || doc.handshakeStart === undefined)
            doc.handshakeStart = doc.lastActivity;
          doc.syncPhase = "sync-step-1";
          break;
        case "sync-step-2":
          doc.syncPhase = "sync-step-2";
          break;
        case "sync-done":
          doc.lastSynced = doc.lastActivity;
          doc.handshakeMs =
            doc.handshakeStart === undefined ? undefined : doc.lastSynced - doc.handshakeStart;
          doc.offlineChanges = 0;
          doc.syncPhase = "synced";
          break;
      }
    }
  }

  /** Called on disconnect: every document has to re-sync on the next connection. */
  resetSyncState(): void {
    for (const doc of this.documents.values()) {
      doc.syncPhase = "idle";
      doc.handshakeStart = undefined;
    }
  }

  getDocument(id: string): DocumentState | undefined {
    return this.documents.get(id);
  }

  getAllDocuments(): DocumentState[] {
    return this.roster;
  }

  getDocumentsForProvider(provider: Provider): DocumentState[] {
    return [...this.documents.values()].filter((doc) => doc.provider === provider);
  }

  clear(): void {
    for (const detach of this.detach.values()) detach();
    this.detach.clear();
    this.roster = [];
    this.documents.clear();
  }
}
