import { expect, test } from "bun:test";
import * as Y from "yjs";
import { Workspace } from "./workspace";

test("local content edits bump a page, but loading remote content does not", () => {
  const workspace = new Workspace(new Y.Doc());
  for (const id of ["a", "b"])
    workspace.add({ id, name: id, createdAt: "2020", updatedAt: "2020" });
  const content = new Y.Doc();
  const stop = workspace.trackEdits("b", content);
  const remote = new Y.Doc();
  remote.getXmlFragment("document").insert(0, [new Y.XmlText("remote")]);
  Y.applyUpdate(content, Y.encodeStateAsUpdate(remote));
  expect(workspace.pages()[0].id).toBe("a");
  content.getXmlFragment("document").insert(0, [new Y.XmlText("local")]);
  expect(workspace.pages()[0].id).toBe("b");
  stop();
});

test("pages sort by latest edit within each parent, falling back to creation time", () => {
  const workspace = new Workspace(new Y.Doc());
  const add = (id: string, createdAt: string, updatedAt = createdAt, parentId?: string) =>
    workspace.add({ id, name: id, createdAt, updatedAt, parentId });
  add("old", "2020");
  add("edited", "2021", "2024");
  add("new", "2023");
  add("a", "2020", "2022", "edited");
  add("b", "2021", "2025", "edited");
  const ids = () => workspace.pages().map((page) => page.id);
  expect(ids()).toEqual(["edited", "b", "a", "new", "old"]);
  workspace.update("old", { name: "Revised" });
  expect(ids()).toEqual(["old", "edited", "b", "a", "new"]);
});

test("sharing a workspace syncs its profile and pages without the personal workspace", () => {
  const personal = new Workspace(new Y.Doc());
  personal.customize("Personal", "🏡");
  personal.add({ id: "notes", name: "Notes", createdAt: "2026", updatedAt: "2026" });
  const studioDoc = new Y.Doc();
  const studio = new Workspace(studioDoc);
  studio.customize("Studio", "🎨");
  studio.add({ id: "ideas", name: "Ideas", createdAt: "2026", updatedAt: "2026" });
  const guestDoc = new Y.Doc();
  const guest = new Workspace(guestDoc);
  Y.applyUpdate(guestDoc, Y.encodeStateAsUpdate(studioDoc));
  expect(guest.profile).toEqual({ name: "Studio", icon: "🎨" });
  expect(guest.pages().map((page) => page.id)).toEqual(["ideas"]);
  expect(personal.profile.name).toBe("Personal");
  expect(personal.pages().map((page) => page.id)).toEqual(["notes"]);
});

test("offline moves cannot create a cycle or lose a concurrent rename and icon change", () => {
  const a = new Y.Doc();
  const b = new Y.Doc();
  const alice = new Workspace(a);
  const bob = new Workspace(b);
  for (const id of ["one", "two"]) {
    alice.add({ id, name: id, createdAt: "2026", updatedAt: "2026" });
  }
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a));

  alice.move("one", "two");
  alice.update("one", { name: "Notes" });
  bob.move("two", "one");
  bob.update("one", { icon: "🦜" });
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a));

  const pages = alice.pages();
  expect(pages).toEqual(bob.pages());
  expect(pages).toHaveLength(2);
  expect(pages[1].parentId).toBe(pages[0].id);
  expect(pages.find((page) => page.id === "one")).toMatchObject({ name: "Notes", icon: "🦜" });
});
