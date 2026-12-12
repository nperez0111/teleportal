import type { ConnectionInfo } from "../utils/useConnectionState";

export function ConnectionToggle({ connection }: { connection: ConnectionInfo }) {
  const { isConnected, isConnecting, isErrored, bufferedMessageCount, toggle } = connection;
  const status = isConnecting
    ? "Connecting…"
    : isConnected
      ? "Online"
      : isErrored
        ? "Disconnected"
        : "Offline";
  return (
    <>
      <button
        className="sync"
        popoverTarget="sync-info"
        title="Sync settings"
        data-online={isConnected}
      >
        <span className="connection" data-online={isConnected}>
          {status}
        </span>
      </button>
      <div popover="auto" id="sync-info" className="tool-menu">
        <strong>{isConnected ? "Live sync" : status}</strong>
        <p>
          {isConnected
            ? "Changes sync as you type. Go offline to try editing locally."
            : "Keep writing. Your changes will sync when you reconnect."}
        </p>
        {bufferedMessageCount > 0 && <p role="status">{bufferedMessageCount} queued</p>}
        <button
          disabled={isConnecting}
          onClick={toggle}
          popoverTarget="sync-info"
          popoverTargetAction="hide"
        >
          {isConnected ? "Go offline" : "Reconnect"}
        </button>
      </div>
    </>
  );
}
