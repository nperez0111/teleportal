import { useState, useEffect, useRef } from "react";
import { Icon } from "./icon";
import { Sidebar } from "./sidebar";
import { DocumentEditor } from "./documentEditor";
import { fileService } from "../services/fileService";

function PageFinder({ select, close }: { select: (id: string) => void; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const pages = fileService.documents.filter((page) =>
    page.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const active = pages.find((page) => page.id === highlightedId) ?? pages[0];
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    dialog.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active?.id]);
  function open(id: string) {
    dialog.current?.close();
    select(id);
  }
  return (
    <dialog
      ref={dialog}
      className="page-finder"
      aria-label="Find a page"
      onClose={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <header>
        <Icon name="search" />
        <input
          autoFocus
          aria-label="Search pages"
          role="combobox"
          aria-expanded="true"
          aria-controls="page-results"
          aria-activedescendant={active && `result-${active.id}`}
          placeholder={`Search ${fileService.active?.name || "pages"}…`}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlightedId(null);
          }}
          onKeyDown={(e) => {
            if (!active || e.nativeEvent.isComposing) return;
            if (e.key === "Enter") open(active.id);
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const next = pages.indexOf(active) + (e.key === "ArrowDown" ? 1 : -1);
              setHighlightedId(pages[(next + pages.length) % pages.length].id);
            }
          }}
        />
        <button aria-label="Close search" onClick={() => dialog.current?.close()}>
          <Icon name="close" />
        </button>
      </header>
      <div role="listbox" id="page-results">
        {pages.map((page) => (
          <button
            key={page.id}
            role="option"
            tabIndex={-1}
            id={`result-${page.id}`}
            aria-selected={page === active}
            onClick={() => open(page.id)}
          >
            {page.encryption ? <Icon name="lock" /> : page.icon || <Icon name="page" />}
            <span className="truncate">{page.name}</span>
            {page.parentId && (
              <small className="truncate">{fileService.getDocument(page.parentId)?.name}</small>
            )}
            {page === active && <kbd>↵</kbd>}
          </button>
        ))}
        {!active && <p>No pages found</p>}
      </div>
      <footer>
        ↑ ↓ Navigate<span>↵ Open page</span>
        <span>Esc Close</span>
      </footer>
    </dialog>
  );
}

export function Shell({ embedded: shouldHideSidebar }: { embedded: boolean }) {
  const [finding, setFinding] = useState(false);
  const [requested, setRequested] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(
    !shouldHideSidebar && window.innerWidth >= 768,
  );
  const [mobile, setMobile] = useState(window.innerWidth < 768);
  const [, refresh] = useState(0);
  useEffect(() => {
    const off = fileService.on("documents", () => refresh((n) => n + 1));
    const wide = matchMedia("(min-width: 768px)");
    const resize = () => {
      setMobile(!wide.matches);
      setIsSidebarOpen(!shouldHideSidebar && wide.matches);
    };
    function shortcut(e: KeyboardEvent) {
      if (shouldHideSidebar) return;
      if (
        !fileService.pageOnly &&
        !e.defaultPrevented &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k"
      ) {
        e.preventDefault();
        setFinding(true);
      }
      if (
        e.key === "Escape" &&
        !wide.matches &&
        !document.querySelector(":popover-open, dialog[open]")
      )
        setIsSidebarOpen(false);
    }
    wide.addEventListener("change", resize);
    window.addEventListener("keydown", shortcut);
    return () => {
      off();
      wide.removeEventListener("change", resize);
      window.removeEventListener("keydown", shortcut);
    };
  }, [shouldHideSidebar]);

  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    fileService
      .load()
      .then((id) => {
        setRequested(id);
        setReady(true);
      })
      .catch(() => setError("Could not open this workspace. Reload to try again."));
  }, []);

  const page = ready ? (fileService.getDocument(requested) ?? fileService.documents[0]) : undefined;
  const currentDocumentId = page?.id ?? null;
  useEffect(() => {
    if (!currentDocumentId) return;
    setError("");
    fileService.prepare(currentDocumentId).catch((err) => setError(err.message));
  }, [currentDocumentId]);

  const handleDocumentSelect = (documentId: string | null) => {
    setRequested(documentId);
    fileService.saveCurrentDocumentId(documentId);
    // Close sidebar on mobile after selecting a document
    if (documentId && mobile) {
      setIsSidebarOpen(false);
    }
  };

  const toggleSidebar = () => {
    setIsSidebarOpen(!isSidebarOpen);
  };

  const closeSidebar = () => {
    setIsSidebarOpen(false);
  };

  return (
    <div
      className="flex h-full bg-white dark:bg-gray-950 relative"
      data-embedded={shouldHideSidebar}
    >
      {ready && finding && (
        <PageFinder select={handleDocumentSelect} close={() => setFinding(false)} />
      )}
      {!shouldHideSidebar && isSidebarOpen && ready && (
        <>
          <div
            className="md:hidden fixed inset-0 bg-black/40 z-30"
            onClick={closeSidebar}
            aria-label="Close sidebar"
          />
          <Sidebar
            onSearch={() => setFinding(true)}
            currentDocumentId={currentDocumentId}
            onDocumentSelect={handleDocumentSelect}
            onClose={closeSidebar}
          />
        </>
      )}
      <main className="flex-1 overflow-hidden" inert={ready && isSidebarOpen && mobile}>
        {error || !ready || (page?.encryption && !page.wrappingKey && !page.encryptedKey) ? (
          <div className="empty-workspace">{error || "Opening…"}</div>
        ) : (
          <DocumentEditor
            document={page}
            onSelect={handleDocumentSelect}
            isSidebarOpen={isSidebarOpen}
            toggleSidebar={shouldHideSidebar ? undefined : toggleSidebar}
          />
        )}
      </main>
    </div>
  );
}
