import { describe, expect, it } from "bun:test";
import { EventManager } from "./event-manager";
import { SettingsManager } from "./settings-manager";
import { AckMessage, AwarenessMessage, DocMessage } from "teleportal";
import { encryptUpdate, generateEncryptionKey } from "teleportal/encryption-key";
import {
  createMemoryTransportPair,
  DirectConnection,
  Provider,
  teleportalEventClient,
} from "teleportal/providers";
import { Doc } from "yjs";

it("detaches only the destroyed owner, even when its document and connection survive", () => {
  const events = new EventManager(new SettingsManager());
  const [transport] = createMemoryTransportPair();
  const connection = new DirectConnection({ transports: [transport], connect: false });
  const open = () => {
    const provider = new Provider({
      connection,
      document: "notes",
      encryptionKey: false,
      enableOfflinePersistence: false,
    });
    teleportalEventClient.emit("teleportal-provider:sent-message", {
      connection,
      provider,
      message: new DocMessage("notes", { type: "sync-done" }),
    });
    return provider;
  };
  const old = open();
  const current = open();
  try {
    old.destroy({ destroyConnection: false });
    const state = events.getDocuments()[0]!;
    expect(state.provider).toBe(current);
    const child = new Doc({ guid: "child" });
    current.doc.getMap("pages").set("child", child);
    child.load();
    expect(events.getDocuments().map((d) => d.id)).toEqual(["notes", "notes/child"]);
    const changeCount = state.changes.length;
    current.destroy({ destroyDoc: false, destroyConnection: false });
    current.doc.getText("body").insert(0, "still alive");
    expect(state.changes).toHaveLength(changeCount);
    teleportalEventClient.emit("teleportal-provider:received-message", {
      connection,
      provider: { document: "other" } as any,
      message: new DocMessage("notes", { type: "sync-done" }),
    });
    expect(events.getDocuments()).toHaveLength(0);
    expect(events.getMessages()).toHaveLength(3);
  } finally {
    events.destroy();
    current.doc.destroy();
    connection.destroy();
  }
});

it("reports retained counts after eviction and limit changes, but rates over all traffic", async () => {
  const settings = new SettingsManager();
  settings.updateMessageLimit(2);
  const events = new EventManager(settings);
  const ctx = { provider: { document: "notes" } as any, connection: {} as any };
  try {
    for (let i = 0; i < 2; i++) {
      teleportalEventClient.emit("teleportal-provider:sent-message", {
        ...ctx,
        message: new DocMessage("notes", { type: "sync-done" }),
      });
    }
    teleportalEventClient.emit("teleportal-provider:received-message", {
      ...ctx,
      message: new AwarenessMessage("notes", { type: "awareness-request" }),
    });
    expect(events.getStatistics()).toMatchObject({
      totalMessages: 2,
      sentCount: 1,
      receivedCount: 1,
      messageRate: 0.3,
      messagesByType: { "sync-done": 1, awareness: 1 },
    });
    settings.updateMessageLimit(1);
    await Promise.resolve();
    expect(events.getStatistics().messagesByType).toEqual({ awareness: 1 });
    events.clearMessages();
    expect(events.getStatistics()).toMatchObject({ totalMessages: 0, messageRate: 0 });
  } finally {
    events.destroy();
  }
});

it("skips evicted encrypted awareness work before reading the provider key", async () => {
  const settings = new SettingsManager();
  settings.updateMessageLimit(1);
  const events = new EventManager(settings);
  let reads = 0;
  const provider = {
    document: "notes",
    get encryptionKey() {
      reads++;
      return false;
    },
  };
  try {
    for (let i = 0; i < 10; i++) {
      teleportalEventClient.emit("teleportal-provider:received-message", {
        connection: {},
        provider,
        message: new AwarenessMessage(
          "notes",
          { type: "awareness-update", update: new Uint8Array([0]) as any },
          {},
          true,
        ),
      } as any);
    }
    await events["pendingAwareness"];
    expect(reads).toBe(1);
  } finally {
    events.destroy();
  }
});

it("keeps unrelated views stable and expires idle traffic without another capture", () => {
  const events = new EventManager(new SettingsManager());
  const now = Date.now;
  try {
    let time = now();
    Date.now = () => time;
    const peers = events.getPresencePeers();
    const ctx = { provider: { document: "notes" } as any, connection: {} as any };
    const message = new DocMessage("notes", { type: "sync-done" });
    teleportalEventClient.emit("teleportal-provider:sent-message", { ...ctx, message });
    const docs = events.getDocuments();
    const generation = events.getMessageGeneration();
    teleportalEventClient.emit("teleportal-provider:received-message", {
      ...ctx,
      message: new AckMessage({ type: "ack", messageId: message.id }),
    } as any);
    expect(events.getMessageGeneration()).toBeGreaterThan(generation);
    expect(events.getDocuments()).toBe(docs);
    expect(events.getPresencePeers()).toBe(peers);
    const acked = events.getMessageGeneration();
    teleportalEventClient.emit("teleportal-provider:disconnected", ctx);
    expect(events.getMessageGeneration()).toBe(acked);
    expect(events.getStatistics().messageRate).toBe(0.1);
    time += 10000;
    expect(events.getStatistics().messageRate).toBe(0);
  } finally {
    Date.now = now;
    events.destroy();
  }
});

