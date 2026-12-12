import { withCollaboration, yXmlFragmentToBlocks, YjsThreadStore } from "@blocknote/core/yjs";
import { BlockNoteSchema, createCodeBlockSpec } from "@blocknote/core";
import { CommentsExtension, DefaultThreadStoreAuth } from "@blocknote/core/comments";
import { filterSuggestionItems } from "@blocknote/core/extensions";
import { codeBlockOptions, syntaxHighlighter } from "@blocknote/code-block";
import { createReactDiagramBlockSpec, getDiagramSlashMenuItems } from "@blocknote/diagram-block";
import { en } from "@blocknote/core/locales";
import { BlockNoteView, components } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import {
  type ComponentProps,
  ComponentsContext,
  FloatingComposerController,
  PortalElementOverride,
  getDefaultReactSlashMenuItems,
  SuggestionMenuController,
  ThreadsSidebar,
  useThreads,
  useCreateBlockNote,
} from "@blocknote/react";
import { createPortal } from "react-dom";
import { PanelNotice } from "./documentPanel";
import { colorForUser } from "../utils/identity";
import { type ReactNode, use, useEffect, useState } from "react";
import { Icon } from "./icon";
import { fileService, type Document } from "../services/fileService";
import { Milestone } from "teleportal";

import * as Y from "yjs";
import type { PlaygroundProvider } from "../utils/providers";

const schema = BlockNoteSchema.create().extend({
  blockSpecs: {
    codeBlock: createCodeBlockSpec(codeBlockOptions),
    diagram: createReactDiagramBlockSpec(),
  },
});
type Block = typeof schema.Block;

const starters = [
  ["heading", "Heading", "heading"],
  ["check", "To-do list", "checkListItem"],
  ["list", "Bulleted list", "bulletListItem"],
  ["code", "Code", "codeBlock"],
  ["diagram", "Diagram", "diagram"],
] as const;

function emptyParagraph(blocks: Block[]) {
  const first = blocks[0];
  return blocks.length === 1 &&
    first.type === "paragraph" &&
    !first.content.length &&
    !first.children.length
    ? first
    : undefined;
}

function examplePage(): (typeof schema.PartialBlock)[] {
  return [
    { type: "heading", props: { level: 2 }, content: "How a shared page works" },
    {
      type: "paragraph",
      content:
        "Each writer edits a local copy. Teleportal syncs changes between them, even after a spell offline.",
    },
    { type: "diagram", content: "graph LR\n    A[Maya] <--> B[Teleportal] <--> C[Alex]" },
    { type: "paragraph", content: "Both editors use the same fragment in the page’s Y.Doc:" },
    {
      type: "codeBlock",
      props: { language: "typescript" },
      content: 'const fragment = provider.doc.getXmlFragment("document");',
    },
    { type: "heading", props: { level: 3 }, content: "Try it together" },
    { type: "checkListItem", content: "Open a second tab from Share." },
    { type: "checkListItem", content: "Select a sentence and add a comment." },
    { type: "checkListItem", content: "Click the diagram to rename a collaborator." },
  ];
}

function avatarUrl(id: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="${colorForUser(id)}"/><text x="16" y="21" text-anchor="middle" font-family="sans-serif" font-size="15">&#${id.codePointAt(0)};</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// ThreadsSidebar mounts its reply editor when the card receives focus.
function SidebarThreadCard(props: ComponentProps["Comments"]["Card"]) {
  return (
    <components.Comments.Card {...props}>
      {props.children}
      {!props.selected && (
        <button
          type="button"
          className="thread-reply"
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            const card = event.currentTarget.closest<HTMLElement>(".bn-thread");
            card?.focus();
            requestAnimationFrame(() =>
              card
                ?.querySelector<HTMLElement>(".bn-thread-composer [contenteditable=true]")
                ?.focus(),
            );
          }}
        >
          Reply
        </button>
      )}
    </components.Comments.Card>
  );
}

const sidebarComponents = {
  ...components,
  Comments: { ...components.Comments, Card: SidebarThreadCard },
};

