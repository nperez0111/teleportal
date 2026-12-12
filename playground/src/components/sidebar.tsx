import { useState } from "react";
import { type Document, fileService } from "../services/fileService";
import { Icon } from "./icon";
import { getIdentity } from "../utils/identity";

import { copyLink } from "../utils/copyLink";

function WorkspaceMenu({ settings = false }: { settings?: boolean }) {
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [icon, setIcon] = useState("");
  const current = fileService.active;
  if (!current) return null;
  function create() {
    setIcon("🌱");
    setCreating(true);
    requestAnimationFrame(() =>
      document.querySelector<HTMLInputElement>("#workspace-name")?.select(),
    );
  }
  return (
    <>
      {!settings && (
        <button
          className="playground-brand"
          title="Switch workspace"
          popoverTarget="workspace-menu"
          onClick={() => setCreating(false)}
        >
          {current.icon ? <span>{current.icon}</span> : <i />}
          <span className="truncate">{current.name}</span>
          <Icon name="chevron" />
        </button>
      )}
      <div
        id={settings ? "workspace-settings" : "workspace-menu"}
        className="tool-menu"
        popover="auto"
        onBeforeToggle={(e) => {
          if (settings && e.newState === "open") {
            setIcon(current.icon);
            setCopied(false);
            e.currentTarget.querySelector("form")?.reset();
          }
        }}
      >
        {!settings && !creating ? (
          <>
            <strong>Workspaces</strong>
            {fileService.workspaces.map((entry) => (
              <button
                key={entry.id}
                aria-current={entry.id === current.id}
                onClick={(e) => {
                  if (entry.id === current.id) e.currentTarget.parentElement!.hidePopover();
                  else fileService.switchWorkspace(entry.id);
                }}
              >
                <span>{entry.icon || "🌀"}</span>
                <span className="truncate">{entry.name}</span>
                {entry.joined && <small>Joined</small>}
                {entry.id === current.id && <Icon name="check" />}
              </button>
            ))}
            <hr />
            <button onClick={create}>
              <Icon name="add" />
              Create workspace
            </button>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = String(new FormData(e.currentTarget).get("name")).trim();
              if (!name) return;
              if (!settings) fileService.createWorkspace(name, icon);
              else fileService.workspace!.customize(name, icon);
              e.currentTarget.parentElement!.hidePopover();
            }}
          >
            <strong>{settings ? "Workspace settings" : "New workspace"}</strong>
            <input
              id={settings ? "workspace-title" : "workspace-name"}
              name="name"
              aria-label="Workspace name"
              placeholder="Workspace name"
              required
              maxLength={60}
              defaultValue={settings ? current.name : ""}
            />
            <div className="workspace-icons">
              {["🌱", "🦜", "✨", "💼", "🏡", "🎨", "🌊"].map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={icon === value}
                  onClick={() => setIcon(value)}
                >
                  {value}
                </button>
              ))}
            </div>
            <p>
              {!settings
                ? "Starts with a blank page. Share it when you’re ready."
                : "Everyone in this workspace will see these changes."}
            </p>
            <div className="workspace-actions">
              <button
                type="button"
                onClick={(e) =>
                  settings
                    ? e.currentTarget.closest<HTMLElement>("[popover]")!.hidePopover()
                    : setCreating(false)
                }
              >
                Cancel
              </button>
              <button type="submit">{settings ? "Save" : "Create"}</button>
            </div>
          </form>
        )}
        {settings && (
          <>
            <hr />
            <strong>Sharing</strong>
            <p>Anyone with the workspace link can edit all pages and subpages.</p>
            <button onClick={async () => setCopied(await copyLink())}>
              <Icon name={copied ? "check" : "link"} />
              {copied ? "Workspace link copied" : "Copy workspace link"}
            </button>
            {current.joined && (
              <button onClick={() => fileService.forgetWorkspace()}>
                <Icon name="close" />
                Forget on this device
              </button>
            )}
          </>
        )}
      </div>
    </>
  );
}

