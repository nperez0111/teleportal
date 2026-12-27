import { DocumentPanel, PanelNotice } from "./documentPanel";
import { useCallback, useEffect, useRef, useState } from "react";
import * as Y from "@y/y";
import type { Milestone } from "teleportal";
import type { ActivityEntry, ContentMap } from "teleportal/attribution";
import { resolveRangeAttribution } from "teleportal/protocols/attribution";
import type { PlaygroundProvider } from "../utils/providers";
import { colorForUser, getIdentity } from "../utils/identity";
import { fileService } from "../services/fileService";

interface AttributionPanelProps {
  embedded?: boolean;
  provider: PlaygroundProvider | null;
  selectedMilestone: Milestone | null;
  onClose: () => void;
}

interface CompositionSlice {
  userId: string;
  chars: number;
}

interface Contribution {
  userId: string;
  edits: number;
}

/** Accumulate, per author, how many characters of `node`'s text they wrote. */
function walkText(
  node: Y.Node,
  map: ContentMap | null,
  byUser: Map<string, number>,
  totals: { total: number },
) {
  let offset = 0;
  for (const op of node.toDelta().children) {
    if (!("insert" in op)) continue;
    if (typeof op.insert === "string") {
      totals.total += op.insert.length;
      if (map)
        for (const seg of resolveRangeAttribution(node, offset, op.insert.length, map)) {
          const userId = seg.userId ?? "unknown";
          byUser.set(userId, (byUser.get(userId) ?? 0) + seg.to - seg.from);
        }
    } else
      for (const child of op.insert)
        if (child instanceof Y.Node) walkText(child, map, byUser, totals);
    offset += op.insert.length;
  }
}

/** Collapse an activity timeline into a per-author edit count. */
function toContributions(activity: ActivityEntry[]): Contribution[] {
  const counts = new Map<string, number>();
  for (const entry of activity) {
    const userId = entry.userId ?? "unknown";
    counts.set(userId, (counts.get(userId) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([userId, edits]) => ({ userId, edits }))
    .sort((a, b) => b.edits - a.edits);
}

function relativeTime(ts: number): string {
  const delta = Date.now() - ts;
  if (delta < 60_000) return "just now";
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)}m ago`;
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)}h ago`;
  return new Date(ts).toLocaleDateString([], {
    month: "short",
    day: "numeric",
  });
}

function Avatar({ userId }: { userId: string }) {
  return (
    <span aria-hidden="true" className="monogram" style={{ backgroundColor: colorForUser(userId) }}>
      {userId.charAt(0).toUpperCase()}
    </span>
  );
}

function Contributors({ entries }: { entries: Contribution[] }) {
  return entries.length ? (
    entries.map(({ userId, edits }) => (
      <div key={userId} className="panel-line">
        <Avatar userId={userId} />
        <strong>{userId}</strong>
        <small>
          {edits} {edits === 1 ? "edit" : "edits"}
        </small>
      </div>
    ))
  ) : (
    <p>No recorded edits.</p>
  );
}

