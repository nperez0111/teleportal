import { DocumentPanel, PanelNotice, type PanelName } from "./documentPanel";
import { useConnectionState } from "../utils/useConnectionState";
import { createElement, useState, useEffect, Suspense } from "react";
import { Editor } from "./editor";
import { fileService, welcomePageName, type Document } from "../services/fileService";
import { useProvider } from "../utils/providers";
import { MilestonePanel } from "./milestonePanel";
import { AttributionPanel } from "./attributionPanel";
import { PresenceAvatars } from "./presenceAvatars";
import { ConnectionToggle } from "./connectionToggle";
import { EmbedHeader } from "./embedHeader";
import { getIdentity } from "../utils/identity";
import { Icon } from "./icon";
import { copyLink } from "../utils/copyLink";
import { Milestone } from "teleportal";

interface DocumentEditorProps {
  document?: Document;
  onSelect: (id: string) => void;
  isSidebarOpen?: boolean;
  toggleSidebar?: () => void;
}

function WelcomeAction({
  icon,
  label,
  detail,
  onClick,
  disabled,
}: {
  icon: Parameters<typeof Icon>[0]["name"];
  label: string;
  detail: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button onClick={onClick} disabled={disabled}>
      <Icon name={icon} />
      <span>
        {label}
        <small>{detail}</small>
      </span>
    </button>
  );
}