it("decrypts a shared awareness packet with the owner’s key even when notified last", async () => {
  const events = new EventManager(new SettingsManager());
  try {
    const owner = { document: "notes", encryptionKey: await generateEncryptionKey() };
    const other = { document: "other", encryptionKey: await generateEncryptionKey() };
    // One client (7), clock 1, two-byte JSON state: {}.
    const update = await encryptUpdate(owner.encryptionKey, new Uint8Array([1, 7, 1, 2, 123, 125]));
    const message = new AwarenessMessage(
      "notes",
      { type: "awareness-update", update: update as any },
      {},
      true,
    );
    const connection = {};
    for (const provider of [other, owner]) {
      teleportalEventClient.emit("teleportal-provider:received-message", {
        provider,
        connection,
        message,
      } as any);
    }
    await events["pendingAwareness"];
    expect(events.getMessages()[0].awarenessChanges).toMatchObject([
      { clientID: 7, kind: "initial" },
    ]);
  } finally {
    events.destroy();
  }
});

it("uses the matching provider on fan-out and pairs identical wire IDs per connection", () => {
  const events = new EventManager(new SettingsManager());
  const owner = { document: "notes", encryptionKey: {} };
  const other = { document: "other", encryptionKey: {} };
  const connections = [{}, {}];
  const message = new DocMessage("notes", { type: "sync-done" });
  try {
    for (const connection of connections) {
      for (const provider of [other, owner]) {
        teleportalEventClient.emit("teleportal-provider:received-message", {
          provider,
          connection,
          message,
        } as any);
      }
    }
    for (const connection of connections) {
      teleportalEventClient.emit("teleportal-provider:sent-message", {
        connection,
        provider: owner,
        message: new AckMessage({ type: "ack", messageId: message.id }),
      } as any);
    }
    expect(events.getMessages()).toHaveLength(2);
    for (const entry of events.getMessages()) {
      expect(entry.provider).toBe(owner as any);
      expect(entry.ackedBy).toBeDefined();
    }
    expect(events.getDocuments()[0].messageCount).toBe(2);
  } finally {
    events.destroy();
  }
});

it("keeps repeated handshakes distinct without counting shared provider fan-out", () => {
  const events = new EventManager(new SettingsManager());
  const ctx = { provider: { document: "notes" } as any, connection: {} as any };
  const receive = () => {
    const message = new DocMessage("notes", { type: "sync-done" });
    for (let i = 0; i < 2; i++) {
      teleportalEventClient.emit("teleportal-provider:received-message", {
        ...ctx,
        message,
      } as any);
    }
    teleportalEventClient.emit("teleportal-provider:sent-message", {
      ...ctx,
      message: new AckMessage({ type: "ack", messageId: message.id }),
    });
  };
  try {
    receive();
    const first = events.getMessages()[0];
    expect(first.ackedBy).toBeDefined();
    teleportalEventClient.emit("teleportal-provider:disconnected", ctx);
    receive();
    expect(events.getMessages()).toHaveLength(2);
    expect(events.getMessages()[0]).toBe(first);
    expect(events.getMessages()[1].ackedBy).toBeDefined();
    expect(events.getDocuments()[0].syncPhase).toBe("synced");
  } finally {
    events.destroy();
  }
});

/** Number of listeners currently attached to a manager's private Set. */
function listenerCount(manager: unknown): number {
  return (manager as { listeners: Set<unknown> }).listeners.size;
}

describe("EventManager lifecycle", () => {
  it("unsubscribes from the SettingsManager on destroy (no listener leak)", () => {
    const settings = new SettingsManager();
    const before = listenerCount(settings);

    const events = new EventManager(settings);
    // Constructing the EventManager subscribes to settings changes.
    expect(listenerCount(settings)).toBe(before + 1);

    events.destroy();
    // destroy() must remove that subscription, or the destroyed manager keeps
    // reacting to settings changes forever (retained via the closure).
    expect(listenerCount(settings)).toBe(before);
  });

  it("stops reacting to settings changes after destroy", () => {
    const settings = new SettingsManager();
    const events = new EventManager(settings);
    events.destroy();

    // A destroyed EventManager should not touch its state when settings change.
    let threw = false;
    try {
      settings.updateMessageLimit(1);
    } catch {
      threw = true;
    }
    expect(threw).toBe(false);
    // The generation must not advance for a destroyed manager.
    expect(events.getGeneration()).toBe(0);
  });
});
