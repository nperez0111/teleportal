/**
 * Browser client, bundled locally (`bun run build:client`) so the wire
 * protocol always matches the server built from this repo.
 */
import { UndoManager } from "@y/y";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { schema } from "prosemirror-schema-basic";
import { exampleSetup } from "prosemirror-example-setup";
import { keymap } from "prosemirror-keymap";
import {
  configureYProsemirror,
  redoCommand,
  undoCommand,
  yCursorPlugin,
  syncPlugin,
  yUndoPlugin,
} from "@y/prosemirror";

import { Provider } from "teleportal/providers";

// WebSocket with automatic HTTP/SSE fallback; both land on /api.
// This demo skips end-to-end encryption — see teleportal/encryption-key for
// the real thing (it runs fine on workerd).
const provider = await Provider.create({
  url: `${window.location.origin}/api`,
  document: "test",
  encryptionKey: false,
});

await provider.synced;

const type = provider.doc.get("prosemirror");

const editor = document.createElement("div");
editor.setAttribute("id", "editor");
const editorContainer = document.createElement("div");
editorContainer.insertBefore(editor, null);
const undoManager = new UndoManager(type, { trackedOrigins: new Set() });
const prosemirrorView = new EditorView(editor, {
  state: EditorState.create({
    schema,
    plugins: [
      syncPlugin(),
      yCursorPlugin(provider.awareness),
      yUndoPlugin(undoManager),
      keymap({
        "Mod-z": undoCommand,
        "Mod-y": redoCommand,
        "Mod-Shift-z": redoCommand,
      }),
    ].concat(exampleSetup({ schema, history: false })),
  }),
});
configureYProsemirror({ ytype: type })(prosemirrorView.state, prosemirrorView.dispatch);
document.body.insertBefore(editorContainer, null);

setTimeout(() => {
  prosemirrorView.focus();
});