function Discussion({ embedded }: { embedded: boolean }) {
  const threads = useThreads();
  const theme = embedded || matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  const [filter, setFilter] = useState<"open" | "resolved">("open");
  const counts = { open: 0, resolved: 0 };
  for (const thread of threads.values()) counts[thread.resolved ? "resolved" : "open"]++;
  return (
    <>
      <div className="thread-tabs">
        {(["open", "resolved"] as const).map((tab) => (
          <button key={tab} aria-pressed={filter === tab} onClick={() => setFilter(tab)}>
            {tab === "open" ? "Open" : "Resolved"} · {counts[tab]}
          </button>
        ))}
      </div>
      {counts[filter] === 0 ? (
        <PanelNotice title={`No ${filter} comments`}>
          {filter === "open"
            ? "Select text on the page and choose Comment in the floating toolbar."
            : "Resolved discussions will appear here."}
        </PanelNotice>
      ) : (
        <div
          className={`bn-root bn-container bn-mantine discussion ${theme}`}
          data-color-scheme={theme}
          data-mantine-color-scheme={theme}
        >
          <PortalElementOverride target={document.body}>
            <ComponentsContext.Provider value={sidebarComponents}>
              <ThreadsSidebar filter={filter} />
            </ComponentsContext.Provider>
          </PortalElementOverride>
        </div>
      )}
    </>
  );
}

interface EditorProps {
  comments: HTMLDivElement | null;
  page: Document;
  welcome?: (insertExample: () => void) => ReactNode;
  embedded: boolean;
  onExitPreview: () => void;
  selectedMilestone: Milestone | null;
  provider: PlaygroundProvider;
  user: {
    /**
     * The name of the user.
     */
    name: string;
    /**
     * A hex color code for the user's color.
     */
    color: string;
  };
}

