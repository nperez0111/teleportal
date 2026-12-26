import { mergeUpdatesV2, parseUpdateMeta, parseUpdateMetaV2 } from "../y-updates";
import { describe, expect, it } from "bun:test";
import * as Y from "@y/y";
import { generateEncryptionKey } from "teleportal/encryption-key";
import {
  stripContent,
  restoreContent,
  encodeSidecar,
  decodeSidecar,
  encryptUpdateContent,
  decryptUpdateContent,
  buildSidecarIndex,
  buildSidecarIndexFromUpdateMeta,
  sidecarOverlapsDiff,
  type ContentEntry,
  type Sidecar,
} from "./content-cipher";

function makeDoc(fn: (doc: Y.Doc) => void): Y.Doc {
  const doc = new Y.Doc();
  fn(doc);
  return doc;
}

function getV1Update(doc: Y.Doc): Uint8Array {
  return Y.encodeStateAsUpdate(doc);
}

function applyAndReadV1(update: Uint8Array, reader: (doc: Y.Doc) => unknown): unknown {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, update);
  return reader(doc);
}

type ServerItem = {
  type: string;
  length?: number;
  str?: string;
  values?: unknown[];
  key?: string;
  value?: unknown;
  childType?: string;
  children?: ServerTypeView;
};

type ServerTypeView = {
  mapKeys?: Record<string, ServerItem>;
  items?: ServerItem[];
};

function inspectServerType(type: Y.Node): ServerTypeView {
  const result: ServerTypeView = {};

  // Map entries (parentSub keyed items)
  const map = (type as any)._map as Map<string, any> | undefined;
  if (map && map.size > 0) {
    result.mapKeys = {};
    for (const [k, item] of map) {
      if (item.content) {
        result.mapKeys[k] = describeContent(item.content);
      }
    }
  }

  // List items
  let item = (type as any)._start;
  if (item) {
    result.items = [];
    while (item) {
      if (item.content) {
        const desc = describeContent(item.content);
        if (desc.childType && item.content.type) {
          desc.children = inspectServerType(item.content.type);
        }
        result.items.push(desc);
      }
      item = item.right;
    }
  }

  return result;
}

function describeContent(content: any): ServerItem {
  const typeName = content.constructor.name as string;
  const item: ServerItem = { type: typeName.replace("Content", "") };

  if (content.str !== undefined) item.str = content.str;
  if (content.arr !== undefined) item.values = content.arr;
  if (content.len !== undefined && typeName === "ContentDeleted") item.length = content.len;
  if (content.key !== undefined) item.key = content.key;
  if (content.value !== undefined) item.value = content.value;
  if (content.type) item.childType = content.type.constructor.name;
  if (content.embed) item.value = content.embed;

  return item;
}

function serverView(doc: Y.Doc): Record<string, ServerTypeView> {
  const { update: stripped } = stripContent(getV1Update(doc), 1);
  const serverDoc = new Y.Doc();
  Y.applyUpdateV2(serverDoc, stripped);

  const view: Record<string, ServerTypeView> = {};
  for (const [key, type] of serverDoc.share) {
    view[key] = inspectServerType(type);
  }
  return view;
}

function textNode(value: string) {
  const node = new Y.Node();
  node.insert(0, value);
  return node;
}