export function Sidebar({
  onSearch,
  currentDocumentId,
  onDocumentSelect,
  onClose,
}: {
  onSearch: () => void;
  currentDocumentId: string | null;
  onDocumentSelect: (id: string | null) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const identity = getIdentity();
  const tree = fileService.workspace?.tree;
  const [collapsed, setCollapsed] = useState(new Set<string>());
  const [moving, setMoving] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  function collapse(id: string, hide: boolean) {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (hide) next.add(id);
      else next.delete(id);
      return next;
    });
  }
  function move(id: string, parentId?: string) {
    fileService.workspace?.move(id, parentId);
    if (parentId) collapse(parentId, false);
    setDragging(null);
    setMoving(null);
  }
  const pages = fileService.documents.filter(
    (doc) =>
      !tree?.getNode(doc.id)?.path.some((node) => node.id !== doc.id && collapsed.has(node.id)),
  );
  function select(id: string | null) {
    setEditing(null);
    onDocumentSelect(id);
  }
  async function create(encrypted: boolean, parentId?: string) {
    setBusy(true);
    setNotice("");
    try {
      const page = await fileService.createDocument({ name: "Untitled", encrypted, parentId });
      if (parentId) collapse(parentId, false);
      select(page.id);
    } catch {
      setNotice("Could not create page. Try again.");
    } finally {
      setBusy(false);
    }
  }
  function remove(doc: Document) {
    const node = tree?.getNode(doc.id);
    if (
      !node ||
      !confirm(
        `Remove “${doc.name}”${node.children.length ? " and its subpages" : ""} from this workspace for everyone?`,
      )
    )
      return;
    node.delete();
    if (!fileService.getDocument(currentDocumentId)) select(fileService.documents[0]?.id ?? null);
  }
  return (
    <nav className="navigation" aria-label="Workspace">
      <header>
        {fileService.pageOnly ? (
          <h2 className="playground-brand">
            <i />
            Teleportal
          </h2>
        ) : (
          <WorkspaceMenu />
        )}
        <button title="Hide sidebar" onClick={onClose}>
          <Icon name="sidebar" />
        </button>
      </header>
      {fileService.pageOnly && (
        <button className="workspace-back" onClick={() => fileService.switchWorkspace()}>
          ← My workspace
        </button>
      )}
      {!fileService.pageOnly && (
        <>
          <button className="search-pages" onClick={onSearch}>
            <Icon name="search" />
            Search
            <kbd>⌘ K</kbd>
          </button>
          <div className="create-page">
            <button disabled={busy} onClick={() => create(false)}>
              <Icon name="edit" />
              New page
            </button>
            <button disabled={busy} title="New encrypted page" onClick={() => create(true)}>
              <Icon name="lock" />
            </button>
          </div>
        </>
      )}
      <h3 onDragOver={(e) => e.preventDefault()} onDrop={() => dragging && move(dragging)}>
        {dragging ? "Drop here for top level" : fileService.pageOnly ? "Shared page" : "Pages"}
      </h3>
      <div className="pages">
        {pages.map((doc) => {
          const node = tree?.getNode(doc.id);
          return (
            <div
              key={doc.id}
              className="page-row"
              data-current={doc.id === currentDocumentId}
              style={{ paddingLeft: Math.min(7, (node?.depth ?? 1) - 1) * 14 }}
              draggable={!!node && !editing}
              onDragStart={(e) => {
                e.dataTransfer.setData("text/plain", doc.name);
                setDragging(doc.id);
              }}
              onDragEnd={() => setDragging(null)}
              onDragOver={(e) => {
                if (dragging) e.preventDefault();
              }}
              onDrop={() => dragging && move(dragging, doc.id)}
            >
              {editing === doc.id ? (
                <input
                  aria-label="Rename page"
                  autoFocus
                  defaultValue={doc.name}
                  onFocus={(e) => e.target.select()}
                  onBlur={(e) => {
                    const name = e.target.value.trim();
                    if (name && name !== doc.name)
                      void fileService.updateDocument(doc.id, { name });
                    setEditing(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                    if (e.key === "Escape") {
                      e.currentTarget.value = doc.name;
                      e.currentTarget.blur();
                    }
                  }}
                />
              ) : (
                <>
                  {!!node?.children.length && (
                    <button
                      className="disclosure"
                      title={collapsed.has(doc.id) ? "Expand subpages" : "Collapse subpages"}
                      aria-expanded={!collapsed.has(doc.id)}
                      onClick={() => collapse(doc.id, !collapsed.has(doc.id))}
                    >
                      <Icon name="chevron" />
                    </button>
                  )}
                  <button
                    className="page-name"
                    aria-current={doc.id === currentDocumentId ? "page" : undefined}
                    title={`${doc.name} · Updated ${new Date(doc.updatedAt).toLocaleDateString()}`}
                    onClick={() => select(doc.id)}
                  >
                    {doc.icon && !doc.encryption ? (
                      <span>{doc.icon}</span>
                    ) : (
                      <Icon name={doc.encryption ? "lock" : "page"} />
                    )}
                    <span className="truncate">{doc.name}</span>
                  </button>
                  {node && (
                    <>
                      <button
                        className="more"
                        title={`Add subpage to ${doc.name}`}
                        disabled={busy}
                        onClick={() => create(false, doc.id)}
                      >
                        <Icon name="add" />
                      </button>
                      <button
                        className="more"
                        title={`Actions for ${doc.name}`}
                        popoverTarget={`actions-${doc.id}`}
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const menu = e.currentTarget.popoverTargetElement as HTMLElement;
                          menu.style.left = `${rect.right - 170}px`;
                          menu.style.top = `${Math.max(0, Math.min(rect.bottom, innerHeight - 170))}px`;
                          setMoving(null);
                        }}
                      >
                        <Icon name="more" />
                      </button>
                      <div
                        className="page-actions"
                        popover="auto"
                        id={`actions-${doc.id}`}
                        onClick={(e) => {
                          if (!(e.target as Element).closest("[data-move]"))
                            e.currentTarget.hidePopover();
                        }}
                      >
                        {moving === doc.id ? (
                          <>
                            <button onClick={() => move(doc.id)}>Top level</button>
                            {fileService.documents
                              .filter((target) =>
                                fileService.workspace?.moveTarget(doc.id, target.id),
                              )
                              .map((target) => (
                                <button key={target.id} onClick={() => move(doc.id, target.id)}>
                                  <span className="truncate">
                                    {target.icon || "📄"} {target.name}
                                  </span>
                                </button>
                              ))}
                          </>
                        ) : (
                          <>
                            <button onClick={() => setEditing(doc.id)}>
                              <Icon name="edit" />
                              Rename
                            </button>
                            <button data-move onClick={() => setMoving(doc.id)}>
                              <Icon name="move" />
                              Move to…
                            </button>
                            <button
                              onClick={async () => {
                                if (await copyLink(doc.id)) {
                                  setNotice("Link copied");
                                  setTimeout(() => setNotice(""), 2000);
                                }
                              }}
                            >
                              <Icon name="link" />
                              Copy page link
                            </button>
                            <button onClick={() => remove(doc)}>
                              <Icon name="trash" />
                              Remove
                            </button>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          );
        })}
        {!pages.length && <p>No pages yet</p>}
      </div>
      {notice && <p role="status">{notice}</p>}
      <footer>
        <button
          disabled={fileService.pageOnly}
          popoverTarget={fileService.pageOnly ? undefined : "workspace-settings"}
          title={fileService.pageOnly ? undefined : "Workspace settings and sharing"}
        >
          <span className="monogram" style={{ background: identity.color }}>
            {identity.name[0]}
          </span>
          <span className="truncate">
            {identity.name}
            <small>
              {fileService.pageOnly
                ? "Shared page"
                : fileService.active?.joined
                  ? "Shared workspace"
                  : "My workspace"}
            </small>
          </span>
          {!fileService.pageOnly && <Icon name="settings" />}
        </button>
        {!fileService.pageOnly && <WorkspaceMenu settings />}
      </footer>
    </nav>
  );
}