export function AttributionPanel({
  provider,
  selectedMilestone,
  onClose,
  embedded,
}: AttributionPanelProps) {
  const [composition, setComposition] = useState<CompositionSlice[]>([]);
  const [totalChars, setTotalChars] = useState(0);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [milestoneContributors, setMilestoneContributors] = useState<Contribution[] | null>(null);
  const [changeset, setChangeset] = useState<Contribution[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [loading, setLoading] = useState(true);
  const identity = getIdentity();

  const refresh = useCallback(async () => {
    if (!provider) return;
    setError(null);
    try {
      const [map, timeline] = await Promise.all([
        provider.rpc.attribution.getMap(),
        provider.rpc.attribution.getActivity(),
      ]);

      const byUser = new Map<string, number>();
      const totals = { total: 0 };
      walkText(provider.doc.get("document"), map ?? null, byUser, totals);
      const covered = [...byUser.values()].reduce((sum, chars) => sum + chars, 0);
      if (covered < totals.total)
        byUser.set("unknown", (byUser.get("unknown") ?? 0) + totals.total - covered);
      setComposition(
        [...byUser.entries()]
          .map(([userId, chars]) => ({ userId, chars }))
          .sort((a, b) => b.chars - a.chars),
      );
      setTotalChars(totals.total);

      setActivity([...timeline].sort((a, b) => b.from - a.from));
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : "Failed to load attribution");
    } finally {
      setLoading(false);
    }
  }, [provider]);

  const refreshMilestone = useCallback(async () => {
    if (!provider || !selectedMilestone) {
      setMilestoneContributors(null);
      setChangeset(null);
      return;
    }
    try {
      const here = await provider.rpc.attribution.getActivity({ milestone: selectedMilestone.id });
      setMilestoneContributors(toContributions(here));

      // Compare against the milestone created immediately before this one.
      const all = (await provider.rpc.milestones.list()).sort((a, b) => a.createdAt - b.createdAt);
      const idx = all.findIndex((m) => m.id === selectedMilestone.id);
      const prev = idx > 0 ? all[idx - 1] : null;
      if (prev) {
        const delta = await provider.rpc.attribution.getActivity({
          changeset: [prev.id, selectedMilestone.id],
        });
        setChangeset(toContributions(delta));
      } else {
        setChangeset(null);
      }
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : "Failed to load milestone");
    }
  }, [provider, selectedMilestone]);

  // Refresh on open, and live-update (debounced) as the document changes.
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!provider) return;
    refresh().then(refreshMilestone);

    const onUpdate = () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        refresh();
      }, 1200);
    };
    provider.doc.on("updateV2", onUpdate);
    return () => {
      provider.doc.off("updateV2", onUpdate);
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [provider, refresh, refreshMilestone]);

  return (
    <DocumentPanel
      title="Authorship"
      onClose={onClose}
      actions={
        <button
          disabled={loading}
          onClick={() => {
            setLoading(true);
            refresh().then(refreshMilestone);
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 11a9 9 0 1 1 2 7M3 5v6h6" />
          </svg>
          {loading ? "Loading…" : "Refresh"}
        </button>
      }
    >
      {!embedded &&
        (editingName ? (
          <form
            className="panel-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (provider)
                void fileService.switchUser(
                  provider.document,
                  String(new FormData(event.currentTarget).get("name")),
                );
            }}
          >
            <label htmlFor="author-name">Edit as another author</label>
            <input required id="author-name" name="name" defaultValue={identity.name} autoFocus />
            <button type="button" onClick={() => setEditingName(false)}>
              Cancel
            </button>
            <button className="primary-action">Switch user</button>
          </form>
        ) : (
          <div className="panel-line identity-row">
            <Avatar userId={identity.name} />
            <strong>{identity.name}</strong>
            <button onClick={() => setEditingName(true)}>Switch user</button>
          </div>
        ))}
      {error && <p role="alert">{error}</p>}
      {selectedMilestone && (
        <section className="snapshot-authors">
          <h3 className="truncate">{selectedMilestone.name || "Selected version"}</h3>
          {milestoneContributors ? (
            <Contributors entries={milestoneContributors} />
          ) : (
            !error && <p>Loading contributors…</p>
          )}
          {changeset && (
            <>
              <h3>Since the previous version</h3>
              <Contributors entries={changeset} />
            </>
          )}
        </section>
      )}
      {totalChars > 0 ? (
        <section>
          <h3>
            Live document{" "}
            <small>
              {totalChars.toLocaleString()} {totalChars === 1 ? "character" : "characters"}
            </small>
          </h3>
          <div className="author-bar">
            {composition.map(({ userId, chars }) => (
              <span
                key={userId}
                title={`${userId === "unknown" ? "Unattributed" : userId}: ${chars}`}
                style={{
                  width: `${(chars / totalChars) * 100}%`,
                  backgroundColor: colorForUser(userId),
                }}
              />
            ))}
          </div>
          {composition.map(({ userId, chars }) => (
            <div className="panel-line" key={userId}>
              <Avatar userId={userId} />
              <strong>{userId === "unknown" ? "Unattributed" : userId}</strong>
              {userId === identity.name && <small>You</small>}
              <small className="char-count">
                {chars.toLocaleString()} {chars === 1 ? "char" : "chars"}
              </small>
              <b>{Math.round((chars / totalChars) * 100)}%</b>
            </div>
          ))}
        </section>
      ) : (
        !loading &&
        !error && (
          <PanelNotice title="Who wrote what?">
            Type in the document to see each author’s share of the text here.
          </PanelNotice>
        )
      )}
      {activity.length > 0 && (
        <section>
          <h3>Recent activity</h3>
          {activity.slice(0, 40).map((entry, i) => {
            const userId = entry.userId ?? "unknown";
            return (
              <div key={i} className="panel-line activity-line">
                <span style={{ backgroundColor: colorForUser(userId) }} />
                <strong>{userId}</strong> edited
                <small title={new Date(entry.from).toLocaleString()}>
                  {relativeTime(entry.from)}
                </small>
              </div>
            );
          })}
        </section>
      )}
    </DocumentPanel>
  );
}