export function DocumentEditor({
  document,
  isSidebarOpen,
  toggleSidebar,
  onSelect,
}: DocumentEditorProps) {
  const documentId = document?.id;
  const parent = fileService.getDocument(document?.parentId ?? null);
  const [copied, setCopied] = useState<"page" | "workspace" | null>(null);
  const [expanded, setExpanded] = useState(false);
  const { provider } = useProvider(document?.id, document?.encryptedKey, document?.wrappingKey);
  const [panel, setPanel] = useState<PanelName | null>(null);
  const [comments, setComments] = useState<HTMLDivElement | null>(null);
  const connection = useConnectionState(provider);
  const { isConnected, isConnecting, bufferedMessageCount, toggle } = connection;
  const closePanel = () => setPanel(null);
  const togglePanel = (name: PanelName) => setPanel(panel === name ? null : name);
  const [selectedMilestone, setSelectedMilestone] = useState<Milestone | null>(null);
  const identity = getIdentity();
  const embedded = !toggleSidebar;

  const [inspecting, setInspecting] = useState(false);

  useEffect(() => {
    if (documentId && provider?.document === documentId)
      return fileService.workspace?.trackEdits(documentId, provider.doc);
  }, [documentId, provider]);

  // Expose the provider for console inspection during sync debugging, e.g.
  // `window.__tpProvider.doc.store.pendingStructs` (non-null means the ydoc
  // parked updates on a missing dependency).
  useEffect(() => {
    (window as unknown as { __tpProvider?: unknown }).__tpProvider = provider;
  }, [provider]);

  // Reset milestone state when document changes
  useEffect(() => {
    setSelectedMilestone(null);
    setPanel(null);
  }, [documentId]);

  if (!documentId || !document) {
    return (
      <div className="empty-workspace">
        {embedded ? (
          "Opening page…"
        ) : (
          <button onClick={toggleSidebar}>Open the sidebar to create a page</button>
        )}
      </div>
    );
  }
  const guest = identity.name === "Alex" ? "Maya" : "Alex";
  const invite = async () => {
    const link = new URL(
      fileService.workspace
        ? fileService.shareWorkspaceUrl(documentId)
        : await fileService.shareDocumentUrl(documentId),
    );
    link.searchParams.set("user", guest);
    link.searchParams.set("direct", "");
    window.open(link, "_blank", "noopener");
  };
  const devtools = (
    <button
      className="pepper"
      title="Open DevTools"
      aria-label="Open DevTools"
      onClick={() => setInspecting(!inspecting)}
      aria-expanded={inspecting}
    >
      <span>DevTools</span>
    </button>
  );
  const panelButtons = (["Comments", "Authorship", "Versions"] as const).map((name) => (
    <button
      key={name}
      type="button"
      className="panel-toggle"
      aria-label={name}
      title={name}
      aria-expanded={panel === name}
      hidden={name === "Comments" && !!selectedMilestone}
      onClick={() => togglePanel(name)}
    >
      <Icon name={name} />
      <span>{name}</span>
    </button>
  ));

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden">
      {embedded ? (
        <EmbedHeader provider={provider} connection={connection} />
      ) : (
        <header className="playground-toolbar">
          {!isSidebarOpen && (
            <button title="Show sidebar" onClick={toggleSidebar}>
              <Icon name="sidebar" />
            </button>
          )}
          <div className="crumb">
            {parent && (
              <>
                <button className="parent-page" onClick={() => onSelect(parent.id)}>
                  <span className="truncate">{parent.name}</span>
                </button>
                <Icon name="chevron" />
              </>
            )}
            {document.encryptedKey || document.wrappingKey ? (
              <Icon name="lock" />
            ) : (
              (document.icon ?? <Icon name="page" />)
            )}
            <span className="truncate">{document.name}</span>
          </div>
          <ConnectionToggle connection={connection} />
          <PresenceAvatars provider={provider} online={isConnected} />
          <button popoverTarget="share" className="share" title="Share">
            <Icon name="link" />
            <span>Share</span>
          </button>
          <div popover="auto" id="share" className="tool-menu">
            <strong>Share</strong>
            {(["page", "workspace"] as const).map((scope) =>
              scope === "workspace" && !fileService.workspace ? null : (
                <button
                  key={scope}
                  onClick={async () => {
                    if (await copyLink(document.id, scope)) setCopied(scope);
                    setTimeout(() => setCopied(null), 2000);
                  }}
                >
                  <Icon name={scope === "page" ? "page" : "sidebar"} />
                  <span>
                    {copied === scope ? "Link copied" : `Copy ${scope} link`}
                    <small>
                      {scope === "page" ? "Edit this page only" : "Edit all pages and subpages"}
                    </small>
                  </span>
                </button>
              ),
            )}
            <button onClick={invite} popoverTarget="share" popoverTargetAction="hide">
              <Icon name="expand" />
              Open as {guest}
            </button>
          </div>
          {panelButtons}
          {devtools}
        </header>
      )}
      {!embedded && provider && !isConnected && !isConnecting && (
        <div className="offline" role="status">
          {connection.failure ? `${connection.failure} · ` : ""}Editing offline
          {bufferedMessageCount ? ` · ${bufferedMessageCount} queued` : ""}
          <button onClick={toggle}>Reconnect</button>
        </div>
      )}
      <div className="workspace flex-1 flex overflow-hidden" data-panel={panel}>
        <div className="flex-1 overflow-y-auto" hidden={embedded && !!panel}>
          <div className="sheet">
            {provider && (
              <Suspense
                fallback={
                  <div className="flex items-center justify-center h-32">
                    <div className="text-gray-500 dark:text-gray-400">Loading editor...</div>
                  </div>
                }
              >
                <Editor
                  comments={comments}
                  page={document}
                  welcome={
                    document.name === welcomePageName
                      ? (insertExample) => (
                          <section className="welcome">
                            <h2>Try Teleportal</h2>
                            <WelcomeAction
                              icon="diagram"
                              label="Insert an example page"
                              detail="Explore a live diagram, highlighted code and a shared checklist."
                              onClick={insertExample}
                            />
                            <WelcomeAction
                              icon="expand"
                              label="Write together"
                              detail={`Open this page as ${guest} in a second tab.`}
                              onClick={invite}
                            />
                            <WelcomeAction
                              icon="sync"
                              label={isConnected ? "Go offline" : "Reconnect"}
                              detail={
                                isConnected
                                  ? "Keep editing, then reconnect to sync your changes."
                                  : "Sync your local edits with everyone on this page."
                              }
                              onClick={toggle}
                              disabled={isConnecting}
                            />
                            <WelcomeAction
                              icon="Versions"
                              label="Save a version"
                              detail="Revisit a draft without changing the live page."
                              onClick={() => togglePanel("Versions")}
                            />
                            <WelcomeAction
                              icon="Authorship"
                              label="Explore authorship"
                              detail="See who wrote what and when."
                              onClick={() => togglePanel("Authorship")}
                            />
                          </section>
                        )
                      : undefined
                  }
                  embedded={embedded}
                  onExitPreview={() => setSelectedMilestone(null)}
                  selectedMilestone={selectedMilestone}
                  provider={provider}
                  user={identity}
                  key={provider.doc.clientID}
                />
              </Suspense>
            )}
          </div>
        </div>

        {panel === "Comments" && (
          <DocumentPanel title="Comments" onClose={closePanel}>
            <div ref={setComments} />
          </DocumentPanel>
        )}
        {panel &&
          panel !== "Comments" &&
          (!provider || !isConnected ? (
            <DocumentPanel title={panel} onClose={closePanel}>
              <PanelNotice title={isConnecting || !provider ? "Connecting…" : "You're offline"}>
                {isConnecting || !provider
                  ? "Waiting for the document server."
                  : `Reconnect to see ${panel.toLowerCase()}. You can still edit offline.`}
              </PanelNotice>
            </DocumentPanel>
          ) : panel === "Authorship" ? (
            <AttributionPanel
              embedded={embedded}
              provider={provider}
              selectedMilestone={selectedMilestone}
              onClose={closePanel}
            />
          ) : (
            <MilestonePanel
              onChangeSelectedMilestone={(milestone) => {
                setSelectedMilestone(milestone);
                if (embedded || window.innerWidth < 1024) closePanel();
              }}
              selectedMilestone={selectedMilestone}
              provider={provider}
              onClose={closePanel}
            />
          ))}
      </div>
      {embedded && (
        <footer className="embed-tools">
          {panelButtons}
          {devtools}
        </footer>
      )}
      {inspecting && (
        <section
          className="inspector"
          aria-label="Teleportal DevTools"
          data-expanded={expanded}
          onKeyDown={(e) => {
            if (e.key === "Escape") setInspecting(false);
          }}
        >
          <header>
            <strong>Teleportal DevTools</strong>
            <span>Scroll right for details →</span>
            {!embedded && (
              <button title={expanded ? "Dock" : "Expand"} onClick={() => setExpanded(!expanded)}>
                <Icon name="expand" />
              </button>
            )}
            <button autoFocus title="Close DevTools" onClick={() => setInspecting(false)}>
              <Icon name="close" />
            </button>
          </header>
          <div className="inspector-scroll">{createElement("teleportal-devtools")}</div>
        </section>
      )}
    </div>
  );
}
