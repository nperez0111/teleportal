import { getIdentity } from "../utils/identity";
import type { PlaygroundProvider } from "../utils/providers";
import type { ConnectionInfo } from "../utils/useConnectionState";
import { usePresence } from "../utils/usePresence";

export function EmbedHeader({
  provider,
  connection,
}: {
  provider: PlaygroundProvider | null;
  connection: ConnectionInfo;
}) {
  const { name, color } = getIdentity();
  const { isConnected, isConnecting, bufferedMessageCount, toggle } = connection;
  const peers = [...new Set(usePresence(provider).map((peer) => peer.userId))].filter(
    (user) => user !== name,
  );
  const connecting = !provider || isConnecting;
  const status = connecting
    ? "Connecting…"
    : isConnected
      ? "Online"
      : (connection.failure ?? "Offline");

  return (
    <header className="embed-header">
      <span className="monogram" aria-hidden="true" style={{ backgroundColor: color }}>
        {name.charAt(0).toUpperCase()}
      </span>
      <div className="min-w-0">
        <strong className="block truncate">{name}</strong>
        <div className="truncate" role="status">
          {isConnected && peers.length > 0
            ? `With ${peers[0]}${peers.length > 1 ? ` +${peers.length - 1}` : ""}`
            : isConnected
              ? "Just you"
              : connecting
                ? "Joining…"
                : bufferedMessageCount
                  ? `${bufferedMessageCount} queued`
                  : "Editing locally"}
        </div>
      </div>
      <span className="connection" role="status" data-online={isConnected}>
        {status}
      </span>
      <button type="button" disabled={connecting} onClick={toggle}>
        {isConnected || connecting ? "Go offline" : "Reconnect"}
      </button>
    </header>
  );
}