describe("content-cipher", () => {
  describe("stripContent / restoreContent round-trip", () => {
    it("round-trips a simple text insert", () => {
      const doc = makeDoc((d) => d.get("t").insert(0, "Hello World"));
      const original = getV1Update(doc);

      const { update: stripped, sidecar } = stripContent(original, 1);
      expect(sidecar.entries.length).toBe(1);
      expect(sidecar.entries[0].contentRef).toBe(4); // ContentString

      // Structure update doesn't contain original content
      const strippedStr = Buffer.from(stripped).toString("utf-8");
      expect(strippedStr).not.toContain("Hello World");

      // Restoring produces the original update
      const restored = restoreContent(stripped, sidecar, 1);
      const restoredText = applyAndReadV1(restored, (d) => d.get("t").toString());
      expect(restoredText).toBe("Hello World");
    });

    it("round-trips ContentAny (map values)", () => {
      const doc = makeDoc((d) => {
        const map = d.get("m");
        map.setAttr("name", "Alice");
        map.setAttr("age", 30);
        map.setAttr("active", true);
      });
      const original = getV1Update(doc);

      const { update: stripped, sidecar } = stripContent(original, 1);
      expect(sidecar.entries.length).toBeGreaterThan(0);

      const restored = restoreContent(stripped, sidecar, 1);
      const result = applyAndReadV1(restored, (d) => {
        const map = d.get("m");
        return {
          name: map.getAttr("name"),
          age: map.getAttr("age"),
          active: map.getAttr("active"),
        };
      });
      expect(result).toEqual({ name: "Alice", age: 30, active: true });
    });

    it("round-trips ContentFormat (text formatting)", () => {
      const doc = makeDoc((d) => {
        const text = d.get("t");
        text.insert(0, "Hello World");
        text.format(0, 5, { bold: true });
      });
      const original = getV1Update(doc);

      const { update: stripped, sidecar } = stripContent(original, 1);
      const formatEntries = sidecar.entries.filter((e) => e.contentRef === 6);
      expect(formatEntries.length).toBeGreaterThan(0);

      const restored = restoreContent(stripped, sidecar, 1);
      const doc2 = new Y.Doc();
      Y.applyUpdate(doc2, restored);
      const delta = doc2.get("t").toDelta().toJSON().children;
      expect(delta).toEqual([
        { type: "insert", insert: "Hello", format: { bold: true } },
        { type: "insert", insert: " World" },
      ]);
    });

    it("round-trips ContentEmbed", () => {
      const doc = makeDoc((d) => {
        // V1 ContentEmbed (ref 5); v14 inserts objects as ContentAny (ref 8).
        const json = new TextEncoder().encode(
          JSON.stringify({ image: "https://example.com/img.png" }),
        );
        Y.applyUpdate(d, Uint8Array.of(1, 1, 2, 0, 5, 1, 1, 116, json.length, ...json, 0));
      });
      const original = getV1Update(doc);

      const { update: stripped, sidecar } = stripContent(original, 1);
      const embedEntries = sidecar.entries.filter((e) => e.contentRef === 5);
      expect(embedEntries.length).toBe(1);

      const restored = restoreContent(stripped, sidecar, 1);
      const doc2 = new Y.Doc();
      Y.applyUpdate(doc2, restored);
      const delta = doc2.get("t").toDelta().toJSON().children;
      expect(delta).toEqual([
        { type: "insert", insert: [{ image: "https://example.com/img.png" }] },
      ]);
    });

    it("round-trips ContentType (nested shared types)", () => {
      const doc = makeDoc((d) => {
        const arr = d.get("a");
        const nestedMap = new Y.Node();
        arr.insert(0, [nestedMap]);
        nestedMap.setAttr("key", "value");
      });
      const original = getV1Update(doc);

      const { update: stripped, sidecar } = stripContent(original, 1);
      const restored = restoreContent(stripped, sidecar, 1);
      const result = applyAndReadV1(restored, (d) => {
        const arr = d.get("a");
        return (arr.get(0) as Y.Node).getAttr("key");
      });
      expect(result).toBe("value");
    });

    it("round-trips ContentDeleted (tombstones)", () => {
      const doc = makeDoc((d) => {
        const text = d.get("t");
        text.insert(0, "Hello World");
        text.delete(5, 6);
      });
      const original = getV1Update(doc);

      const { update: stripped, sidecar } = stripContent(original, 1);
      const restored = restoreContent(stripped, sidecar, 1);
      const restoredText = applyAndReadV1(restored, (d) => d.get("t").toString());
      expect(restoredText).toBe("Hello");
    });

    it("round-trips array values (ContentAny with multiple items)", () => {
      const doc = makeDoc((d) => {
        d.get("a").insert(0, ["item1", "item2", 42, true, null]);
      });
      const original = getV1Update(doc);

      const { update: stripped, sidecar } = stripContent(original, 1);
      const restored = restoreContent(stripped, sidecar, 1);
      const result = applyAndReadV1(restored, (d) => d.get("a").toArray());
      expect(result).toEqual(["item1", "item2", 42, true, null]);
    });

    it("round-trips a complex document with multiple types", () => {
      const doc = makeDoc((d) => {
        d.get("title").insert(0, "My Document");
        d.get("body").insert(0, "Some content here");
        d.get("body").format(5, 7, { italic: true });
        d.get("meta").setAttr("author", "Alice");
        d.get("meta").setAttr("version", 2);
        d.get("tags").insert(0, ["draft", "important"]);
      });
      const original = getV1Update(doc);

      const { update: stripped, sidecar } = stripContent(original, 1);
      expect(sidecar.entries.length).toBeGreaterThan(0);

      const restored = restoreContent(stripped, sidecar, 1);
      const doc2 = new Y.Doc();
      Y.applyUpdate(doc2, restored);

      expect(doc2.get("title").toString()).toBe("My Document");
      expect(doc2.get("body").toString()).toBe("Some content here");
      expect(doc2.get("meta").getAttr("author")).toBe("Alice");
      expect(doc2.get("meta").getAttr("version")).toBe(2);
      expect(doc2.get("tags").toArray()).toEqual(["draft", "important"]);
    });
  });

  describe("structure update validity", () => {
    it("produces a valid V2 Y.js update that can be applied", () => {
      const doc = makeDoc((d) => d.get("t").insert(0, "Secret text"));
      const { update: stripped } = stripContent(getV1Update(doc), 1);

      const doc2 = new Y.Doc();
      expect(() => Y.applyUpdateV2(doc2, stripped)).not.toThrow();
    });

    it("structure updates can be merged by Y.js (V2)", () => {
      const doc1 = makeDoc((d) => d.get("t").insert(0, "Hello"));
      const doc2 = makeDoc((d) => d.get("t").insert(0, "World"));

      const { update: s1 } = stripContent(getV1Update(doc1), 1);
      const { update: s2 } = stripContent(getV1Update(doc2), 1);

      expect(() => mergeUpdatesV2([s1, s2])).not.toThrow();
    });

    it("state vectors work correctly with structure updates", () => {
      const doc = makeDoc((d) => d.get("t").insert(0, "Hello"));
      const { update: stripped } = stripContent(getV1Update(doc), 1);

      const doc2 = new Y.Doc();
      Y.applyUpdateV2(doc2, stripped);

      const sv = Y.encodeStateVector(doc2);
      expect(sv.length).toBeGreaterThan(0);

      const originalDoc = new Y.Doc();
      Y.applyUpdate(originalDoc, getV1Update(doc));
      const originalSv = Y.encodeStateVector(originalDoc);
      expect(sv).toEqual(originalSv);
    });
  });

  describe("sidecar encoding", () => {
    it("round-trips sidecar entries", () => {
      const entries: ContentEntry[] = [
        { clientId: 123, clock: 0, contentRef: 4, data: new Uint8Array([1, 2, 3]), itemLength: 3 },
        {
          clientId: 456,
          clock: 5,
          contentRef: 8,
          data: new Uint8Array([4, 5, 6, 7]),
          itemLength: 2,
        },
      ];
      const sidecar: Sidecar = { entries, dictionary: new Map() };
      const encoded = encodeSidecar(sidecar);
      const decoded = decodeSidecar(encoded);
      expect(decoded.entries).toEqual(entries);
      expect(decoded.dictionary.size).toBe(0);
    });

    it("round-trips sidecar entries with dictionary", () => {
      const entries: ContentEntry[] = [
        { clientId: 123, clock: 0, contentRef: 4, data: new Uint8Array([1, 2, 3]), itemLength: 3 },
      ];
      const dictionary: Map<string, string> = new Map([
        ["abc123", "password"],
        ["def456", "secret-key"],
      ]);
      const sidecar: Sidecar = { entries, dictionary };
      const encoded = encodeSidecar(sidecar);
      const decoded = decodeSidecar(encoded);
      expect(decoded.entries).toEqual(entries);
      expect(decoded.dictionary).toEqual(dictionary);
    });

    it("handles empty entries", () => {
      const encoded = encodeSidecar({ entries: [], dictionary: new Map() });
      const decoded = decodeSidecar(encoded);
      expect(decoded.entries).toEqual([]);
    });

    it("rejects invalid version", () => {
      const bad = new Uint8Array([99, 0]); // version 99
      expect(() => decodeSidecar(bad)).toThrow("Unsupported sidecar version");
    });

    it("groups entries by client for compression", () => {
      const sameClient = Array.from({ length: 20 }, (_, i) => ({
        clientId: 42,
        clock: i * 2,
        contentRef: 4,
        data: new Uint8Array([0x41 + i]),
        itemLength: 1,
      }));
      const encoded = encodeSidecar({ entries: sameClient, dictionary: new Map() });
      const decoded = decodeSidecar(encoded);
      expect(decoded.entries).toEqual(sameClient);

      // Verify compression: 20 entries with same client and ref should be much
      // smaller than 20 × (clientId + clock + ref) in naive encoding
      // Naive overhead per entry: ~5B (clientId) + ~1B (clock) + 1B (ref) + 2B (data) = ~9B
      // Compact should use delta-encoded clocks and RLE refs
      expect(encoded.length).toBeLessThan(20 * 9 + 10);
    });

    it("handles multiple client groups", () => {
      const entries: ContentEntry[] = [
        { clientId: 100, clock: 0, contentRef: 4, data: new Uint8Array([1]), itemLength: 1 },
        { clientId: 100, clock: 5, contentRef: 4, data: new Uint8Array([2]), itemLength: 1 },
        { clientId: 200, clock: 0, contentRef: 8, data: new Uint8Array([3, 4]), itemLength: 1 },
        { clientId: 200, clock: 1, contentRef: 8, data: new Uint8Array([5, 6]), itemLength: 1 },
        { clientId: 200, clock: 2, contentRef: 6, data: new Uint8Array([7]), itemLength: 1 },
      ];
      const decoded = decodeSidecar(encodeSidecar({ entries, dictionary: new Map() }));
      expect(decoded.entries).toEqual(entries);
    });
  });

  describe("encrypted API (with CryptoKey)", () => {
    it("encrypts and decrypts a V1 update", async () => {
      const key = await generateEncryptionKey();
      const doc = makeDoc((d) => d.get("t").insert(0, "Secret message"));
      const original = getV1Update(doc);

      const encrypted = await encryptUpdateContent(key, original, 1);

      // Structure update doesn't contain the secret
      const strippedStr = Buffer.from(encrypted.structureUpdate).toString("utf-8");
      expect(strippedStr).not.toContain("Secret message");

      // Decryption restores the original content
      const decrypted = await decryptUpdateContent(key, encrypted, 1);
      const restoredText = applyAndReadV1(decrypted, (d) => d.get("t").toString());
      expect(restoredText).toBe("Secret message");
    });

    it("encrypts V2 input and decrypts to V2 output", async () => {
      const key = await generateEncryptionKey();
      const doc = makeDoc((d) => d.get("t").insert(0, "V2 test"));
      const originalV2 = Y.encodeStateAsUpdateV2(doc);

      const encrypted = await encryptUpdateContent(key, originalV2, 2);
      const decryptedV2 = await decryptUpdateContent(key, encrypted, 2);

      const doc2 = new Y.Doc();
      Y.applyUpdateV2(doc2, decryptedV2);
      expect(doc2.get("t").toString()).toBe("V2 test");
    });

    it("fails decryption with wrong key", async () => {
      const key1 = await generateEncryptionKey();
      const key2 = await generateEncryptionKey();
      const doc = makeDoc((d) => d.get("t").insert(0, "Secret"));
      const original = getV1Update(doc);

      const encrypted = await encryptUpdateContent(key1, original, 1);
      await expect(decryptUpdateContent(key2, encrypted, 1)).rejects.toThrow();
    });
  });

  describe("content is not leaked in structure update", () => {
    it("text content is replaced with null bytes", () => {
      const secretText = "This is a very secret message that must not leak";
      const doc = makeDoc((d) => d.get("t").insert(0, secretText));
      const { update: stripped } = stripContent(getV1Update(doc), 1);

      const strippedHex = Buffer.from(stripped).toString("hex");
      const secretHex = Buffer.from(secretText).toString("hex");
      expect(strippedHex).not.toContain(secretHex);

      // Also check the raw bytes don't contain any recognizable substring
      const strippedStr = Buffer.from(stripped).toString("utf-8");
      expect(strippedStr).not.toContain("secret");
      expect(strippedStr).not.toContain("message");
      expect(strippedStr).not.toContain("leak");
    });

    it("map values are not present in structure update", () => {
      const doc = makeDoc((d) => {
        d.get("m").setAttr("password", "hunter2");
        d.get("m").setAttr("ssn", "123-45-6789");
      });
      const { update: stripped } = stripContent(getV1Update(doc), 1);
      const strippedStr = Buffer.from(stripped).toString("utf-8");
      expect(strippedStr).not.toContain("hunter2");
      expect(strippedStr).not.toContain("123-45-6789");
    });

    it("embed content is not present in structure update", () => {
      const doc = makeDoc((d) => {
        d.get("t").insert(0, [{ secret: "classified-url" }]);
      });
      const { update: stripped } = stripContent(getV1Update(doc), 1);
      const strippedStr = Buffer.from(stripped).toString("utf-8");
      expect(strippedStr).not.toContain("classified-url");
    });
  });

  describe("metadata strings are not leaked in structure update", () => {
    it("map keys (parentSub) are replaced with opaque tokens", () => {
      const doc = makeDoc((d) => {
        d.get("m").setAttr("password", "hunter2");
        d.get("m").setAttr("ssn", "123-45-6789");
      });
      const { update: stripped, sidecar } = stripContent(getV1Update(doc), 1);
      const strippedStr = Buffer.from(stripped).toString("utf-8");
      expect(strippedStr).not.toContain("password");
      expect(strippedStr).not.toContain("ssn");
      expect([...sidecar.dictionary.values()]).toContain("password");
      expect([...sidecar.dictionary.values()]).toContain("ssn");
    });

    it("root type keys are replaced with opaque tokens", () => {
      const doc = makeDoc((d) => {
        d.get("patient-records").insert(0, "sensitive");
        d.get("medical-history").setAttr("key", "value");
      });
      const { update: stripped, sidecar } = stripContent(getV1Update(doc), 1);
      const strippedStr = Buffer.from(stripped).toString("utf-8");
      expect(strippedStr).not.toContain("patient-records");
      expect(strippedStr).not.toContain("medical-history");
      expect([...sidecar.dictionary.values()]).toContain("patient-records");
      expect([...sidecar.dictionary.values()]).toContain("medical-history");
    });

    it("XML element tag names are replaced with opaque tokens", () => {
      const doc = new Y.Doc();
      const frag = doc.get("xml");
      const el = new Y.Node("secret-component");
      frag.insert(0, [el]);
      const { update: stripped, sidecar } = stripContent(getV1Update(doc), 1);
      const strippedStr = Buffer.from(stripped).toString("utf-8");
      expect(strippedStr).not.toContain("secret-component");
      expect([...sidecar.dictionary.values()]).toContain("secret-component");
    });

    it("XML attribute names are replaced with opaque tokens", () => {
      const doc = new Y.Doc();
      const frag = doc.get("xml");
      const el = new Y.Node("div");
      frag.insert(0, [el]);
      el.setAttr("data-secret-attr", "value123");
      const { update: stripped, sidecar } = stripContent(getV1Update(doc), 1);
      const strippedStr = Buffer.from(stripped).toString("utf-8");
      expect(strippedStr).not.toContain("data-secret-attr");
      expect(strippedStr).not.toContain("value123");
      expect([...sidecar.dictionary.values()]).toContain("data-secret-attr");
    });

    it("tokens are deterministic across separate stripContent calls", () => {
      const doc1 = makeDoc((d) => d.get("m").setAttr("password", "abc"));
      const doc2 = makeDoc((d) => d.get("m").setAttr("password", "xyz"));
      const { sidecar: s1 } = stripContent(getV1Update(doc1), 1);
      const { sidecar: s2 } = stripContent(getV1Update(doc2), 1);
      const token1 = [...s1.dictionary.entries()].find(([, v]) => v === "password")?.[0];
      const token2 = [...s2.dictionary.entries()].find(([, v]) => v === "password")?.[0];
      expect(token1).toBeDefined();
      expect(token1).toBe(token2);
    });

    it("server sees only opaque structure: text with formatting", () => {
      const doc = new Y.Doc();
      doc.get("patient-notes").insert(0, "Diagnosis: severe");
      doc.get("patient-notes").format(0, 9, { bold: true });
      expect(serverView(doc)).toMatchSnapshot();
    });

    it("server sees only opaque structure: map with keys", () => {
      const doc = new Y.Doc();
      const meta = doc.get("patient-record");
      meta.setAttr("ssn", "123-45-6789");
      meta.setAttr("name", "John Doe");
      meta.setAttr("age", 42);
      meta.setAttr("medications", ["aspirin", "metformin"]);
      expect(serverView(doc)).toMatchSnapshot();
    });

    it("server sees only opaque structure: nested map", () => {
      const doc = new Y.Doc();
      const meta = doc.get("settings");
      const nested = new Y.Node();
      meta.setAttr("theme", nested);
      nested.setAttr("primary-color", "#ff0000");
      nested.setAttr("font-size", 14);
      expect(serverView(doc)).toMatchSnapshot();
    });

    it("server sees only opaque structure: array", () => {
      const doc = new Y.Doc();
      doc.get("diagnosis-codes").insert(0, ["ICD-10-A01", "ICD-10-B02", true, 42, null]);
      expect(serverView(doc)).toMatchSnapshot();
    });

    it("server sees only opaque structure: array with nested shared type", () => {
      const doc = new Y.Doc();
      const sections = doc.get("sections");
      sections.insert(0, [textNode("Section content")]);
      expect(serverView(doc)).toMatchSnapshot();
    });

    it("server sees only opaque structure: xml with elements and attributes", () => {
      const doc = new Y.Doc();
      const xml = doc.get("clinical-form");
      const div = new Y.Node("patient-info-panel");
      xml.insert(0, [div]);
      div.setAttr("data-patient-id", "P-12345");
      div.setAttr("class", "confidential");
      const span = new Y.Node("diagnosis-field");
      div.insert(0, [span]);
      span.insert(0, [textNode("Cancer stage IV")]);
      expect(serverView(doc)).toMatchSnapshot();
    });

    it("server sees only opaque structure: embed", () => {
      const doc = new Y.Doc();
      doc.get("notes").insert(0, "See image:");
      doc.get("notes").insert(10, [{ image: "https://scans.hospital.com/mri-123.png" }]);
      expect(serverView(doc)).toMatchSnapshot();
    });

    it("server sees only opaque structure: comprehensive document", () => {
      const doc = new Y.Doc();

      // Text with formatting and embeds
      const text = doc.get("patient-notes");
      text.insert(0, "Diagnosis: severe condition");
      text.format(0, 9, { bold: true });
      text.insert(27, [{ image: "https://scans.hospital.com/mri-123.png" }]);

      // Map with sensitive keys
      const meta = doc.get("patient-record");
      meta.setAttr("ssn", "123-45-6789");
      meta.setAttr("name", "John Doe");
      meta.setAttr("age", 42);
      meta.setAttr("medications", ["aspirin", "metformin"]);

      // Nested map
      const nested = new Y.Node();
      meta.setAttr("address", nested);
      nested.setAttr("street", "123 Main St");
      nested.setAttr("city", "Springfield");

      // Array
      doc.get("diagnosis-codes").insert(0, ["ICD-10-A01", "ICD-10-B02", true, 42, null]);

      // Nested shared type in array
      const sections = doc.get("sections");
      sections.insert(0, [textNode("Section content")]);

      // XML with sensitive tag/attr names
      const xml = doc.get("clinical-form");
      const div = new Y.Node("patient-info-panel");
      xml.insert(0, [div]);
      div.setAttr("data-patient-id", "P-12345");
      div.setAttr("class", "confidential");
      const span = new Y.Node("diagnosis-field");
      div.insert(0, [span]);
      span.insert(0, [textNode("Cancer stage IV")]);

      expect(serverView(doc)).toMatchSnapshot();
    });
  });

  describe("CRDT metadata preservation", () => {
    it("preserves client IDs and clocks across strip/restore", () => {
      const doc = makeDoc((d) => d.get("t").insert(0, "Test"));
      const original = getV1Update(doc);

      const { update: stripped, sidecar } = stripContent(original, 1);
      const restored = restoreContent(stripped, sidecar, 1);

      // Both should produce the same state vectors
      const doc1 = new Y.Doc();
      Y.applyUpdate(doc1, original);
      const doc2 = new Y.Doc();
      Y.applyUpdate(doc2, restored);

      expect(Y.encodeStateVector(doc1)).toEqual(Y.encodeStateVector(doc2));
    });

    it("preserves delete sets", () => {
      const doc = makeDoc((d) => {
        const text = d.get("t");
        text.insert(0, "Hello World");
        text.delete(0, 5);
      });
      const original = getV1Update(doc);

      const { update: stripped, sidecar } = stripContent(original, 1);
      const restored = restoreContent(stripped, sidecar, 1);

      const doc1 = new Y.Doc();
      Y.applyUpdate(doc1, original);
      const doc2 = new Y.Doc();
      Y.applyUpdate(doc2, restored);

      expect(doc1.get("t").toString()).toBe(doc2.get("t").toString());
      expect(Y.encodeStateVector(doc1)).toEqual(Y.encodeStateVector(doc2));
    });

    it("structure updates from different clients can sync", () => {
      const doc1 = makeDoc((d) => d.get("t").insert(0, "Hello"));
      const doc2 = makeDoc((d) => d.get("t").insert(0, "World"));

      const { update: s1 } = stripContent(getV1Update(doc1), 1);
      const { update: s2 } = stripContent(getV1Update(doc2), 1);

      const merged = mergeUpdatesV2([s1, s2]);

      const serverDoc = new Y.Doc();
      expect(() => Y.applyUpdateV2(serverDoc, merged)).not.toThrow();
    });
  });

  describe("incremental updates", () => {
    it("handles incremental updates (not full state)", () => {
      const doc = new Y.Doc();
      doc.get("t").insert(0, "Hello");

      const fullUpdate = Y.encodeStateAsUpdate(doc);
      const sv = Y.encodeStateVector(doc);

      doc.get("t").insert(5, " World");
      const incrementalUpdate = Y.encodeStateAsUpdate(doc, sv);

      const { update: stripped, sidecar } = stripContent(incrementalUpdate, 1);
      expect(sidecar.entries.length).toBe(1);
      expect(sidecar.entries[0].contentRef).toBe(4);

      const restored = restoreContent(stripped, sidecar, 1);

      // Apply full state first (same doc, same client IDs), then incremental
      const doc2 = new Y.Doc();
      Y.applyUpdate(doc2, fullUpdate);
      Y.applyUpdate(doc2, restored);
      expect(doc2.get("t").toString()).toBe("Hello World");
    });
  });

  describe("unicode content", () => {
    it("handles multi-byte UTF-8 characters", () => {
      const doc = makeDoc((d) => d.get("t").insert(0, "Hello 🌍 World 日本語"));
      const original = getV1Update(doc);

      const { update: stripped, sidecar } = stripContent(original, 1);
      const restored = restoreContent(stripped, sidecar, 1);
      const restoredText = applyAndReadV1(restored, (d) => d.get("t").toString());
      expect(restoredText).toBe("Hello 🌍 World 日本語");
    });
  });

  describe("byte-for-byte round-trip fidelity", () => {
    function expectByteExact(label: string, original: Uint8Array) {
      const { update: stripped, sidecar } = stripContent(original, 1);
      const restored = restoreContent(stripped, sidecar, 1);
      expect(Buffer.from(restored).equals(Buffer.from(original))).toBe(true);
    }

    // ── YText operations ─────────────────────────────────────────────────

    it("byte-exact: simple text insert", () => {
      const doc = makeDoc((d) => d.get("t").insert(0, "Hello World"));
      expectByteExact("simple text", getV1Update(doc));
    });

    it("byte-exact: text insert at multiple positions", () => {
      const doc = new Y.Doc();
      doc.get("t").insert(0, "AC");
      doc.get("t").insert(1, "B");
      expectByteExact("multi-position insert", getV1Update(doc));
    });

    it("byte-exact: text delete in the middle", () => {
      const doc = new Y.Doc();
      doc.get("t").insert(0, "Hello World");
      doc.get("t").delete(5, 1);
      expectByteExact("text delete middle", getV1Update(doc));
    });

    it("byte-exact: text delete at start", () => {
      const doc = new Y.Doc();
      doc.get("t").insert(0, "Hello World");
      doc.get("t").delete(0, 5);
      expectByteExact("text delete start", getV1Update(doc));
    });

    it("byte-exact: text delete at end", () => {
      const doc = new Y.Doc();
      doc.get("t").insert(0, "Hello World");
      doc.get("t").delete(5, 6);
      expectByteExact("text delete end", getV1Update(doc));
    });

    it("byte-exact: text replace (delete + insert)", () => {
      const doc = new Y.Doc();
      doc.get("t").insert(0, "Hello World");
      doc.get("t").delete(0, 5);
      doc.get("t").insert(0, "Goodbye");
      expectByteExact("text replace", getV1Update(doc));
    });

    it("byte-exact: bold formatting", () => {
      const doc = new Y.Doc();
      doc.get("t").insert(0, "Hello World");
      doc.get("t").format(0, 5, { bold: true });
      expectByteExact("bold format", getV1Update(doc));
    });

    it("byte-exact: multiple formatting attributes", () => {
      const doc = new Y.Doc();
      doc.get("t").insert(0, "Hello World");
      doc.get("t").format(0, 5, { bold: true, color: "#ff0000" });
      doc.get("t").format(6, 5, { italic: true });
      expectByteExact("multi-format", getV1Update(doc));
    });

    it("byte-exact: formatting removed (null value)", () => {
      const doc = new Y.Doc();
      doc.get("t").insert(0, "Hello");
      doc.get("t").format(0, 5, { bold: true });
      doc.get("t").format(0, 5, { bold: null });
      expectByteExact("format removed", getV1Update(doc));
    });

    it("byte-exact: embed in text", () => {
      const doc = new Y.Doc();
      doc.get("t").insert(0, "before");
      doc.get("t").insert(6, [{ image: "https://example.com/cat.png", width: 200 }]);
      doc.get("t").insert(7, "after");
      expectByteExact("embed", getV1Update(doc));
    });

    it("byte-exact: unicode text (emoji + CJK + RTL)", () => {
      const doc = makeDoc((d) => d.get("t").insert(0, "Hello 🌍🎉 World 日本語 مرحبا"));
      expectByteExact("unicode", getV1Update(doc));
    });

    it("byte-exact: surrogate pairs", () => {
      const doc = makeDoc((d) => d.get("t").insert(0, "𝕳𝖊𝖑𝖑𝖔 𝖂𝖔𝖗𝖑𝖉"));
      expectByteExact("surrogate pairs", getV1Update(doc));
    });

    // ── YMap operations ──────────────────────────────────────────────────

    it("byte-exact: map with string values", () => {
      const doc = makeDoc((d) => {
        d.get("m").setAttr("key1", "value1");
        d.get("m").setAttr("key2", "value2");
      });
      expectByteExact("map strings", getV1Update(doc));
    });

    it("byte-exact: map with mixed value types", () => {
      const doc = makeDoc((d) => {
        const m = d.get("m");
        m.setAttr("str", "hello");
        m.setAttr("num", 42);
        m.setAttr("float", 3.14);
        m.setAttr("bool", true);
        m.setAttr("null", null);
        m.setAttr("arr", [1, 2, 3]);
        m.setAttr("obj", { nested: true });
      });
      expectByteExact("map mixed types", getV1Update(doc));
    });

    it("byte-exact: map value replacement", () => {
      const doc = new Y.Doc();
      doc.get("m").setAttr("key", "original");
      doc.get("m").setAttr("key", "replaced");
      expectByteExact("map replace", getV1Update(doc));
    });

    it("byte-exact: map value deletion", () => {
      const doc = new Y.Doc();
      doc.get("m").setAttr("keep", "yes");
      doc.get("m").setAttr("remove", "bye");
      doc.get("m").deleteAttr("remove");
      expectByteExact("map delete", getV1Update(doc));
    });

    it("byte-exact: map with nested YMap", () => {
      const doc = new Y.Doc();
      const outer = doc.get("m");
      const inner = new Y.Node();
      outer.setAttr("nested", inner);
      inner.setAttr("deep", "value");
      expectByteExact("nested map", getV1Update(doc));
    });

    // ── YArray operations ────────────────────────────────────────────────

    it("byte-exact: array of primitives", () => {
      const doc = makeDoc((d) => {
        d.get("a").insert(0, [1, "two", true, null, 3.14]);
      });
      expectByteExact("array primitives", getV1Update(doc));
    });

    it("byte-exact: array splice (insert in middle)", () => {
      const doc = new Y.Doc();
      doc.get("a").insert(0, ["a", "c"]);
      doc.get("a").insert(1, ["b"]);
      expectByteExact("array splice", getV1Update(doc));
    });

    it("byte-exact: array delete", () => {
      const doc = new Y.Doc();
      doc.get("a").insert(0, ["a", "b", "c", "d"]);
      doc.get("a").delete(1, 2);
      expectByteExact("array delete", getV1Update(doc));
    });

    it("byte-exact: array with nested YText", () => {
      const doc = new Y.Doc();
      const text = textNode("inner text");
      doc.get("a").insert(0, [text]);
      expectByteExact("array nested YText", getV1Update(doc));
    });

    it("byte-exact: array with nested YArray", () => {
      const doc = new Y.Doc();
      const inner = new Y.Node();
      doc.get("a").insert(0, [inner]);
      inner.insert(0, [1, 2, 3]);
      expectByteExact("array nested YArray", getV1Update(doc));
    });

    // ── YXmlFragment / YXmlElement ───────────────────────────────────────

    it("byte-exact: xml fragment with elements", () => {
      const doc = new Y.Doc();
      const frag = doc.get("xml");
      const el = new Y.Node("div");
      frag.insert(0, [el]);
      el.setAttr("class", "container");
      const span = new Y.Node("span");
      el.insert(0, [span]);
      const txt = textNode("hello world");
      span.insert(0, [txt]);
      expectByteExact("xml fragment", getV1Update(doc));
    });

    it("byte-exact: deeply nested xml structure", () => {
      const doc = new Y.Doc();
      const frag = doc.get("xml");

      const root = new Y.Node("html");
      frag.insert(0, [root]);

      const body = new Y.Node("body");
      root.insert(0, [body]);

      const div1 = new Y.Node("div");
      div1.setAttr("id", "main");
      div1.setAttr("class", "content");
      body.insert(0, [div1]);

      const p = new Y.Node("p");
      div1.insert(0, [p]);
      p.insert(0, [textNode("Paragraph text")]);

      const ul = new Y.Node("ul");
      div1.insert(1, [ul]);
      for (const item of ["Item 1", "Item 2", "Item 3"]) {
        const li = new Y.Node("li");
        li.insert(0, [textNode(item)]);
        ul.insert(ul.length, [li]);
      }

      expectByteExact("deep xml", getV1Update(doc));
    });

    it("byte-exact: xml element attribute changes", () => {
      const doc = new Y.Doc();
      const frag = doc.get("xml");
      const el = new Y.Node("div");
      frag.insert(0, [el]);
      el.setAttr("style", "color: red");
      el.setAttr("style", "color: blue");
      el.deleteAttr("style");
      el.setAttr("data-id", "123");
      expectByteExact("xml attrs", getV1Update(doc));
    });

    // ── Multi-type documents ─────────────────────────────────────────────

    it("byte-exact: document with every content type", () => {
      const doc = new Y.Doc();

      // ContentString
      doc.get("text").insert(0, "Hello World");
      // ContentFormat
      doc.get("text").format(0, 5, { bold: true });
      // ContentEmbed
      doc.get("text").insert(11, [{ type: "hr" }]);
      // ContentAny (map values)
      doc.get("meta").setAttr("version", 1);
      doc.get("meta").setAttr("title", "Test");
      // ContentAny (array values)
      doc.get("tags").insert(0, ["a", "b"]);
      // ContentType (nested shared types)
      const nestedMap = new Y.Node();
      doc.get("nested").insert(0, [nestedMap]);
      nestedMap.setAttr("key", "val");
      // ContentDeleted
      doc.get("text").delete(5, 1);

      expectByteExact("all content types", getV1Update(doc));
    });

    // ── Incremental updates ──────────────────────────────────────────────

    it("byte-exact: incremental update after text edit", () => {
      const doc = new Y.Doc();
      doc.get("t").insert(0, "Hello");
      const sv = Y.encodeStateVector(doc);

      doc.get("t").insert(5, " World");
      const inc = Y.encodeStateAsUpdate(doc, sv);
      expectByteExact("incremental text", inc);
    });

    it("byte-exact: incremental update after map change", () => {
      const doc = new Y.Doc();
      doc.get("m").setAttr("a", 1);
      const sv = Y.encodeStateVector(doc);

      doc.get("m").setAttr("b", 2);
      doc.get("m").setAttr("a", 10);
      const inc = Y.encodeStateAsUpdate(doc, sv);
      expectByteExact("incremental map", inc);
    });

    it("byte-exact: incremental update with deletions", () => {
      const doc = new Y.Doc();
      doc.get("t").insert(0, "ABCDEF");
      const sv = Y.encodeStateVector(doc);

      doc.get("t").delete(2, 2); // delete "CD"
      doc.get("t").insert(2, "XY");
      const inc = Y.encodeStateAsUpdate(doc, sv);
      expectByteExact("incremental delete+insert", inc);
    });

    // ── Concurrent edits / multi-client ──────────────────────────────────

    it("byte-exact: merged update from two clients", () => {
      const doc1 = new Y.Doc();
      const doc2 = new Y.Doc();

      doc1.get("t").insert(0, "Hello");
      Y.applyUpdate(doc2, Y.encodeStateAsUpdate(doc1));

      doc1.get("t").insert(5, " from A");
      doc2.get("t").insert(5, " from B");

      // Cross-sync
      Y.applyUpdate(doc1, Y.encodeStateAsUpdate(doc2));
      Y.applyUpdate(doc2, Y.encodeStateAsUpdate(doc1));

      // Both docs converge; take the merged full state
      const merged = Y.encodeStateAsUpdate(doc1);
      expectByteExact("merged two clients", merged);
    });

    it("byte-exact: three-way merge with formatting conflict", () => {
      const docA = new Y.Doc();
      const docB = new Y.Doc();
      const docC = new Y.Doc();

      docA.get("t").insert(0, "Hello World");
      const base = Y.encodeStateAsUpdate(docA);
      Y.applyUpdate(docB, base);
      Y.applyUpdate(docC, base);

      docA.get("t").format(0, 5, { bold: true });
      docB.get("t").format(0, 5, { italic: true });
      docC.get("t").insert(5, "!");

      // Merge all into docA
      Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB));
      Y.applyUpdate(docA, Y.encodeStateAsUpdate(docC));

      const merged = Y.encodeStateAsUpdate(docA);
      expectByteExact("three-way merge", merged);
    });

    // ── Edge cases ───────────────────────────────────────────────────────

    it("byte-exact: empty document", () => {
      const doc = new Y.Doc();
      expectByteExact("empty doc", getV1Update(doc));
    });

    it("byte-exact: document with only deletions (GC structs)", () => {
      const doc = new Y.Doc();
      doc.get("t").insert(0, "temp");
      doc.get("t").delete(0, 4);
      expectByteExact("only deletions", getV1Update(doc));
    });

    it("byte-exact: very long text", () => {
      const longText = "A".repeat(10_000);
      const doc = makeDoc((d) => d.get("t").insert(0, longText));
      expectByteExact("long text", getV1Update(doc));
    });

    it("byte-exact: many small items (character-by-character typing)", () => {
      const doc = new Y.Doc();
      const text = doc.get("t");
      for (let i = 0; i < 100; i++) {
        text.insert(i, String.fromCharCode(65 + (i % 26)));
      }
      expectByteExact("char-by-char", getV1Update(doc));
    });

    it("byte-exact: multiple root-level shared types", () => {
      const doc = new Y.Doc();
      doc.get("text1").insert(0, "First");
      doc.get("text2").insert(0, "Second");
      doc.get("map1").setAttr("a", 1);
      doc.get("map2").setAttr("b", 2);
      doc.get("arr1").insert(0, [1]);
      doc.get("arr2").insert(0, [2]);
      expectByteExact("multiple roots", getV1Update(doc));
    });

    it("byte-exact: subdocument (ContentDoc)", () => {
      const doc = new Y.Doc();
      const subdoc = new Y.Doc({ guid: "subdoc-1" });
      doc.get("docs").setAttr("child", subdoc);
      expectByteExact("subdoc", getV1Update(doc));
    });

    // ── Y.js operation coverage (from yjs test suite) ───────────────────

    it("byte-exact: text applyDelta (insert + retain + delete)", () => {
      const doc = new Y.Doc();
      doc.get("t").insert(0, "Hello World");
      const text = doc.get("t");
      text.applyDelta(text.change.retain(5).delete(1).insert(", ").done());
      expectByteExact("applyDelta", getV1Update(doc));
    });

    it("byte-exact: text applyDelta with formatting", () => {
      const doc = new Y.Doc();
      doc.get("t").insert(0, "Hello World");
      const text = doc.get("t");
      text.applyDelta(
        text.change
          .retain(5, { bold: true })
          .retain(1)
          .insert("Beautiful ", { italic: true })
          .done(),
      );
      expectByteExact("applyDelta with format", getV1Update(doc));
    });

    it("byte-exact: array push and unshift", () => {
      const doc = new Y.Doc();
      const arr = doc.get("a");
      arr.push([1, 2, 3]);
      arr.insert(0, [-1, 0]);
      arr.push([4, 5]);
      expectByteExact("array push/unshift", getV1Update(doc));
    });

    it("byte-exact: map clear (bulk deletion)", () => {
      const doc = new Y.Doc();
      const map = doc.get("m");
      map.setAttr("a", 1);
      map.setAttr("b", 2);
      map.setAttr("c", 3);
      const keys = Array.from(map.attrKeys());
      for (const key of keys) {
        map.deleteAttr(String(key));
      }
      expectByteExact("map clear", getV1Update(doc));
    });

    it("byte-exact: nested YMap with overwritten value", () => {
      const doc = new Y.Doc();
      const outer = doc.get("m");
      const inner1 = new Y.Node();
      outer.setAttr("nested", inner1);
      inner1.setAttr("key", "first");
      // Overwrite the nested type with a new one
      const inner2 = new Y.Node();
      outer.setAttr("nested", inner2);
      inner2.setAttr("key", "second");
      expectByteExact("nested map overwrite", getV1Update(doc));
    });

    it("byte-exact: nested YText in YArray with content", () => {
      const doc = new Y.Doc();
      const arr = doc.get("a");
      const text = new Y.Node();
      arr.push([text]);
      text.insert(0, "Hello");
      text.format(0, 5, { bold: true });
      text.insert(5, [{ type: "divider" }]);
      expectByteExact("nested YText with format+embed", getV1Update(doc));
    });

    it("byte-exact: xml text with formatting", () => {
      const doc = new Y.Doc();
      const frag = doc.get("xml");
      const el = new Y.Node("p");
      frag.insert(0, [el]);
      const xt = textNode("Hello World");
      el.insert(0, [xt]);
      xt.format(0, 5, { bold: true });
      expectByteExact("xml text formatting", getV1Update(doc));
    });

    it("byte-exact: xml element removeAttribute", () => {
      const doc = new Y.Doc();
      const frag = doc.get("xml");
      const el = new Y.Node("div");
      frag.insert(0, [el]);
      el.setAttr("class", "old");
      el.setAttr("id", "keep");
      el.deleteAttr("class");
      expectByteExact("xml removeAttribute", getV1Update(doc));
    });

    it("byte-exact: deeply nested array of maps of texts", () => {
      const doc = new Y.Doc();
      const arr = doc.get("sections");
      for (let i = 0; i < 3; i++) {
        const map = new Y.Node();
        arr.push([map]);
        const text = textNode(`Section ${i}`);
        map.setAttr("content", text);
        map.setAttr("order", i);
      }
      expectByteExact("array of maps of texts", getV1Update(doc));
    });

    it("byte-exact: transactions grouping multiple operations", () => {
      const doc = new Y.Doc();
      doc.transact(() => {
        doc.get("t").insert(0, "Hello World");
        doc.get("t").format(0, 5, { bold: true });
        doc.get("m").setAttr("a", 1);
        doc.get("a").push(["x"]);
      });
      expectByteExact("transaction grouping", getV1Update(doc));
    });

    it("byte-exact: gc=false document preserves deleted content", () => {
      const doc = new Y.Doc({ gc: false });
      doc.get("t").insert(0, "Hello World");
      doc.get("t").delete(0, 5);
      expectByteExact("gc=false deleted content", getV1Update(doc));
    });

    it("byte-exact: multiple subdocuments", () => {
      const doc = new Y.Doc();
      const docs = doc.get("docs");
      docs.setAttr("doc1", new Y.Doc({ guid: "guid-1" }));
      docs.setAttr("doc2", new Y.Doc({ guid: "guid-2" }));
      docs.setAttr("doc3", new Y.Doc({ guid: "guid-3" }));
      expectByteExact("multiple subdocs", getV1Update(doc));
    });

    it("byte-exact: map with all primitive types", () => {
      const doc = new Y.Doc();
      const map = doc.get("types");
      map.setAttr("string", "hello");
      map.setAttr("number", 42);
      map.setAttr("float", 3.14159);
      map.setAttr("negative", -100);
      map.setAttr("zero", 0);
      map.setAttr("true", true);
      map.setAttr("false", false);
      map.setAttr("null", null);
      map.setAttr("undefined", undefined);
      map.setAttr("bigArray", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      map.setAttr("nestedObj", { a: { b: { c: "deep" } } });
      map.setAttr("emptyArray", []);
      map.setAttr("emptyObj", {});
      expectByteExact("all primitive types", getV1Update(doc));
    });

    it("byte-exact: text insert with attributes", () => {
      const doc = new Y.Doc();
      doc.get("t").insert(0, "plain ");
      doc.get("t").insert(6, "bold", { bold: true });
      doc.get("t").insert(10, " italic", { italic: true });
      expectByteExact("insert with attributes", getV1Update(doc));
    });
  });

  describe("V1-raw fast path (tokenize: false)", () => {
    function expectV1RawByteExact(label: string, original: Uint8Array) {
      const { update: stripped, sidecar } = stripContent(original, 1, false);
      const restored = restoreContent(stripped, sidecar, 1, 1);
      expect(Buffer.from(restored).equals(Buffer.from(original))).toBe(true);
    }

    it("byte-exact: simple text insert", () => {
      const doc = makeDoc((d) => d.get("t").insert(0, "Hello World"));
      expectV1RawByteExact("simple text", getV1Update(doc));
    });

    it("byte-exact: text with formatting", () => {
      const doc = makeDoc((d) => {
        d.get("t").insert(0, "Hello World");
        d.get("t").format(0, 5, { bold: true });
      });
      expectV1RawByteExact("formatted text", getV1Update(doc));
    });

    it("byte-exact: map with mixed values", () => {
      const doc = makeDoc((d) => {
        const m = d.get("m");
        m.setAttr("str", "hello");
        m.setAttr("num", 42);
        m.setAttr("bool", true);
        m.setAttr("null", null);
      });
      expectV1RawByteExact("map mixed", getV1Update(doc));
    });

    it("byte-exact: array values", () => {
      const doc = makeDoc((d) => {
        d.get("a").insert(0, ["item1", "item2", 42, true, null]);
      });
      expectV1RawByteExact("array", getV1Update(doc));
    });

    it("byte-exact: embed", () => {
      const doc = makeDoc((d) => {
        d.get("t").insert(0, [{ image: "https://example.com/img.png" }]);
      });
      expectV1RawByteExact("embed", getV1Update(doc));
    });

    it("byte-exact: nested types", () => {
      const doc = makeDoc((d) => {
        const arr = d.get("a");
        const nestedMap = new Y.Node();
        arr.insert(0, [nestedMap]);
        nestedMap.setAttr("key", "value");
      });
      expectV1RawByteExact("nested", getV1Update(doc));
    });

    it("byte-exact: deletions", () => {
      const doc = new Y.Doc();
      doc.get("t").insert(0, "Hello World");
      doc.get("t").delete(0, 5);
      expectV1RawByteExact("deletions", getV1Update(doc));
    });

    it("byte-exact: complex document with all types", () => {
      const doc = new Y.Doc();
      doc.get("text").insert(0, "Hello World");
      doc.get("text").format(0, 5, { bold: true });
      doc.get("text").insert(11, [{ type: "hr" }]);
      doc.get("meta").setAttr("version", 1);
      doc.get("meta").setAttr("title", "Test");
      doc.get("tags").insert(0, ["a", "b"]);
      const nestedMap = new Y.Node();
      doc.get("nested").insert(0, [nestedMap]);
      nestedMap.setAttr("key", "val");
      doc.get("text").delete(5, 1);
      expectV1RawByteExact("all content types", getV1Update(doc));
    });

    it("byte-exact: multi-byte unicode", () => {
      const doc = makeDoc((d) => d.get("t").insert(0, "Hello 🌍 World 日本語"));
      expectV1RawByteExact("unicode", getV1Update(doc));
    });

    it("byte-exact: many small items (char-by-char)", () => {
      const doc = new Y.Doc();
      const text = doc.get("t");
      for (let i = 0; i < 100; i++) {
        text.insert(i, String.fromCharCode(65 + (i % 26)));
      }
      expectV1RawByteExact("char-by-char", getV1Update(doc));
    });

    it("byte-exact: merged two-client update", () => {
      const doc1 = new Y.Doc();
      const doc2 = new Y.Doc();
      doc1.get("t").insert(0, "Hello");
      Y.applyUpdate(doc2, Y.encodeStateAsUpdate(doc1));
      doc1.get("t").insert(5, " from A");
      doc2.get("t").insert(5, " from B");
      Y.applyUpdate(doc1, Y.encodeStateAsUpdate(doc2));
      Y.applyUpdate(doc2, Y.encodeStateAsUpdate(doc1));
      expectV1RawByteExact("merged clients", Y.encodeStateAsUpdate(doc1));
    });

    it("byte-exact: xml with attributes", () => {
      const doc = new Y.Doc();
      const frag = doc.get("xml");
      const el = new Y.Node("div");
      frag.insert(0, [el]);
      el.setAttr("class", "container");
      el.insert(0, [textNode("hello")]);
      expectV1RawByteExact("xml", getV1Update(doc));
    });

    it("byte-exact: subdocument", () => {
      const doc = new Y.Doc();
      doc.get("docs").setAttr("child", new Y.Doc({ guid: "subdoc-1" }));
      expectV1RawByteExact("subdoc", getV1Update(doc));
    });

    it("V1-raw sidecar has same entries as V2 sidecar", () => {
      const doc = makeDoc((d) => {
        d.get("t").insert(0, "Hello World");
        d.get("t").format(0, 5, { bold: true });
        d.get("m").setAttr("key", "value");
        d.get("a").insert(0, [1, 2, 3]);
      });
      const update = getV1Update(doc);
      const v2Result = stripContent(update, 1);
      const v1Result = stripContent(update, 1, false);

      expect(v1Result.sidecar.entries.length).toBe(v2Result.sidecar.entries.length);
      for (let i = 0; i < v1Result.sidecar.entries.length; i++) {
        const v1e = v1Result.sidecar.entries[i];
        const v2e = v2Result.sidecar.entries[i];
        expect(v1e.clientId).toBe(v2e.clientId);
        expect(v1e.clock).toBe(v2e.clock);
        expect(v1e.contentRef).toBe(v2e.contentRef);
        expect(v1e.itemLength).toBe(v2e.itemLength);
        expect(Buffer.from(v1e.data)).toEqual(Buffer.from(v2e.data));
      }
    });

    it("V1-raw structure update is valid Y.js V1 update", () => {
      const doc = makeDoc((d) => d.get("t").insert(0, "Secret text"));
      const { update: stripped } = stripContent(getV1Update(doc), 1, false);
      const doc2 = new Y.Doc();
      expect(() => Y.applyUpdate(doc2, stripped)).not.toThrow();
    });

    it("empty dictionary when tokenize is false", () => {
      const doc = makeDoc((d) => {
        d.get("m").setAttr("key", "value");
      });
      const { sidecar } = stripContent(getV1Update(doc), 1, false);
      expect(sidecar.dictionary.size).toBe(0);
    });

    it("metadata strings are NOT tokenized", () => {
      const doc = makeDoc((d) => {
        d.get("m").setAttr("password", "hunter2");
      });
      const { update: stripped } = stripContent(getV1Update(doc), 1, false);
      const strippedStr = Buffer.from(stripped).toString("utf-8");
      expect(strippedStr).toContain("password");
      expect(strippedStr).not.toContain("hunter2");
    });
  });

  describe("sidecar index", () => {
    describe("buildSidecarIndex", () => {
      it("computes clock ranges per client from entries", () => {
        const d = new Uint8Array([1]);
        const entries: ContentEntry[] = [
          { clientId: 1, clock: 0, contentRef: 4, data: d, itemLength: 1 },
          { clientId: 1, clock: 5, contentRef: 4, data: d, itemLength: 1 },
          { clientId: 1, clock: 10, contentRef: 4, data: d, itemLength: 1 },
          { clientId: 2, clock: 3, contentRef: 8, data: d, itemLength: 1 },
        ];
        const index = buildSidecarIndex(entries);
        expect(index).toEqual([
          { clientId: 1, minClock: 0, maxClock: 10 },
          { clientId: 2, minClock: 3, maxClock: 3 },
        ]);
      });

      it("extends maxClock to cover a multi-clock item's full range", () => {
        const d = new Uint8Array([1]);
        const entries: ContentEntry[] = [
          { clientId: 1, clock: 0, contentRef: 4, data: d, itemLength: 10 },
          { clientId: 1, clock: 20, contentRef: 4, data: d, itemLength: 1 },
        ];
        // clock 0 spans [0,10) → maxClock 9; the later single-clock item at 20
        // pushes it to 20.
        expect(buildSidecarIndex(entries)).toEqual([{ clientId: 1, minClock: 0, maxClock: 20 }]);
      });

      it("returns empty index for empty entries", () => {
        expect(buildSidecarIndex([])).toEqual([]);
      });

      it("handles single entry", () => {
        const entries: ContentEntry[] = [
          { clientId: 42, clock: 7, contentRef: 4, data: new Uint8Array([1]), itemLength: 1 },
        ];
        const index = buildSidecarIndex(entries);
        expect(index).toEqual([{ clientId: 42, minClock: 7, maxClock: 7 }]);
      });
    });

    describe("buildSidecarIndexFromUpdateMeta", () => {
      it("derives index from parseUpdateMeta output", () => {
        const doc = new Y.Doc();
        doc.clientID = 1;
        doc.get("t").insert(0, "Hello");
        const sv = Y.encodeStateVector(doc);

        doc.get("t").insert(5, " World");
        const inc = Y.encodeStateAsUpdate(doc, sv);
        const meta = parseUpdateMeta(inc);

        const index = buildSidecarIndexFromUpdateMeta(meta);
        expect(index.length).toBe(1);
        expect(index[0].clientId).toBe(1);
        expect(index[0].minClock).toBe(5);
        // "to" is exclusive, so maxClock = to - 1
        expect(index[0].maxClock).toBe(10);
      });
    });

    describe("sidecarOverlapsDiff", () => {
      it("returns true when sidecar range overlaps diff range", () => {
        const index = [{ clientId: 1, minClock: 0, maxClock: 10 }];
        const diffMeta = {
          from: new Map([[1, 5]]),
          to: new Map([[1, 15]]),
        };
        expect(sidecarOverlapsDiff(index, diffMeta)).toBe(true);
      });

      it("returns false when sidecar range is before diff range", () => {
        const index = [{ clientId: 1, minClock: 0, maxClock: 4 }];
        const diffMeta = {
          from: new Map([[1, 5]]),
          to: new Map([[1, 15]]),
        };
        expect(sidecarOverlapsDiff(index, diffMeta)).toBe(false);
      });

      it("returns false when sidecar range is after diff range", () => {
        const index = [{ clientId: 1, minClock: 20, maxClock: 30 }];
        const diffMeta = {
          from: new Map([[1, 5]]),
          to: new Map([[1, 15]]),
        };
        expect(sidecarOverlapsDiff(index, diffMeta)).toBe(false);
      });

      it("returns false when sidecar client is not in diff", () => {
        const index = [{ clientId: 99, minClock: 0, maxClock: 100 }];
        const diffMeta = {
          from: new Map([[1, 0]]),
          to: new Map([[1, 50]]),
        };
        expect(sidecarOverlapsDiff(index, diffMeta)).toBe(false);
      });

      it("handles boundary: sidecar maxClock == diffFrom (inclusive)", () => {
        const index = [{ clientId: 1, minClock: 3, maxClock: 5 }];
        const diffMeta = {
          from: new Map([[1, 5]]),
          to: new Map([[1, 10]]),
        };
        // maxClock(5) >= diffFrom(5) && minClock(3) < diffTo(10) → true
        expect(sidecarOverlapsDiff(index, diffMeta)).toBe(true);
      });

      it("handles boundary: sidecar minClock == diffTo (exclusive)", () => {
        const index = [{ clientId: 1, minClock: 10, maxClock: 15 }];
        const diffMeta = {
          from: new Map([[1, 5]]),
          to: new Map([[1, 10]]),
        };
        // minClock(10) < diffTo(10) is false → no overlap
        expect(sidecarOverlapsDiff(index, diffMeta)).toBe(false);
      });

      it("returns true if any client range overlaps", () => {
        const index = [
          { clientId: 1, minClock: 0, maxClock: 5 },
          { clientId: 2, minClock: 0, maxClock: 10 },
        ];
        const diffMeta = {
          from: new Map([[2, 5]]),
          to: new Map([[2, 15]]),
        };
        expect(sidecarOverlapsDiff(index, diffMeta)).toBe(true);
      });

      it("returns false for empty index", () => {
        const diffMeta = {
          from: new Map([[1, 0]]),
          to: new Map([[1, 10]]),
        };
        expect(sidecarOverlapsDiff([], diffMeta)).toBe(false);
      });
    });

    describe("integration: sidecar filtering with Y.js updates", () => {
      it("filters sidecars correctly for a partial sync", () => {
        // Client A writes "Hello"
        const docA = new Y.Doc();
        docA.clientID = 1;
        docA.get("t").insert(0, "Hello");
        const updateA = Y.encodeStateAsUpdate(docA);
        const { sidecar: sidecarA } = stripContent(updateA, 1);
        const indexA = buildSidecarIndex(sidecarA.entries);

        // Client B writes "World"
        const docB = new Y.Doc();
        docB.clientID = 2;
        docB.get("t").insert(0, "World");
        const updateB = Y.encodeStateAsUpdate(docB);
        const { sidecar: sidecarB } = stripContent(updateB, 1);
        const indexB = buildSidecarIndex(sidecarB.entries);

        // Server merges both structure updates
        const { update: strippedA } = stripContent(updateA, 1);
        const { update: strippedB } = stripContent(updateB, 1);
        const merged = mergeUpdatesV2([strippedA, strippedB]);

        // A client that already has A's state requests sync
        const svA = Y.encodeStateVector(docA);
        const diff = Y.diffUpdateV2(merged, svA);
        const diffMeta = parseUpdateMetaV2(diff);

        // Only B's sidecar should be relevant
        expect(sidecarOverlapsDiff(indexA, diffMeta)).toBe(false);
        expect(sidecarOverlapsDiff(indexB, diffMeta)).toBe(true);
      });

      it("includes all sidecars for empty client state vector", () => {
        const docA = new Y.Doc();
        docA.clientID = 1;
        docA.get("t").insert(0, "Hello");
        const updateA = Y.encodeStateAsUpdate(docA);
        const { sidecar: sidecarA } = stripContent(updateA, 1);
        const indexA = buildSidecarIndex(sidecarA.entries);

        const docB = new Y.Doc();
        docB.clientID = 2;
        docB.get("t").insert(0, "World");
        const updateB = Y.encodeStateAsUpdate(docB);
        const { sidecar: sidecarB } = stripContent(updateB, 1);
        const indexB = buildSidecarIndex(sidecarB.entries);

        const { update: strippedA } = stripContent(updateA, 1);
        const { update: strippedB } = stripContent(updateB, 1);
        const merged = mergeUpdatesV2([strippedA, strippedB]);

        // Empty client → full diff
        const emptySV = Y.encodeStateVector(new Y.Doc());
        const diff = Y.diffUpdateV2(merged, emptySV);
        const diffMeta = parseUpdateMetaV2(diff);

        expect(sidecarOverlapsDiff(indexA, diffMeta)).toBe(true);
        expect(sidecarOverlapsDiff(indexB, diffMeta)).toBe(true);
      });
    });
  });
});
