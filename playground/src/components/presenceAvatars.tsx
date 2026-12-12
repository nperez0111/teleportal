import { useState } from "react";
import { fileService } from "../services/fileService";
import { Icon } from "./icon";
import { usePresence } from "../utils/usePresence";
import { getIdentity, colorForUser } from "../utils/identity";
import type { PlaygroundProvider } from "../utils/providers";

export function PresenceAvatars({
  provider,
  online,
}: {
  provider: PlaygroundProvider | null;
  online: boolean;
}) {
  const peers = usePresence(provider);
  const self = getIdentity().name;
  const [switching, setSwitching] = useState(false);
  const choices = [...new Set([fileService.previousUser, "Maya", "Alex"])].filter(
    (name): name is string => !!name && name !== self,
  );
  function switchTo(name: string) {
    if (provider) void fileService.switchUser(provider.document, name);
  }
  const names = [...new Set([self, ...(online ? peers.map((p) => p.userId) : [])])];
  const avatar = (name: string) => (
    <span className="monogram" style={{ background: colorForUser(name) }}>
      {name[0]?.toUpperCase()}
    </span>
  );
  return (
    <>
      <button
        className="avatars"
        popoverTarget="people"
        title="People on this page"
        aria-label="People on this page"
        onClick={() => setSwitching(false)}
      >
        {names.slice(0, 3).map((name, i) => (
          <span key={i} title={name}>
            {avatar(name)}
          </span>
        ))}
        {names.length > 3 && <span>+{names.length - 3}</span>}
      </button>
      <div popover="auto" id="people" className="tool-menu">
        {switching ? (
          <>
            <strong>Switch user</strong>
            <p>Stay on this page as another author in this tab.</p>
            {choices.map((name) => (
              <button key={name} onClick={() => switchTo(name)}>
                {avatar(name)}
                <span className="truncate">{name}</span>
              </button>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                switchTo(String(new FormData(e.currentTarget).get("name")));
              }}
            >
              <input
                name="name"
                aria-label="Custom user name"
                placeholder="Another name"
                required
                maxLength={60}
                pattern=".*\S.*"
              />
              <div>
                <button type="button" onClick={() => setSwitching(false)}>
                  Cancel
                </button>
                <button type="submit">Switch</button>
              </div>
            </form>
          </>
        ) : (
          <>
            <strong>On this page</strong>
            <button disabled={!provider} onClick={() => setSwitching(true)}>
              {avatar(self)}
              <span className="truncate">{self} (you)</span>
              <small>Switch user</small>
              <Icon name="chevron" />
            </button>
            {names.slice(1).map((name) => (
              <div key={name}>
                {avatar(name)}
                <span className="truncate">{name}</span>
              </div>
            ))}
          </>
        )}
      </div>
    </>
  );
}
