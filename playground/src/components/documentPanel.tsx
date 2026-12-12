import type { ReactNode } from "react";

export type PanelName = "Comments" | "Authorship" | "Versions";

export function DocumentPanel({
  title,
  onClose,
  actions,
  children,
}: {
  title: PanelName;
  onClose: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <aside className="document-panel" aria-label={title}>
      <header>
        <button
          type="button"
          className="panel-back"
          onClick={onClose}
          aria-label={`Close ${title.toLowerCase()} panel`}
          title="Back to document"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 12H4m7-7-7 7 7 7" />
          </svg>
        </button>
        <h2>{title}</h2>
        {actions}
      </header>
      <div className="panel-content">{children}</div>
    </aside>
  );
}

export function PanelNotice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="panel-notice" role="status">
      <strong>{title}</strong>
      <p>{children}</p>
    </div>
  );
}
