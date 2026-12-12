import * as Y from "yjs";
import { MovableTree, type TreeNode } from "teleportal/movable-tree";

type PageInfo = {
  createdAt: string;
  encryption?: "registry" | "key";
};

export type Page = PageInfo & {
  id: string;
  name: string;
  icon?: string;
  parentId?: string;
  updatedAt: string;
};

export class Workspace {
  readonly tree: MovableTree<PageInfo>;
  private fields: Y.Map<Y.Map<string>>;

  constructor(private doc: Y.Doc) {
    this.tree = new MovableTree(doc);
    this.fields = doc.getMap("pages");
  }

  get profile() {
    const info = this.doc.getMap<string>("workspace");
    return { name: info.get("name") ?? "Teleportal", icon: info.get("icon") ?? "" };
  }

  customize(name: string, icon: string) {
    const info = this.doc.getMap<string>("workspace");
    this.doc.transact(() => {
      if (name !== this.profile.name) info.set("name", name);
      if (icon !== this.profile.icon) info.set("icon", icon);
    });
  }

  onChange(refresh: () => void) {
    this.doc.on("afterTransaction", (transaction) => {
      if (transaction.changed.size) refresh();
    });
  }

  pages() {
    const result: Page[] = [];
    function visit(parent: TreeNode<PageInfo>, fields: Y.Map<Y.Map<string>>) {
      const children = parent.children.map((child) => {
        const info = child.meta!;
        const data = fields.get(child.id);
        const page = {
          ...info,
          id: child.id,
          parentId: parent.parent ? parent.id : undefined,
          name: data?.get("name") ?? "Untitled",
          icon: data?.get("icon"),
          updatedAt: data?.get("updatedAt") ?? info.createdAt,
        };
        return { child, page };
      });
      children.sort(
        ({ page: a }, { page: b }) =>
          b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id),
      );
      for (const { child, page } of children) {
        result.push(page);
        visit(child, fields);
      }
    }
    visit(this.tree.root, this.fields);
    return result;
  }

  trackEdits(id: string, doc: Y.Doc) {
    let lastWrite = 0;
    const record = (transaction: Y.Transaction) => {
      const body = doc.share.get("document");
      if (!transaction.local || !body || !transaction.changedParentTypes.has(body)) return;
      // Publish the first edit immediately, then throttle workspace writes while typing.
      const now = Date.now();
      if (now - lastWrite < 1000) return;
      lastWrite = now;
      this.update(id, {});
    };
    doc.on("afterTransaction", record);
    return () => doc.off("afterTransaction", record);
  }

  add({ id, name, icon, createdAt, updatedAt, encryption, parentId }: Page) {
    const parent = (parentId && this.tree.getNode(parentId)) || this.tree.root;
    this.doc.transact(() => {
      parent.createChild(encryption ? { createdAt, encryption } : { createdAt }, id);
      const fields = new Y.Map<string>();
      this.fields.set(id, fields);
      fields.set("name", name);
      if (icon) fields.set("icon", icon);
      if (updatedAt !== createdAt) fields.set("updatedAt", updatedAt);
    });
  }

  update(id: string, changes: Partial<Pick<Page, "name" | "icon">>) {
    const fields = this.fields.get(id);
    if (!fields) return;
    // Rename commits on blur. Keep it independent of simultaneous moves and icon changes.
    this.doc.transact(() => {
      if (changes.name) fields.set("name", changes.name);
      if (changes.icon) fields.set("icon", changes.icon);
      fields.set("updatedAt", new Date().toISOString());
    });
  }

  moveTarget(id: string, parentId?: string) {
    const node = this.tree.getNode(id);
    const target = parentId ? this.tree.getNode(parentId) : this.tree.root;
    return node && target && node !== target && !node.isAncestorOf(target) ? target : undefined;
  }

  move(id: string, parentId?: string) {
    const target = this.moveTarget(id, parentId);
    if (target) this.tree.getNode(id)?.moveTo(target);
  }
}
