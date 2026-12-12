import { Observable } from "teleportal";
import { exportEncryptionKey, importEncryptionKey } from "teleportal/encryption-key";
import { getIdentity, switchIdentity } from "../utils/identity";
import { openWorkspace } from "../utils/providers";
import { Workspace, type Page } from "./workspace";

type Keys = { encryptedKey?: CryptoKey; wrappingKey?: string };
export type Document = Page & Keys;
export const welcomePageName = "Welcome to Teleportal";
const params = new URLSearchParams(location.search);
const user = params.get("user") || sessionStorage.getItem("teleportal-identity");
const suffix = user ? `:${user}` : "";
const personalKey = `teleportal-workspace${suffix}`;
const directoryKey = `teleportal-workspaces:${JSON.stringify(user)}`;
type Entry = { id: string; name: string; icon: string; joined: boolean; pending?: boolean };
const personalId = localStorage.getItem(personalKey) || crypto.randomUUID();

class FileService extends Observable<{ documents: (documents: Document[]) => void }> {
  documents: Document[] = [];
  workspace?: Workspace;
  readonly workspaceId = params.get("workspace") || personalId;
  // Only the active workspace's profile is synced. Membership stays on this device.
  private get directory(): Entry[] {
    return JSON.parse(localStorage.getItem(directoryKey) || "[]");
  }
  get workspaces(): Entry[] {
    const saved = this.directory;
    const home = saved.find(({ id }) => id === personalId);
    return [
      home ?? { id: personalId, name: "Teleportal", icon: "", joined: false },
      ...saved.filter(({ id }) => id !== personalId),
    ];
  }
  get active() {
    return this.workspaces.find((entry) => entry.id === this.workspaceId);
  }
  private remember(entry: Entry) {
    const all = this.directory;
    const index = all.findIndex((item) => item.id === entry.id);
    if (index < 0) all.push(entry);
    else all[index] = entry;
    localStorage.setItem(directoryKey, JSON.stringify(all));
  }
  switchWorkspace(id = personalId) {
    const url = new URL("/", location.origin);
    if (user) url.searchParams.set("user", user);
    if (params.has("direct")) url.searchParams.set("direct", "");
    if (id !== personalId) url.searchParams.set("workspace", id);
    location.assign(url);
  }
  createWorkspace(name: string, icon: string) {
    const id = crypto.randomUUID();
    this.remember({ id, name, icon, joined: false, pending: true });
    this.switchWorkspace(id);
  }
  forgetWorkspace() {
    if (!this.active?.joined) return;
    localStorage.setItem(
      directoryKey,
      JSON.stringify(this.directory.filter(({ id }) => id !== this.workspaceId)),
    );
    localStorage.removeItem(this.currentKey);
    this.switchWorkspace();
  }
  readonly pageOnly =
    !!params.get("id") &&
    (params.get("scope") === "page" || params.get("show-sidebar") === "false");
  private currentKey = `teleportal-current-document${suffix}${this.workspaceId === personalId ? "" : `:${this.workspaceId}`}`;
  // Keys belong to the current identity, never to the shared index.
  private keys = new Map<string, Keys>();

  private refresh = () => {
    const active = this.active;
    const profile = this.workspace!.profile;
    if (!active || active.pending || active.name !== profile.name || active.icon !== profile.icon)
      this.remember({ id: this.workspaceId, ...profile, joined: active?.joined ?? true });
    this.documents = this.workspace!.pages().map((page) => ({
      ...page,
      ...this.keys.get(page.id),
    }));
    void this.call("documents", this.documents);
  };

  async load() {
    const id = params.get("id");
    const token = params.get("token");
    if (!this.pageOnly) {
      const provider = await openWorkspace(this.workspaceId);
      await provider.loaded;
      this.workspace = new Workspace(provider.doc);
      const firstVisit = !localStorage.getItem(personalKey);
      const active = this.active;
      if (active?.pending) {
        this.workspace.customize(active.name, active.icon);
        await this.createDocument({ name: "Untitled" });
      } else if (this.workspaceId === personalId && firstVisit) {
        localStorage.setItem(personalKey, personalId);
        const legacy: Document[] = JSON.parse(
          localStorage.getItem(`teleportal-documents${suffix}`) || "[]",
        );
        for (const page of legacy) {
          this.workspace.add({
            ...page,
            encryption: page.wrappingKey ? "registry" : page.encryptedKey ? "key" : undefined,
          });
        }
        if (!legacy.length && !id) {
          const defaults = [
            [welcomePageName, "👋"],
            ["Project Ideas", "💡"],
            ["Meeting Notes", "📝"],
          ];
          const now = Date.now();
          for (const [index, [name, icon]] of defaults.entries()) {
            const createdAt = new Date(now - defaults.length + index).toISOString();
            this.workspace.add({
              id: crypto.randomUUID(),
              name,
              icon,
              createdAt,
              updatedAt: createdAt,
            });
          }
        }
      }
      if (!this.workspace.tree.opCount) await provider.synced;
      this.workspace.onChange(this.refresh);
      this.refresh();
    }
    if ((!params.has("workspace") || this.pageOnly) && id && !this.getDocument(id)) {
      await this.createDocument({
        id,
        name: params.get("name") || "Untitled",
        icon: params.get("icon") || undefined,
        encrypted: params.get("encrypted") === "true",
        encryptedKey: token ? await importEncryptionKey(token) : undefined,
      });
    }
    const current =
      this.getDocument(id) ??
      this.getDocument(localStorage.getItem(this.currentKey)) ??
      this.documents[0];
    return current?.id ?? null;
  }

