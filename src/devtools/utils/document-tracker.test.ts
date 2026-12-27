import { describe, expect, it } from "bun:test";
import { DocMessage } from "teleportal";
import type { StateVector, SyncStep2UpdateV1 } from "teleportal/protocol";
import { documentFields, DocumentTracker } from "./document-tracker";
import { Doc } from "@y/y";

function syncStep1(doc: string): DocMessage<any> {
  return new DocMessage(doc, { type: "sync-step-1", sv: new Uint8Array([0]) as StateVector });
}

function syncDone(doc: string): DocMessage<any> {
  return new DocMessage(doc, { type: "sync-done" });
}

describe("DocumentTracker", () => {
  it("orders documents by edits, not handshake traffic or registration", () => {
    const tracker = new DocumentTracker();
    const add = (document: string) => {
      const doc = new Doc();
      tracker.addDocument(document, { document, doc, state: { type: "connected" } } as any);
      return doc;
    };
    const first = add("first");
    const second = add("second");
    const ids = () => tracker.getAllDocuments().map((doc) => doc.id);
    expect(ids()).toEqual(["first", "second"]);
    second.get().insert(0, "edit");
    tracker.recordMessage("first", syncDone("first"), "received");
    add("third");
    expect(ids()).toEqual(["second", "first", "third"]);
    first.get().insert(0, "edit");
    expect(ids()).toEqual(["first", "second", "third"]);
    tracker.clear();
  });

  it("only lists initialized fields belonging to the selected document", () => {
    const tracker = new DocumentTracker();
    const workspace = new Doc();
    const page = new Doc();
    workspace.get("pages");
    page.get("document");
    const root = tracker.addDocument("workspace", { document: "workspace", doc: workspace } as any);
    const child = tracker.addDocument("page", root.provider);
    expect(documentFields(child)).toEqual([]);
    tracker.addDocument("page", { document: "page", doc: page } as any);
    expect(documentFields(root).map(([name]) => name)).toEqual(["pages"]);
    expect(documentFields(child).map(([name]) => name)).toEqual(["document"]);
    page.get("pages");
    expect(documentFields(child).map(([name]) => name)).toEqual(["document", "pages"]);
    tracker.clear();
    page.destroy();
    workspace.destroy();
  });

  it("observes offline edits until sync and detaches on removal", () => {
    const tracker = new DocumentTracker();
    const doc = new Doc();
    const state = tracker.addDocument("notes", {
      doc,
      document: "notes",
      state: { type: "disconnected" },
    } as any);
    const text = doc.get("body");
    text.insert(0, "offline");
    expect(state.changes[0]).toMatchObject({ local: true, roots: ["body"] });
    expect(state.offlineChanges).toBe(1);
    tracker.recordMessage("notes", syncStep1("notes"), "sent");
    expect(state.offlineChanges).toBe(1);
    tracker.recordMessage("notes", syncDone("notes"), "received");
    expect(state.offlineChanges).toBe(0);
    tracker.removeDocument("notes");
    text.insert(0, "detached");
    expect(state.changes).toHaveLength(1);
    doc.destroy();
  });

  it("derives the sync phase from the message stream", () => {
    const tracker = new DocumentTracker();
    tracker.addDocument("doc-1", null as any);

    expect(tracker.getDocument("doc-1")!.syncPhase).toBe("idle");

    tracker.recordMessage("doc-1", syncStep1("doc-1"), "sent");
    expect(tracker.getDocument("doc-1")!.syncPhase).toBe("sync-step-1");

    tracker.recordMessage("doc-1", syncDone("doc-1"), "received");
    expect(tracker.getDocument("doc-1")!.syncPhase).toBe("synced");
  });

  it("keeps a completed handshake when a peer's missing changes arrive", () => {
    const tracker = new DocumentTracker();
    const doc = tracker.addDocument("notes", null as any);
    const changes = new DocMessage("notes", {
      type: "sync-step-2",
      update: { version: 1, data: new Uint8Array([0, 0]) as SyncStep2UpdateV1 },
    });
    tracker.recordMessage("notes", syncDone("notes"), "received");
    tracker.recordMessage("notes", changes, "received");
    expect(doc.syncPhase).toBe("synced");
    expect(doc.messageCount).toBe(2);
    tracker.recordMessage("notes", syncStep1("notes"), "sent");
    tracker.recordMessage("notes", changes, "received");
    expect(doc.syncPhase).toBe("sync-step-2");
  });

  it("resets sync phases on disconnect", () => {
    const tracker = new DocumentTracker();
    tracker.addDocument("doc-1", null as any);
    tracker.recordMessage("doc-1", syncDone("doc-1"), "received");
    tracker.resetSyncState();
    expect(tracker.getDocument("doc-1")!.syncPhase).toBe("idle");
  });

  it("accumulates traffic counters by direction", () => {
    const tracker = new DocumentTracker();
    tracker.addDocument("doc-1", null as any);
    const msg = syncStep1("doc-1");
    tracker.recordMessage("doc-1", msg, "sent");
    tracker.recordMessage("doc-1", msg, "received");

    const doc = tracker.getDocument("doc-1")!;
    expect(doc.messageCount).toBe(2);
    expect(doc.bytesSent).toBe(msg.encoded.byteLength);
    expect(doc.bytesReceived).toBe(msg.encoded.byteLength);
  });

  it("links subdocuments to their parent", () => {
    const tracker = new DocumentTracker();
    tracker.addDocument("root", null as any);
    tracker.addDocument("root/sub-1", null as any, "sub-1", {
      parentId: "root",
      isSubdoc: true,
    });

    const sub = tracker.getDocument("root/sub-1")!;
    expect(sub.parentId).toBe("root");
    expect(sub.isSubdoc).toBe(true);
    expect(sub.name).toBe("sub-1");
  });
});
