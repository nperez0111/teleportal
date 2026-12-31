import { expect, it } from "bun:test";
import * as Y from "@y/y";
import {
  compareIndexedItems,
  generateKeyBetween,
  generateNKeysBetween,
  isFractionalIndex,
} from "teleportal/fractional-indexing";
import { MovableTree } from "teleportal/movable-tree";

function replica(clientID: number) {
  const doc = new Y.Doc();
  doc.clientID = clientID;
  return doc;
}

function sync(a: Y.Doc, b: Y.Doc) {
  const fromA = Y.encodeStateAsUpdate(a);
  const fromB = Y.encodeStateAsUpdate(b);
  Y.applyUpdate(a, fromB);
  Y.applyUpdate(b, fromA);
}

function add(doc: Y.Doc, id: string, index: string) {
  const node = new Y.Node();
  doc.transact(() => {
    doc.get("cards").setAttr(id, node);
    node.setAttr("index", index);
    node.setAttr("title", id);
  });
  return node;
}

function cards(doc: Y.Doc) {
  return Object.entries(doc.get("cards").getAttrs())
    .map(([id, node]) => {
      if (!(node instanceof Y.Node)) throw new Error("Missing card");
      const index = node.getAttr("index");
      if (!isFractionalIndex(index)) throw new Error("Invalid card position");
      return { id, index, title: node.getAttr("title") };
    })
    .sort(compareIndexedItems);
}

it("orders offline inserts identically and allows a later insert between them", () => {
  const a = replica(1);
  const b = replica(2);
  const [first, last] = generateNKeysBetween(null, null, 2, a.clientID);
  add(a, "first", first);
  add(a, "last", last);
  sync(a, b);

  add(a, "alice", generateKeyBetween(first, last, a.clientID));
  add(b, "bob", generateKeyBetween(first, last, b.clientID));
  sync(a, b);
  const merged = cards(a);
  expect(cards(b)).toEqual(merged);
  expect(merged.map((card) => card.id).sort()).toEqual(["alice", "bob", "first", "last"]);

  add(b, "middle", generateKeyBetween(merged[1].index, merged[2].index, b.clientID));
  sync(a, b);
  expect(cards(a)).toEqual(cards(b));
  expect(cards(a).map((card) => card.id)).toEqual([
    "first",
    merged[1].id,
    "middle",
    merged[2].id,
    "last",
  ]);
  a.destroy();
  b.destroy();
});

it("moves just one card without losing a concurrent edit to its title", () => {
  const a = replica(1);
  const b = replica(2);
  const [first, second, third] = generateNKeysBetween(null, null, 3, a.clientID);
  add(a, "one", first);
  add(a, "two", second);
  const card = add(a, "three", third);
  sync(a, b);

  const moved = generateKeyBetween(null, first, a.clientID);
  card.setAttr("index", moved);
  const remote = b.get("cards").getAttr("three") as Y.Node;
  remote.setAttr("title", "edited");
  sync(a, b);
  expect(cards(a)).toEqual(cards(b));
  expect(cards(a)).toEqual([
    { id: "three", index: moved, title: "edited" },
    { id: "one", index: first, title: "one" },
    { id: "two", index: second, title: "two" },
  ]);
  a.destroy();
  b.destroy();
});

it("keeps a single card when two peers move it to opposite ends", () => {
  const a = replica(1);
  const b = replica(2);
  const [first, second, third] = generateNKeysBetween(null, null, 3, a.clientID);
  add(a, "one", first);
  const local = add(a, "two", second);
  add(a, "three", third);
  sync(a, b);

  const before = generateKeyBetween(null, first, a.clientID);
  const after = generateKeyBetween(third, null, b.clientID);
  local.setAttr("index", before);
  const remote = b.get("cards").getAttr("two") as Y.Node;
  remote.setAttr("index", after);
  sync(a, b);

  const merged = cards(a);
  expect(cards(b)).toEqual(merged);
  expect(merged.map((card) => card.id).sort()).toEqual(["one", "three", "two"]);
  expect([before, after]).toContain(merged.find((card) => card.id === "two")!.index);
  a.destroy();
  b.destroy();
});

it("breaks equal-key ties by ID and reindexes only the tied group for a later insert", () => {
  const a = replica(1);
  const b = replica(2);
  const [first, last] = generateNKeysBetween(null, null, 2);
  add(a, "first", first);
  add(a, "last", last);
  sync(a, b);
  const z = add(a, "z", generateKeyBetween(first, last));
  add(b, "A", generateKeyBetween(first, last));
  sync(a, b);
  expect(cards(a)).toEqual(cards(b));
  expect(cards(a).map((card) => card.id)).toEqual(["first", "A", "z", "last"]);

  const [left, middle, right] = generateNKeysBetween(first, last, 3, a.clientID);
  const upperCase = a.get("cards").getAttr("A") as Y.Node;
  a.transact(() => {
    upperCase.setAttr("index", left);
    add(a, "middle", middle);
    z.setAttr("index", right);
  });
  sync(a, b);
  expect(cards(a)).toEqual(cards(b));
  expect(cards(a).map(({ id, index }) => [id, index])).toEqual([
    ["first", first],
    ["A", left],
    ["middle", middle],
    ["z", right],
    ["last", last],
  ]);
  a.destroy();
  b.destroy();
});

it("orders movable-tree siblings by metadata across concurrent creation and a reorder", () => {
  const a = replica(1);
  const b = replica(2);
  const treeA = new MovableTree<{ index: string }>(a);
  const treeB = new MovableTree<{ index: string }>(b);
  const ordered = (tree: MovableTree<{ index: string }>) =>
    tree.root.children
      .map((node) => ({ id: node.id, index: node.meta!.index }))
      .sort(compareIndexedItems);

  treeA.root.createChild({ index: generateKeyBetween(null, null, a.clientID) }, "a");
  treeB.root.createChild({ index: generateKeyBetween(null, null, b.clientID) }, "b");
  sync(a, b);
  const [first, last] = ordered(treeA);
  expect(ordered(treeB)).toEqual([first, last]);
  treeB.getNode(last.id)!.setMeta({ index: generateKeyBetween(null, first.index, b.clientID) });
  sync(a, b);
  expect(ordered(treeA)).toEqual(ordered(treeB));
  expect(ordered(treeA).map((item) => item.id)).toEqual([last.id, first.id]);
  treeA.destroy();
  treeB.destroy();
  a.destroy();
  b.destroy();
});
