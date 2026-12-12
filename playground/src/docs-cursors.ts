import { DirectConnection, Provider, websocketTransport } from "teleportal/providers";

type AwarenessChange = { added: number[]; updated: number[]; removed: number[] };

// The homepage has a private message port to its embedded provider.
window.addEventListener("message", function attach(event) {
  const port = event.ports[0];
  if (event.source !== parent || !port || event.data !== "docs-cursors") return;
  window.removeEventListener("message", attach);

  const connection = new DirectConnection({
    url: location.origin + "/",
    token: { token: document.querySelector<HTMLMetaElement>('meta[name="token"]')!.content },
    transports: [websocketTransport()],
  });
  const provider = new Provider({
    connection,
    encryptionKey: false,
    document: `docs-presence${new URLSearchParams(location.search).get("page")}`,
    enableOfflinePersistence: false,
  });
  const { awareness } = provider;
  port.onmessage = ({ data }) => awareness.setLocalStateField("cursor", data);
  awareness.on("change", ({ added, updated, removed }: AwarenessChange) => {
    for (const id of [...added, ...updated, ...removed]) {
      if (id === awareness.clientID) continue;
      const cursor = awareness.getStates().get(id)?.cursor;
      port.postMessage({ id, cursor });
    }
  });
  window.addEventListener("pagehide", () => {
    port.close();
    provider.destroy();
  });
});