  getDocument(id: string | null) {
    return this.documents.find((page) => page.id === id);
  }

  async prepare(id: string) {
    const page = this.getDocument(id);
    if (!page?.encryption || this.keys.has(id)) return;
    if (page.encryption === "registry") {
      this.keys.set(id, { wrappingKey: await this.registryKey(id, false) });
    } else {
      const legacy = JSON.parse(localStorage.getItem(`teleportal-documents${suffix}`) || "[]");
      const token =
        localStorage.getItem(`teleportal-key${suffix}:${id}`) ||
        legacy.find((p: Document) => p.id === id)?.encryptedKey;
      if (!token) throw new Error("Open this encrypted page with its page link first.");
      this.keys.set(id, { encryptedKey: await importEncryptionKey(token) });
    }
    this.refresh();
  }

  private async registryKey(id: string, create: boolean): Promise<string> {
    const request = (action: string) =>
      fetch(`/keys/${encodeURIComponent(id)}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: getIdentity().name, room: "docs" }),
      });
    let res = await request("grant");
    if (create && res.status === 404) res = await request("mint");
    if (!res.ok) throw new Error("Could not unlock this page.");
    return (await res.json()).wrappingKey;
  }

  async createDocument(options: {
    id?: string;
    name: string;
    icon?: string;
    parentId?: string;
    encrypted?: boolean;
    encryptedKey?: CryptoKey;
  }) {
    const id = options.id ?? `${options.encrypted ? "encrypted-" : ""}${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const page: Document = {
      id,
      name: options.name,
      icon: options.icon,
      parentId: options.parentId,
      createdAt: now,
      updatedAt: now,
    };
    if (options.encryptedKey) {
      page.encryption = "key";
      page.encryptedKey = options.encryptedKey;
      localStorage.setItem(
        `teleportal-key${suffix}:${id}`,
        await exportEncryptionKey(options.encryptedKey),
      );
      this.keys.set(id, { encryptedKey: options.encryptedKey });
    } else if (options.encrypted) {
      page.encryption = "registry";
      page.wrappingKey = await this.registryKey(id, !options.id);
      this.keys.set(id, { wrappingKey: page.wrappingKey });
    }
    if (this.workspace) this.workspace.add(page);
    else this.documents = [page];
    return page;
  }

  updateDocument(id: string, changes: Partial<Pick<Page, "name" | "icon">>) {
    this.workspace?.update(id, changes);
  }

  saveCurrentDocumentId(id: string | null) {
    if (this.pageOnly) return;
    if (id) localStorage.setItem(this.currentKey, id);
    else localStorage.removeItem(this.currentKey);
    const url = new URL(location.href);
    for (const key of ["name", "icon", "token", "encrypted", "id"]) url.searchParams.delete(key);
    if (params.has("workspace") && id) url.searchParams.set("id", id);
    history.replaceState(null, "", url);
  }

  shareWorkspaceUrl(id?: string) {
    const query = new URLSearchParams({ workspace: this.workspaceId });
    if (id) query.set("id", id);
    return `${location.origin}/?${query}`;
  }

  get previousUser(): string | null {
    return sessionStorage.getItem("teleportal-previous-user");
  }

  async switchUser(id: string, name: string) {
    name = name.trim();
    const self = getIdentity().name;
    if (!name || name === self) return;
    // Keep the workspace private when trying another author on this page.
    const key = `teleportal-return:${id}`;
    if (!this.pageOnly) {
      sessionStorage.setItem(key, JSON.stringify({ user: self, workspace: this.workspaceId }));
    }
    const origin = JSON.parse(sessionStorage.getItem(key) || "null");
    const url = new URL(await this.shareDocumentUrl(id));
    if (origin?.user === name) {
      url.search = new URLSearchParams({ workspace: origin.workspace, id }).toString();
    }
    sessionStorage.setItem("teleportal-previous-user", self);
    switchIdentity(name, url);
  }

  async shareDocumentUrl(id: string) {
    await this.prepare(id);
    const page = this.getDocument(id)!;
    const query = new URLSearchParams({ scope: "page", name: page.name, id });
    if (page.icon) query.set("icon", page.icon);
    if (page.encryptedKey) query.set("token", await exportEncryptionKey(page.encryptedKey));
    if (page.wrappingKey) query.set("encrypted", "true");
    return `${location.origin}/?${query}`;
  }
}

export const fileService = new FileService();
