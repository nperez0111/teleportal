import { createTeleportalDevtools } from "teleportal/devtools/tanstack-devtools";

const devtools = createTeleportalDevtools();
document.getElementById("devtools")!.appendChild(devtools);

import { Provider } from "teleportal/providers";
import { createTokenManager } from "teleportal/token";
import {
  syncPlugin,
  yCursorPlugin,
  yUndoPlugin,
  undoCommand,
  redoCommand,
  configureYProsemirror,
} from "@y/prosemirror";
import { UndoManager } from "@y/y";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { schema } from "prosemirror-schema-basic";
import { exampleSetup } from "prosemirror-example-setup";
import { keymap } from "prosemirror-keymap";

// just for illustration, we create the token on the client
// in production, you would generate the token on the server and send it to the client
const tokenManager = createTokenManager({
  secret: "your-secret-key-here",
  expiresIn: 3600, // 1 hour
  issuer: "my-collaborative-app",
});

// create a JWT token for the user
const token = await tokenManager.createToken(
  // user id
  "nick",
  // room id (multi-tenant)
  "docs",
  // document access patterns and permissions
  [
    // allow the user to have full access to all documents
    { pattern: "*", permissions: ["admin"] },
  ],
);

const provider = await Provider.create({
  url: `${window.location.origin}/?token=${token}`,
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
