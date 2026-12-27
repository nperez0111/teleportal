import * as Y from "@y/y";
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
  private fields: Y.Node;

  constructor(private doc: Y.Doc) {
    this.tree = new MovableTree(doc);
    this.fields = doc.get("pages");
  }

  get profile() {
    const info = this.doc.get("workspace");
    return { name: info.getAttr("name") ?? "Teleportal", icon: info.getAttr("icon") ?? "" };
  }

  customize(name: string, icon: string) {
    const info = this.doc.get("workspace");
    this.doc.transact(() => {
      if (name !== this.profile.name) info.setAttr("name", name);
      if (icon !== this.profile.icon) info.setAttr("icon", icon);
    });
  }

  onChange(refresh: () => void) {
    this.doc.on("afterTransaction", (transaction) => {
      if (transaction.changed.size) refresh();
    });
  }

  pages() {
    const result: Page[] = [];
    function visit(parent: TreeNode<PageInfo>, fields: Y.Node) {
      const children = parent.children.map((child) => {
        const info = child.meta!;
        const data = fields.getAttr(child.id);
        const page = {
          ...info,
          id: child.id,
          parentId: parent.parent ? parent.id : undefined,
          name: data?.getAttr("name") ?? "Untitled",
          icon: data?.getAttr("icon"),
          updatedAt: data?.getAttr("updatedAt") ?? info.createdAt,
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
      const fields = new Y.Node();
      this.fields.setAttr(id, fields);
      fields.setAttr("name", name);
      if (icon) fields.setAttr("icon", icon);
      if (updatedAt !== createdAt) fields.setAttr("updatedAt", updatedAt);
    });
  }

  update(id: string, changes: Partial<Pick<Page, "name" | "icon">>) {
    const fields = this.fields.getAttr(id);
    if (!fields) return;
    // Rename commits on blur. Keep it independent of simultaneous moves and icon changes.
    this.doc.transact(() => {
      if (changes.name) fields.setAttr("name", changes.name);
      if (changes.icon) fields.setAttr("icon", changes.icon);
      fields.setAttr("updatedAt", new Date().toISOString());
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
