import { useEffect, useState } from "react";
import { CaptureUpdateAction, Excalidraw } from "@excalidraw/excalidraw";
import type {
  BinaryFileData,
  Collaborator,
  ExcalidrawImperativeAPI,
  SocketId,
} from "@excalidraw/excalidraw/types";
import type { Provider } from "teleportal/providers";
import "@excalidraw/excalidraw/index.css";

type Element = ReturnType<ExcalidrawImperativeAPI["getSceneElementsIncludingDeleted"]>[number];

export function Whiteboard({ provider }: { provider: Provider }) {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const { doc, awareness } = provider;
  useEffect(() => {
    if (!api) return;
    // Keep tombstones so a stale scene cannot resurrect a removed element.
    const elements = doc.get("elements");
    const assets = doc.get("assets");
    const render = () => {
      const files = Object.values(assets.getAttrs()) as BinaryFileData[];
      api.addFiles(files.filter((file) => !api.getFiles()[file.id]));
      const scene = Object.values(elements.getAttrs()) as Element[];
      scene.sort((a, b) =>
        a.index === b.index ? a.id.localeCompare(b.id) : (a.index ?? "") < (b.index ?? "") ? -1 : 1,
      );
      api.updateScene({ elements: scene, captureUpdate: CaptureUpdateAction.NEVER });
    };
    const presence = () => {
      const collaborators = new Map<SocketId, Collaborator>();
      for (const [id, state] of awareness.getStates()) {
        if (id !== doc.clientID && state.cursor)
          collaborators.set(String(id) as SocketId, {
            ...state.cursor,
            username: state.user?.name,
          });
      }
      api.updateScene({ collaborators, captureUpdate: CaptureUpdateAction.NEVER });
    };
    const receive = (transaction: import("@y/y").Transaction) => {
      if (
        transaction.origin !== api &&
        (transaction.changed.has(elements) || transaction.changed.has(assets))
      )
        render();
    };
    render();
    presence();
    doc.on("afterTransaction", receive);
    awareness.on("change", presence);
    const unsubscribe = api.onChange((scene, _, files) => {
      doc.transact(() => {
        for (const element of scene) {
          const previous = elements.getAttr(element.id) as Element | undefined;
          if (!previous || element.version > previous.version)
            elements.setAttr(element.id, structuredClone(element));
        }
        for (const file of Object.values(files))
          if (!assets.getAttr(file.id)) assets.setAttr(file.id, file);
      }, api);
    });
    return () => {
      unsubscribe();
      doc.off("afterTransaction", receive);
      awareness.off("change", presence);
      awareness.setLocalStateField("cursor", null);
    };
  }, [api, doc, awareness]);
  return (
    <div style={{ width: "100vw", height: "100vh" }}>
      <Excalidraw
        excalidrawAPI={setApi}
        onPointerUpdate={({ pointer, button }) =>
          awareness.setLocalStateField("cursor", { pointer, button })
        }
      />
    </div>
  );
}
