import { expect, test } from "bun:test";
import * as Y from "yjs";
import { Workspace } from "./workspace";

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