export function Editor({
  comments,
  provider,
  user,
  selectedMilestone,
  page,
  welcome,
  embedded,
  onExitPreview,
}: EditorProps) {
  use(provider.loaded);
  const [threadStore] = useState(
    () =>
      new YjsThreadStore(
        user.name,
        provider.doc.getMap("threads"),
        new DefaultThreadStoreAuth(user.name, "editor"),
      ),
  );
  const editor = useCreateBlockNote({
    schema,
    dictionary: {
      ...en,
      placeholders: {
        ...en.placeholders,
        comment_reply: "Write a reply…",
        emptyDocument: embedded
          ? "Start typing, or use / for blocks"
          : "Start writing, or type / for commands",
      },
    },
    ...withCollaboration({
      extensions: [
        syntaxHighlighter,
        CommentsExtension({
          threadStore,
          resolveUsers: async (ids) =>
            ids.map((id) => ({
              id,
              username: id,
              avatarUrl: avatarUrl(id),
            })),
        }),
      ],
      collaboration: {
        fragment: provider.doc.getXmlFragment("document"),
        user,
        provider,
      },
    }),
    domAttributes: {
      editor: {
        class: "w-full",
        "aria-label": `Edit ${page.name} as ${user.name}`,
        style: "",
      },
    },
    async uploadFile(file, blockId) {
      try {
        const fileId = await provider.rpc.files.upload(file, { fileId: blockId });

        return `teleportal://${fileId}`;
      } catch (error) {
        console.error("Error uploading file:", error);
        return {};
      }
    },
    resolveFileUrl: fileResolver(provider),
  });

  const [empty, setEmpty] = useState(false);
  useEffect(() => {
    const check = () => setEmpty(!!emptyParagraph(editor.document));
    check();
    return editor.onChange(check);
  }, [editor]);
  function insertExample() {
    const first = emptyParagraph(editor.document);
    if (first) editor.replaceBlocks([first], examplePage());
  }
  return (
    <div
      className="writing"
      style={{ paddingTop: embedded && !selectedMilestone ? 20 : undefined }}
    >
      {selectedMilestone ? (
        <div className="sheet-heading" data-preview="true">
          <h1 className="truncate">
            Read-only ·{" "}
            {selectedMilestone.name || new Date(selectedMilestone.createdAt).toLocaleString()}
          </h1>
          <button type="button" onClick={onExitPreview}>
            Back to live
          </button>
        </div>
      ) : embedded ? null : fileService.pageOnly ? (
        <div className="sheet-heading">
          <h1 className="truncate">
            {page.icon} {page.name}
          </h1>
          <button onClick={() => editor.focus()}>
            <Icon name="edit" />
            Edit
          </button>
        </div>
      ) : (
        <div className="title-block">
          <button
            popoverTarget="page-icons"
            className="page-icon"
            title="Change page icon"
            onClick={(event) => {
              const button = event.currentTarget;
              const rect = button.getBoundingClientRect();
              const picker = button.popoverTargetElement as HTMLElement;
              picker.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - 208))}px`;
              picker.style.top = `${rect.bottom + 120 <= innerHeight ? rect.bottom + 4 : Math.max(8, rect.top - 116)}px`;
            }}
          >
            {page.icon || "📄"}
          </button>
          <div popover="auto" id="page-icons">
            {["📄", "👋", "🌱", "💡", "📝", "📚", "🚀", "✨", "🦜", "🪴", "☕", "🎨"].map(
              (icon) => (
                <button
                  key={icon}
                  popoverTarget="page-icons"
                  popoverTargetAction="hide"
                  onClick={() => fileService.updateDocument(page.id, { icon })}
                >
                  {icon}
                </button>
              ),
            )}
          </div>
          <textarea
            key={page.name}
            rows={1}
            aria-label="Page title"
            placeholder="Untitled"
            defaultValue={page.name === "Untitled" ? "" : page.name}
            autoFocus={page.name === "Untitled"}
            onBlur={(e) => {
              const name = e.target.value.trim().replace(/\s+/g, " ") || "Untitled";
              if (name !== page.name) void fileService.updateDocument(page.id, { name });
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
                editor.setTextCursorPosition(editor.document[0], "start");
                editor.focus();
              }
              if (e.key === "Escape") {
                e.currentTarget.value = e.currentTarget.defaultValue;
                e.currentTarget.blur();
              }
            }}
          />
        </div>
      )}
      {selectedMilestone && (
        <SnapshotPreview
          key={selectedMilestone.id}
          milestone={selectedMilestone}
          source={editor}
          provider={provider}
          embedded={embedded}
        />
      )}
      <div className="live-body" hidden={!!selectedMilestone}>
        {empty &&
          !embedded &&
          (welcome?.(insertExample) || (
            <div className="starters">
              {starters.map(([icon, label, type]) => (
                <button
                  key={type}
                  onClick={() => {
                    const first = editor.document[0];
                    if (type === "diagram") {
                      editor.updateBlock(first, {
                        type,
                        content: "graph LR\n    A[Editor] --> B[Teleportal] --> C[Collaborator]",
                      });
                      return;
                    }
                    editor.updateBlock(first, { type });
                    editor.setTextCursorPosition(first.id);
                    editor.focus();
                  }}
                >
                  <Icon name={icon} />
                  {label}
                </button>
              ))}
              <button onClick={insertExample}>
                <Icon name="page" />
                Example page
              </button>
            </div>
          ))}
        <BlockNoteView
          theme={embedded ? "dark" : undefined}
          editor={editor}
          comments={!comments && !selectedMilestone}
          slashMenu={false}
          className="h-full w-full"
        >
          <SuggestionMenuController
            triggerCharacter="/"
            getItems={async (query) =>
              filterSuggestionItems(
                [...getDefaultReactSlashMenuItems(editor), ...getDiagramSlashMenuItems(editor)],
                query,
              )
            }
          />
          {comments && (
            <>
              <FloatingComposerController />
              {createPortal(<Discussion embedded={embedded} />, comments)}
            </>
          )}
        </BlockNoteView>
      </div>
    </div>
  );
}

function fileResolver(provider: PlaygroundProvider) {
  return async (url: string) => {
    if (url.startsWith("teleportal://")) {
      const fileId = url.split("://")[1];
      const file = await provider.rpc.files.download(fileId);
      return URL.createObjectURL(file);
    }
    return url;
  };
}

// Keep the collaborative editor mounted while browsing immutable snapshots.
function SnapshotPreview({
  milestone,
  source,
  provider,
  embedded,
}: {
  milestone: Milestone;
  source: typeof schema.BlockNoteEditor;
  provider: PlaygroundProvider;
  embedded: boolean;
}) {
  const [blocks, setBlocks] = useState<Block[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    milestone
      .fetchSnapshot()
      .then((snapshot) => {
        if (!active) return;
        const doc = new Y.Doc();
        try {
          Y.applyUpdateV2(doc, snapshot);
          const fragment = doc.getXmlFragment("document");
          setBlocks(fragment.length ? yXmlFragmentToBlocks(source, fragment) : []);
        } finally {
          doc.destroy();
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [milestone, source]);
  if (failed)
    return (
      <p role="alert" className="p-4">
        Could not open this version.
      </p>
    );
  if (!blocks)
    return (
      <p role="status" className="p-4">
        Opening preview…
      </p>
    );
  if (!blocks.length) return <p className="p-4">This version is empty.</p>;
  return <ReadOnlyEditor blocks={blocks} provider={provider} embedded={embedded} />;
}

function ReadOnlyEditor({
  blocks,
  provider,
  embedded,
}: {
  blocks: Block[];
  provider: PlaygroundProvider;
  embedded: boolean;
}) {
  const editor = useCreateBlockNote({
    schema,
    extensions: [syntaxHighlighter],
    initialContent: blocks,
    resolveFileUrl: fileResolver(provider),
  });
  return <BlockNoteView editable={false} theme={embedded ? "dark" : undefined} editor={editor} />;
}
