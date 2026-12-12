import { DocumentPanel, PanelNotice } from "./documentPanel";
import { useState, useEffect } from "react";
import type { Milestone } from "teleportal";
import type { PlaygroundProvider } from "../utils/providers";

interface MilestonePanelProps {
  onChangeSelectedMilestone: (milestone: Milestone | null) => void;
  selectedMilestone: Milestone | null;
  provider: PlaygroundProvider;
  onClose: () => void;
}

export function MilestonePanel({
  onChangeSelectedMilestone,
  selectedMilestone,
  provider,
  onClose,
}: MilestonePanelProps) {
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Milestone | "new" | null>(null);
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    provider.rpc.milestones
      .list()
      .then((list) => {
        if (active) setMilestones(list.sort((a, b) => b.createdAt - a.createdAt));
      })
      .catch(() => {
        if (active) setError("Could not load versions. Try refreshing.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [provider, revision]);

  const save = async (value: string) => {
    if (!editing || saving) return;
    const name = value.trim();
    if (editing !== "new" && !name) {
      setError("Enter a version name.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editing === "new") {
        const created = await provider.rpc.milestones.create(name || undefined);
        setMilestones((prev) => [created, ...prev]);
      } else {
        const updated = await provider.rpc.milestones.updateName(editing.id, name);
        setMilestones((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        if (selectedMilestone?.id === updated.id) onChangeSelectedMilestone(updated);
      }
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save version.");
    } finally {
      setSaving(false);
    }
  };

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();

    if (isToday) {
      return `Today at ${date.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })}`;
    }

    return date.toLocaleDateString([], {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  return (
    <DocumentPanel
      title="Versions"
      onClose={onClose}
      actions={
        !editing && (
          <>
            <button
              title="Refresh versions"
              aria-label="Refresh versions"
              disabled={loading}
              onClick={() => setRevision(revision + 1)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 11a9 9 0 1 1 2 7M3 5v6h6" />
              </svg>
            </button>
            {!selectedMilestone && (
              <button
                className="primary-action"
                disabled={loading || (!!error && !milestones.length)}
                onClick={() => setEditing("new")}
              >
                + Save version
              </button>
            )}
          </>
        )
      }
    >
      {error && <p role="alert">{error}</p>}
      {editing ? (
        <form
          className="panel-form"
          onSubmit={(event) => {
            event.preventDefault();
            save(String(new FormData(event.currentTarget).get("name")));
          }}
        >
          <label htmlFor="version-name">
            {editing === "new" ? "Save the current document" : "Rename version"}
          </label>
          <input
            id="version-name"
            name="name"
            autoFocus
            defaultValue={editing === "new" ? "" : editing.name}
            placeholder={editing === "new" ? "Version name (optional)" : "Version name"}
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setEditing(null);
              setError(null);
            }}
          >
            Cancel
          </button>
          <button className="primary-action" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </button>
        </form>
      ) : loading ? (
        <p role="status">Loading versions…</p>
      ) : (
        <>
          <div className="panel-line live-version">
            <span className="live-dot" /> <strong>Live document</strong>
            {selectedMilestone ? (
              <button disabled={loading} onClick={() => onChangeSelectedMilestone(null)}>
                Back to live
              </button>
            ) : (
              <small>Current</small>
            )}
          </div>
          {milestones.length === 0 ? (
            !error && (
              <PanelNotice title="No saved versions yet">
                Save a version to revisit this draft as you edit. Previews never change the live
                document.
              </PanelNotice>
            )
          ) : (
            <section>
              <h3>
                Saved versions <small>{milestones.length}</small>
              </h3>
              {milestones.map((item, index) => {
                const name = item.name || `Version ${milestones.length - index}`;
                const selected = selectedMilestone?.id === item.id;
                return (
                  <div key={item.id} className="version-row" data-selected={selected}>
                    <button
                      disabled={loading}
                      onClick={() => onChangeSelectedMilestone(item)}
                      title={`Preview ${name}`}
                      aria-current={selected}
                    >
                      <span className="version-marker" />
                      <span className="truncate">
                        <strong className="block truncate">{name}</strong>
                        <small>{formatDate(item.createdAt)}</small>
                      </span>
                      <span>{selected ? "Viewing" : "Preview"}</span>
                    </button>
                    <button
                      title={`Rename ${name}`}
                      aria-label={`Rename ${name}`}
                      disabled={loading}
                      onClick={() => {
                        setError(null);
                        setEditing(item);
                      }}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="m4 16 13-13 4 4-13 13-5 1zM14 6l4 4" />
                      </svg>
                    </button>
                  </div>
                );
              })}
            </section>
          )}
        </>
      )}
    </DocumentPanel>
  );
}
