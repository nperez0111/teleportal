export const devtoolsStyles = `
/* ============================================
   Teleportal Devtools - Clean & Dense
   ============================================ */

/* Base */
:host {
  display: block;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
}
:host([hidden]) { display: none; }
.devtools-container {
  all: initial;
  position: relative;
  height: 100%;
  width: 100%;
  display: flex;
  background: var(--dt-bg-secondary);
  font-family: var(--dt-font-sans);
  font-size: 12px;
  line-height: 1.4;
  color: var(--dt-text-primary);
  -webkit-font-smoothing: antialiased;
}

.devtools-container *, .devtools-container *::before, .devtools-container *::after {
  box-sizing: border-box;
}

/* Scrollbar */
.devtools-container ::-webkit-scrollbar { width: 6px; height: 6px; }
.devtools-container ::-webkit-scrollbar-track { background: transparent; }
.devtools-container ::-webkit-scrollbar-thumb { background: var(--dt-border); border-radius: 3px; }
.devtools-container ::-webkit-scrollbar-thumb:hover { background: var(--dt-text-muted); }

/* Layout */
.devtools-flex { display: flex; }
.devtools-flex-col { flex-direction: column; }
.devtools-flex-1 { flex: 1 1 0%; }
.devtools-items-center { align-items: center; }
.devtools-overflow-y-auto { overflow-y: auto; }
.devtools-h-full { height: 100%; }

/* Spacing - Compact */
.devtools-px-2 { padding-left: 6px; padding-right: 6px; }
.devtools-py-1 { padding-top: 3px; padding-bottom: 3px; }
.devtools-py-1\\.5 { padding-top: 4px; padding-bottom: 4px; }
.devtools-p-4 { padding: 12px; }
.devtools-gap-1 { gap: 4px; }
.devtools-gap-1\\.5 { gap: 8px; }
.devtools-gap-2 { gap: 10px; }
.devtools-space-y-0\\.5 > * + * { margin-top: 2px; }
.devtools-space-y-1 > * + * { margin-top: 4px; }
.devtools-space-y-1\\.5 > * + * { margin-top: 6px; }
.devtools-space-y-2 > * + * { margin-top: 8px; }

/* Typography */
.devtools-text-xs { font-size: 11px; line-height: 1.4; }
.devtools-text-[10px] { font-size: 11px; }
.devtools-font-mono { font-family: var(--dt-font-mono); }
.devtools-font-medium { font-weight: 500; }
.devtools-text-center { text-align: center; }

/* Colors */
.devtools-bg-white { background: var(--dt-bg-primary); }
.devtools-text-gray-400, .devtools-text-gray-500 { color: var(--dt-text-muted); }
.devtools-text-gray-600, .devtools-text-gray-700 { color: var(--dt-text-secondary); }
.devtools-text-green-600 { color: var(--dt-success); }
.devtools-text-red-600 { color: var(--dt-error); }

/* Borders */
.devtools-border { border: 1px solid var(--dt-border); }
.devtools-border-b { border-bottom: 1px solid var(--dt-border); }
.devtools-border-gray-200, .devtools-border-gray-300 { border-color: var(--dt-border); }
.devtools-rounded { border-radius: var(--dt-radius); }
.devtools-rounded-full { border-radius: 50%; }

/* Sizing */
.devtools-w-2 { width: 6px; height: 6px; }
.devtools-h-2 { height: 6px; }
.devtools-min-w-[60px] { min-width: 50px; }
.devtools-max-h-24 { max-height: 5rem; }
.devtools-max-h-[60vh] { max-height: 60vh; }

/* Interactive */
.devtools-cursor-pointer { cursor: pointer; }
.devtools-transition-colors { transition: background-color 100ms; }
.devtools-hover\\:bg-gray-50:hover { background: var(--dt-bg-hover); }
.devtools-hover\\:bg-gray-200:hover { background: var(--dt-bg-tertiary); }
.devtools-hover\\:text-gray-900:hover { color: var(--dt-text-primary); }
.devtools-hover\\:underline:hover { text-decoration: underline; }

/* Timeline and connection status */
.devtools-bg-blue-500 { background: var(--dt-info); }
.devtools-bg-green-500 { background: var(--dt-success); }
.devtools-bg-red-500 { background: var(--dt-error); }
.devtools-bg-yellow-500, .devtools-bg-yellow-600 { background: var(--dt-warning); }
.devtools-bg-gray-400 { background: var(--dt-text-muted); }
.devtools-w-2.devtools-h-2.devtools-rounded-full {
  width: 7px;
  height: 7px;
  margin-right: 3px;
}

.devtools-ml-1 { margin-left: 6px; }

/* Form Elements - Compact */
.devtools-input {
  padding: 4px 8px;
  border: 1px solid var(--dt-border);
  border-radius: var(--dt-radius);
  background: var(--dt-bg-primary);
  color: var(--dt-text-primary);
  font-size: 12px;
  font-family: inherit;
}
.devtools-input:focus {
  outline: none;
  border-color: var(--dt-border-focus);
}
.devtools-input::placeholder { color: var(--dt-text-muted); }

.devtools-select {
  padding: 4px 24px 4px 8px;
  border: 1px solid var(--dt-border);
  border-radius: var(--dt-radius);
  background: var(--dt-bg-primary) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3E%3Cpath stroke='%2394a3b8' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='m6 8 4 4 4-4'/%3E%3C/svg%3E") right 4px center/14px no-repeat;
  color: var(--dt-text-primary);
  font-size: 12px;
  font-family: inherit;
  appearance: none;
  cursor: pointer;
}
.devtools-select:focus {
  outline: none;
  border-color: var(--dt-border-focus);
}
.devtools-transport-select {
  padding: 2px 20px 2px 6px;
  font-size: 11px;
  margin-left: 4px;
  min-width: 0;
  width: auto;
}
.devtools-transport-select:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.devtools-checkbox {
  width: 12px;
  height: 12px;
  margin-right: 4px;
  accent-color: var(--dt-info);
  cursor: pointer;
}

/* Buttons - Simple */
.devtools-button {
  padding: 4px 10px;
  font-size: 12px;
  font-weight: 500;
  font-family: inherit;
  border-radius: var(--dt-radius);
  border: none;
  cursor: pointer;
  background: transparent;
  color: var(--dt-text-secondary);
}
.devtools-button:hover {
  background: var(--dt-bg-hover);
  color: var(--dt-text-primary);
}

.devtools-button-primary {
  background: var(--dt-info);
  color: white;
}
.devtools-button-primary:hover {
  background: #2563eb;
}

/* Message list */
.devtools-px-2.devtools-py-1\\.5.devtools-border-b {
  padding: 10px 12px;
  margin: 0;
  border-bottom: 1px solid var(--dt-border);
  background: var(--dt-bg-primary);
  transition: background-color 120ms ease, box-shadow 120ms ease;
}
.devtools-px-2.devtools-py-1\\.5.devtools-border-b:hover {
  background: var(--dt-bg-hover);
}

/* Selected Item */
.devtools-bg-blue-50 {
  background: var(--dt-bg-selected) !important;
  box-shadow: inset 3px 0 0 var(--dt-border-selected);
}

.devtools-ack-indicator {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 18px;
  padding: 0 6px;
  border-radius: 9px;
  font-size: 10px;
  font-weight: 600;
  font-family: var(--dt-font-mono);
  white-space: nowrap;
}

.devtools-ack-fast {
  color: var(--dt-success);
  background: rgba(34, 197, 94, 0.12);
}

.devtools-ack-slow {
  color: var(--dt-warning);
  background: rgba(245, 158, 11, 0.14);
}

.devtools-ack-stalled {
  color: var(--dt-error);
  background: rgba(239, 68, 68, 0.14);
}

/* Document Name */
.devtools-message-doc {
  flex: 1;
  min-width: 0;
  font-family: var(--dt-font-mono);
  font-size: 11px;
  color: var(--dt-text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 2px 0;
}

/* Size */
.devtools-message-size {
  flex-shrink: 0;
  min-width: 50px;
  text-align: right;
  font-size: 10px;
  font-family: var(--dt-font-mono);
  color: var(--dt-text-muted);
  white-space: nowrap;
  opacity: 0.8;
}

/* Timestamp */
.devtools-message-time {
  flex-shrink: 0;
  min-width: 70px;
  text-align: right;
  font-size: 10px;
  font-family: var(--dt-font-mono);
  color: var(--dt-text-muted);
  white-space: nowrap;
  opacity: 0.8;
}

.devtools-list-header-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--dt-text-primary);
  letter-spacing: 0.02em;
  margin: 0;
}

/* Filters Button */
.devtools-filters-button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  margin: 2px 0;
  font-size: 11px;
  font-weight: 500;
  font-family: inherit;
  color: var(--dt-text-secondary);
  background: var(--dt-bg-primary);
  border: 1px solid var(--dt-border);
  border-radius: 3px;
  cursor: pointer;
}

.devtools-filters-button:hover {
  background: var(--dt-bg-hover);
  border-color: var(--dt-text-muted);
}

/* Empty State */
.devtools-p-4.devtools-text-center.devtools-text-xs.devtools-text-gray-500 {
  padding: 40px 16px;
  color: var(--dt-text-muted);
  font-size: 12px;
}

.devtools-h-full.devtools-bg-white.devtools-flex.devtools-items-center.devtools-justify-center {
  background: var(--dt-bg-primary);
}

/* Focus */
.devtools-container *:focus-visible {
  outline: 1px solid var(--dt-border-focus);
  outline-offset: 1px;
}

/* Selection */
.devtools-container ::selection {
  background: var(--dt-info);
  color: white;
}

@media (prefers-reduced-motion: reduce) {
  .devtools-container * { transition: none !important; }
}

/* ============================================
   Message Inspector - Beautiful Layout
   ============================================ */

.devtools-inspector {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--dt-bg-primary);
}

.devtools-inspector-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  background: var(--dt-bg-secondary);
  border-bottom: 1px solid var(--dt-border);
  min-height: 45px;
  box-sizing: border-box;
}

.devtools-inspector-card {
  background: var(--dt-bg-secondary);
  border: 1px solid var(--dt-border);
  border-radius: 6px;
  overflow: hidden;
}

.devtools-inspector-row {
  display: flex;
  align-items: flex-start;
  padding: 8px 10px;
  border-bottom: 1px solid var(--dt-border);
}

.devtools-inspector-row:last-child {
  border-bottom: none;
}

.devtools-inspector-row:hover {
  background: var(--dt-bg-tertiary);
}

.devtools-inspector-label {
  flex-shrink: 0;
  width: 80px;
  font-size: 11px;
  font-weight: 500;
  color: var(--dt-text-muted);
}

.devtools-inspector-value {
  flex: 1;
  min-width: 0;
  font-size: 11px;
  color: var(--dt-text-primary);
  word-break: break-word;
}

.devtools-inspector-value-mono {
  font-family: var(--dt-font-mono);
  font-size: 10px;
}

.devtools-inspector-value-copyable {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.devtools-inspector-value-text {
  flex: 1;
  min-width: 0;
  word-break: break-all;
}

.devtools-inspector-copy-icon {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  color: var(--dt-text-muted);
  background: var(--dt-bg-primary);
  border: 1px solid var(--dt-border);
  border-radius: 3px;
  cursor: pointer;
  opacity: 0;
  transition: opacity 150ms, color 150ms, border-color 150ms;
}

.devtools-inspector-row:hover .devtools-inspector-copy-icon {
  opacity: 1;
}

.devtools-inspector-copy-icon:hover {
  color: var(--dt-info);
  border-color: var(--dt-info);
}

.devtools-inspector-copy-icon.copied {
  color: var(--dt-success);
  border-color: var(--dt-success);
}

/* Payload Section */
/* ============================================
   Header Bar & Tabs
   ============================================ */

.devtools-header-bar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 10px;
  background: var(--dt-bg-secondary);
  border-bottom: 1px solid var(--dt-border);
  min-height: 34px;
}

.devtools-tab-bar {
  display: flex;
  align-items: stretch;
  gap: 2px;
  align-self: stretch;
}

.devtools-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 10px;
  font-size: 11px;
  font-weight: 500;
  font-family: inherit;
  color: var(--dt-text-secondary);
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  cursor: pointer;
}

.devtools-tab:hover {
  color: var(--dt-text-primary);
  background: var(--dt-bg-hover);
}

.devtools-tab-active {
  color: var(--dt-info);
  border-bottom-color: var(--dt-info);
  font-weight: 600;
}

.devtools-tab-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 15px;
  padding: 0 4px;
  font-size: 9px;
  font-weight: 600;
  font-family: var(--dt-font-mono);
  color: var(--dt-text-secondary);
  background: var(--dt-bg-tertiary);
  border-radius: 8px;
}

.devtools-tab-active .devtools-tab-badge {
  color: white;
  background: var(--dt-info);
}

.devtools-connection-status {
  flex-shrink: 0;
}

.devtools-connection-status-clickable {
  padding: 3px 6px;
  border-radius: 4px;
  cursor: pointer;
}

.devtools-connection-status-clickable:hover {
  background: var(--dt-bg-hover);
}

/* ============================================
   Connection panel
   ============================================ */

.devtools-connection-panel-section-title {
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--dt-text-muted);
  margin-bottom: 6px;
}

.devtools-connection-panel-grid {
  display: grid;
  grid-template-columns: 100px 1fr;
  row-gap: 4px;
  column-gap: 10px;
  font-size: 11px;
}

.devtools-connection-panel-stat-label {
  color: var(--dt-text-muted);
  font-weight: 500;
  white-space: nowrap;
}

.devtools-connection-panel-stat-value {
  color: var(--dt-text-primary);
  font-family: var(--dt-font-mono);
  font-size: 10px;
  word-break: break-all;
}

.devtools-connection-panel-timeline {
  display: flex;
  flex-direction: column;
  max-height: 220px;
  overflow-y: auto;
  border: 1px solid var(--dt-border);
  border-radius: 6px;
  background: var(--dt-bg-secondary);
}

.devtools-connection-panel-timeline-row {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 4px 8px;
  font-size: 10px;
}

.devtools-connection-panel-timeline-row + .devtools-connection-panel-timeline-row {
  border-top: 1px solid var(--dt-border);
}

.devtools-connection-panel-timeline-time {
  flex-shrink: 0;
  font-family: var(--dt-font-mono);
  color: var(--dt-text-muted);
}

.devtools-connection-panel-timeline-dot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.devtools-connection-panel-timeline-label {
  flex: 1;
  min-width: 0;
  color: var(--dt-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.devtools-connection-panel-timeline-duration {
  flex-shrink: 0;
  font-family: var(--dt-font-mono);
  color: var(--dt-text-muted);
}

.devtools-connection-panel-empty {
  padding: 14px;
  text-align: center;
  color: var(--dt-text-muted);
  font-size: 11px;
}

/* ============================================
   Documents Tab
   ============================================ */

.devtools-doc-meta {
  flex-shrink: 0;
  font-size: 10px;
  font-family: var(--dt-font-mono);
  color: var(--dt-text-muted);
  white-space: nowrap;
}

.devtools-presence-dot {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.devtools-presence-user {
  flex-shrink: 0;
  font-weight: 600;
  color: var(--dt-text-primary);
}

.devtools-presence-data {
  margin: 6px 0 0 18px;
  padding: 8px;
  background: var(--dt-bg-tertiary);
  border: 1px solid var(--dt-border);
  border-radius: 4px;
  font-family: var(--dt-font-mono);
  font-size: 10px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 30vh;
  overflow-y: auto;
}

.devtools-presence-divider {
  padding: 6px 12px 4px;
  font-size: 9px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--dt-text-muted);
  background: var(--dt-bg-secondary);
  border-bottom: 1px solid var(--dt-border);
}

.devtools-presence-feed-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 12px;
  border-bottom: 1px solid var(--dt-border);
  font-size: 11px;
  color: var(--dt-text-secondary);
}

.devtools-presence-feed-arrow {
  flex-shrink: 0;
  font-weight: 700;
}

.devtools-presence-feed-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ============================================
   RPC Call Groups
   ============================================ */

.devtools-group-chevron {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  color: var(--dt-text-muted);
  background: transparent;
  border: none;
  border-radius: 4px;
  cursor: pointer;
}

.devtools-group-chevron:hover {
  background: var(--dt-bg-tertiary);
  color: var(--dt-text-primary);
}

.devtools-group-parts {
  flex-shrink: 0;
  font-size: 10px;
  font-family: var(--dt-font-mono);
  color: var(--dt-text-muted);
  white-space: nowrap;
}

/* Expanded call members: indented, slightly recessed */
.devtools-child-row .tp-event-title{padding-left:28px}

/* Status pills */
.devtools-status-pill {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 18px;
  padding: 0 7px;
  border-radius: 9px;
  font-size: 10px;
  font-weight: 600;
  font-family: var(--dt-font-mono);
  white-space: nowrap;
}

.devtools-status-pending {
  color: var(--dt-text-muted);
  background: var(--dt-bg-tertiary);
}

.devtools-status-streaming {
  color: var(--dt-info);
  background: rgba(59, 130, 246, 0.12);
}

.devtools-status-success {
  color: var(--dt-success);
  background: rgba(34, 197, 94, 0.12);
}

.devtools-status-error {
  color: var(--dt-error);
  background: rgba(239, 68, 68, 0.14);
}

/* Spinner for pending/streaming calls */
.devtools-spinner {
  width: 9px;
  height: 9px;
  border: 1.5px solid currentColor;
  border-top-color: transparent;
  border-radius: 50%;
  animation: devtools-spin 700ms linear infinite;
}

@keyframes devtools-spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .devtools-spinner { animation: none; opacity: 0.5; }
}

/* Progress bars (file transfers) */
.devtools-progress-wrapper {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.devtools-progress-track {
  width: 64px;
  height: 5px;
  background: var(--dt-bg-tertiary);
  border-radius: 3px;
  overflow: hidden;
}

.devtools-progress-fill {
  height: 100%;
  background: var(--dt-info);
  border-radius: 3px;
  transition: width 200ms ease;
}

.devtools-progress-fill-error {
  background: var(--dt-error);
}

.devtools-progress-label {
  font-size: 10px;
  font-family: var(--dt-font-mono);
  color: var(--dt-text-muted);
  white-space: nowrap;
}

/* Inspector error box */
.devtools-inspector-error-box {
  padding: 10px;
  background: rgba(239, 68, 68, 0.08);
  border: 1px solid rgba(239, 68, 68, 0.25);
  border-radius: 6px;
  color: var(--dt-error);
  font-size: 11px;
  font-family: var(--dt-font-mono);
  word-break: break-word;
}

.devtools-container  {
  container-type: inline-size;
  overflow: hidden;
  flex-direction: row;
  --dt-error: #c33838;
  --dt-border-focus: var(--dt-info);
  --dt-bg-primary: #fff;
  --dt-bg-secondary: #f8f8f7;
  --dt-bg-tertiary: #f1f1ef;
  --dt-bg-hover: #f2f2f0;
  --dt-bg-selected: #eaeae7;
  --dt-border: #eae9e6;
  --dt-text-primary: #37352f;
  --dt-text-secondary: #55544f;
  --dt-text-muted: #74736d;
  --dt-info: var(--teleportal-accent, #23669e);
  --dt-success: #247754;
  --dt-warning: #996009;
  --dt-radius: 5px;
  --dt-border-selected: var(--dt-info);
  --dt-font-sans: -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;
  --dt-font-mono: ui-monospace,"SF Mono",Menlo,monospace;
}
@media(prefers-color-scheme:dark) {
  .devtools-container {
    color-scheme: dark;
    --dt-bg-primary: #191919;
    --dt-bg-secondary: #202020;
    --dt-bg-tertiary: #292929;
    --dt-bg-hover: #2a2a2a;
    --dt-bg-selected: #333332;
    --dt-border: #303030;
    --dt-text-primary: #efefed;
    --dt-text-secondary: #cececb;
    --dt-text-muted: #a1a19e;
    --dt-info: var(--teleportal-accent, #86b8e4);
    --dt-success: #79c6a0;
    --dt-error: #f08d87;
    --dt-warning: #f5bb63;
  }
}
.tp-workspace,.tp-sidebar { display: flex; flex-direction: column; min-width: 0; }
.tp-workspace { flex: 1; background: var(--dt-bg-primary); container-type: inline-size; }
.tp-sidebar { width: 165px; padding: 6px; overflow: auto; border-right: 1px solid var(--dt-border); }
.tp-icon {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.75;
  stroke-linecap: round;
  stroke-linejoin: round;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  color: var(--dt-text-muted);
}
.tp-sidebar .devtools-tab-bar { flex-direction: column; }
.devtools-container .tp-sidebar .devtools-tab,.tp-sidebar .tp-doc {
  display: flex;
  align-items: center;
  gap: 9px;
  border: none;
  border-radius: 5px;
  min-height: 29px;
  padding: 5px 9px;
  font-size: 12px;
  color: var(--dt-text-secondary);
  font-weight: 500;
  flex-shrink: 0;
}
.tp-sidebar .devtools-tab-active,.tp-sidebar .tp-current {
  background: var(--dt-bg-selected);
  color: var(--dt-text-primary);
  font-weight: 600;
}
.tp-sidebar .devtools-tab-badge {
  margin-left: auto;
  background: none;
  color: var(--dt-text-muted);
  font: 11px var(--dt-font-sans);
}
.tp-sidebar .devtools-tab-active .tp-icon { color: inherit; }
.tp-sidebar .tp-doc .tp-name { font: inherit; }
.tp-doc>:last-child { font-size: 9px; margin-left: auto; }
.tp-doc-list { padding-top: 16px; }
.tp-picker {
  display: none;
  max-width: 130px;
  color: inherit;
  background: var(--dt-bg-secondary);
  border: 0;
  border-radius: 4px;
  padding: 4px;
}
.devtools-container .devtools-header-bar {
  min-height: 38px;
  overflow-x: auto;
  white-space: nowrap;
  background: var(--dt-bg-primary);
  gap: 8px;
  padding: 0 16px 0 10px;
}
.tp-page { margin-right: auto; font-size: 13px; font-weight: 550; }
.tp-toggle { display: flex; padding: 5px; }
.tp-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 650;
  letter-spacing: -.25px;
  font-size: 14px;
  padding: 4px 8px 12px;
}
.tp-brand:before {
  content: "T";
  display: grid;
  place-items: center;
  flex: none;
  width: 19px;
  height: 19px;
  color: var(--dt-bg-secondary);
  background: var(--dt-text-primary);
  border-radius: 5px;
  font: bold 15px Georgia,serif;
}
.tp-presence { min-height: 0; flex: 1; }
.tp-peer { display: grid; grid-template-columns: minmax(0,1.3fr) minmax(0,1fr) 120px 100px 100px; }
.tp-peer .devtools-presence-user {
  min-width: 0;
  flex-shrink: 1;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tp-peer.tp-label {
  position: sticky;
  top: 0;
  background: var(--dt-bg-primary);
  border-bottom: 1px solid var(--dt-border);
}
.tp-compact .tp-sidebar { width: 46px; }
.tp-compact .tp-sidebar :is(.devtools-tab span,.tp-doc-list) { display: none; }
.tp-compact .tp-brand { font-size: 0; }
.tp-compact .tp-picker:not([hidden]) { display: block; }
.tp-compact .tp-bar:has(.tp-picker:not([hidden])) .tp-title { display: none; }
@container(max-width:940px) {
  .devtools-container:not(.tp-expanded) .tp-sidebar { width: 46px; }
  .devtools-container:not(.tp-expanded) .tp-sidebar :is(.devtools-tab span,.tp-doc-list) { display: none; }
  .devtools-container:not(.tp-expanded) .tp-brand { font-size: 0; }
  .devtools-container:not(.tp-expanded) .tp-picker:not([hidden]) { display: block; }
  .devtools-container:not(.tp-expanded) .tp-bar:has(.tp-picker:not([hidden])) .tp-title { display: none; }
}
.devtools-container .devtools-tab { font-size: 12px; min-height: 36px; }
.tp-workspace .devtools-tab-active { color: var(--dt-text-primary); border-color: currentColor; }
.tp-blue,.devtools-container [aria-pressed=true] { color: var(--dt-info); }
.tp-ok { color: var(--dt-success); }
.devtools-container .tp-warn { color: var(--dt-warning); }
.tp-health,.tp-doc,.tp-line,.tp-scope,button:has(>.tp-event) {
  font: inherit;
  text-align: left;
  background: transparent;
  color: inherit;
  border: 0;
  cursor: pointer;
  padding: 0;
}
.tp-health { margin-left: auto; color: var(--dt-text-secondary); font-size: 11px; }
.tp-health:hover,.tp-scope { color: var(--dt-info); }
.tp-split {
  display: grid;
  grid-template-columns: clamp(155px,var(--split),max(155px,100% - 285px)) 1px minmax(280px,1fr);
  grid-template-rows: 100%;
  flex: 1;
  min-height: 0;
  overflow: auto;
  background: var(--dt-bg-primary);
}
.tp-split>* { min-width: 0; }
.tp-split.tp-full { grid-template-columns: 100%; }
.tp-full>:not(:first-child),.tp-scope:empty { display: none; }
.tp-handle {
  position: relative;
  background: var(--dt-border);
  cursor: col-resize;
  touch-action: none;
  z-index: 1;
}
.tp-handle:after { content: ""; position: absolute; inset: 0 -3px; }
.tp-handle:hover,.tp-handle:active { background: var(--dt-info); }
.tp-body,.tp-connection { overflow: auto; }
.tp-label,.tp-columns { font-size: 11px; font-weight: 550; color: var(--dt-text-muted); }
.tp-doc-list>.tp-label { margin: 2px 9px 10px; }
.tp-doc { width: 100%; }
.tp-name,.tp-sub,.tp-title,.tp-value,.tp-scope,.tp-event>* {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.tp-sub,.tp-empty { font-size: 11px; color: var(--dt-text-muted); }
.tp-doc:hover,button.tp-line:hover { background: var(--dt-bg-hover); }
.tp-doc.tp-current,.devtools-container [aria-pressed=true] { background: var(--dt-bg-selected); }
.tp-detail,.tp-activity { display: flex; flex-direction: column; min-height: 0; flex: 1; }
.tp-bar,.tp-controls,.tp-event-title,.tp-sync { display: flex; align-items: center; gap: 10px; }
.tp-bar {
  padding: 0 16px;
  border-bottom: 1px solid var(--dt-border);
  min-height: 38px;
  white-space: nowrap;
  overflow-x: auto;
}
.tp-title { font-weight: 650; font-size: 15px; letter-spacing: -.3px; margin-right: 12px; min-width: 50px; }
.tp-bar>button { margin-left: auto; }
.tp-body { padding: 0; }
.tp-recent>.tp-line,.tp-table>div>button:has(>.tp-event) {
  content-visibility: auto;
  contain-intrinsic-block-size: auto 28px;
}
.tp-body>.tp-sync { padding: 8px 16px 0; gap: 8px; }
.tp-body>:is(details,.tp-label:not(.tp-line)) { margin: 8px 16px; }
.tp-sync { font-weight: 600; gap: 14px; }
.tp-sync .tp-sub { font-weight: 400; font-size: 12px; color: var(--dt-text-secondary); }
.tp-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 20px;
  padding: 7px 16px 10px;
  border-bottom: 1px solid var(--dt-border);
}
.tp-metric { display: flex; gap: 6px; align-items: baseline; }
.tp-value { font-size: 12px; font-weight: 500; font-variant-numeric: tabular-nums; }
.tp-line {
  display: grid;
  grid-template-columns: 108px minmax(0,1fr) 106px 80px 80px;
  width: 100%;
  border-bottom: 1px solid var(--dt-border);
  cursor: auto;
}
.tp-line.tp-label { position: sticky; top: 0; background: var(--dt-bg-primary); z-index: 1; }
.tp-line>:nth-child(n+4) { text-align: right; }
button.tp-line,.tp-body summary { cursor: pointer; }
.tp-time,.tp-body details { font: 11px var(--dt-font-mono); color: var(--dt-text-secondary); }
.tp-body summary,.tp-body pre,.tp-empty { padding: 10px; }
.tp-body pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  line-height: 1.55;
  background: var(--dt-bg-secondary);
}
.tp-body :is(.tp-xml,.tp-payload) {
  padding: 8px 12px;
  border: 1px solid var(--dt-border);
  border-radius: 5px;
  font: 12px/21px var(--dt-font-mono);
  overflow-wrap: anywhere;
}
.tp-body :is(.tp-xml,.tp-payload) summary { padding: 0; font: inherit; }
.tp-body :is(.tp-xml,.tp-payload) details { font: inherit; }
.tp-body :is(.tp-xml,.tp-payload) summary:hover,.tp-xml-text:hover { background: var(--dt-bg-hover); }
.tp-xml-tag { color: var(--dt-info); }
.tp-xml details[open]>summary>.tp-xml-fold { display: none; }
.tp-xml details>.tp-xml-children {
  margin-left: 4px;
  padding-left: 14px;
  border-left: 1px solid var(--dt-border);
}
.tp-xml-text,.tp-xml-end,.tp-xml-empty { padding-left: 1.05em; }
.tp-xml-text { white-space: pre-wrap; color: var(--dt-text-primary); }
.tp-filters {
  overflow: auto;
  max-height: 55%;
  flex-shrink: 0;
  white-space: nowrap;
  background: var(--dt-bg-primary);
}
.tp-toolbar { display: flex; align-items: center; gap: 4px; padding: 5px 8px; flex-wrap: wrap; }
.tp-toolbar>.tp-controls:last-child { margin-left: auto; }
.tp-filters fieldset { border: 0; min-width: 0; padding: 4px 10px 8px; margin: 0; }
.tp-filters fieldset .tp-label { margin: 8px 0 4px; }
.tp-method,button.tp-peer {
  font: inherit;
  text-align: left;
  background: none;
  color: inherit;
  border: 0;
  cursor: pointer;
  padding: 0;
  width: 100%;
}
.tp-method { width: auto; }
.tp-handle:focus-visible { background: var(--dt-info); }
.tp-activity button:disabled { opacity: .55; cursor: default; }
.tp-activity [hidden] { display: none; }
@container(max-width:850px) {
  .tp-toolbar .tp-search-box { flex: 1; width: auto; }
  .tp-toolbar>.tp-controls:last-child { gap: 4px; }
  .tp-toolbar>.tp-controls:not(:last-child),.tp-toolbar>.tp-scope,.tp-toolbar>.tp-secondary { order: 1; }
}
.tp-search-box {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 110px;
  width: 240px;
  padding: 0 6px;
  border-radius: 5px;
}
.tp-search-box:focus-within { background: var(--dt-bg-secondary); box-shadow: 0 0 0 1px var(--dt-border); }
.tp-search-box .tp-search {
  border: none;
  background: none;
  width: 100%;
  min-width: 0;
  padding: 5px 0;
  outline: none;
}
.tp-activity .devtools-filters-button { border: 0; border-radius: 5px; font-size: 12px; }
.tp-activity .devtools-button { padding: 5px 7px; white-space: nowrap; }
.tp-workspace .devtools-ack-fast { color: var(--dt-text-secondary); font-weight: 400; }
.tp-activity .devtools-message-doc { color: var(--dt-text-secondary); }
.tp-activity .devtools-list-header-title { color: var(--dt-text-muted); font-weight: 400; font-size: 11px; }
.tp-scope { max-width: 180px; flex-shrink: 0; }
.tp-controls,.tp-controls .devtools-list-header-title { white-space: nowrap; margin: 0; }
.tp-event,.tp-columns {
  display: grid;
  grid-template-columns: 108px minmax(0,1.8fr) 106px minmax(80px,1fr) 78px 104px;
}
.tp-table { overflow: auto; display: block; }
.tp-activity .tp-catch-up {
  position: sticky;
  right: 0;
  z-index: 2;
  background: var(--dt-bg-primary);
  color: var(--dt-info);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  border: 1px solid currentColor;
}
.tp-activity .tp-catch-up[hidden] { display: none; }
.tp-columns {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--dt-bg-primary);
  border-bottom: 1px solid var(--dt-border);
}
.tp-property {
  appearance: none;
  cursor: pointer;
  background: transparent;
  color: inherit;
  font: inherit;
  border: 0;
  text-align: left;
}
.tp-property:hover { background: var(--dt-bg-hover); }
.tp-sorted { color: var(--dt-info); }
.tp-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 6px;
  font: 500 11px/18px var(--dt-font-sans);
  background: color-mix(in srgb,currentColor 14%,transparent);
  border-radius: 4px;
  white-space: nowrap;
}
.tp-event>*,.tp-columns>*,.tp-line>*,.tp-peer>* {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  height: 27px;
  padding: 0 10px;
  line-height: 27px;
}
:is(.tp-event,.tp-columns,.tp-line,.tp-peer)>:not(:first-child) { border-left: 1px solid var(--dt-border); }
.tp-direction { display: flex; align-items: center; }
.tp-workspace .devtools-border-b:has(>.tp-event),.tp-presence .devtools-border-b:has(>.tp-peer) {
  width: 100%;
  display: block;
  padding: 0;
  border-bottom: 1px solid var(--dt-border);
  font-size: 12px;
}
.tp-workspace :is(.tp-event,.tp-line)>.devtools-ack-indicator,.tp-event>.devtools-status-pill {
  border-radius: 0;
  height: 27px;
  padding: 0 10px;
  justify-content: flex-end;
  font: 11px var(--dt-font-mono);
  background: transparent;
}
.tp-event .devtools-message-doc { font: 12px/27px var(--dt-font-sans); }
.tp-columns>:nth-last-child(-n+2) { text-align: right; }
.tp-event .devtools-message-time,.tp-event .devtools-message-size,.tp-line .tp-time,.tp-peer .tp-time {
  width: auto;
  color: var(--dt-text-secondary);
  font: 11px/27px var(--dt-font-mono);
}
.tp-event .devtools-message-time { text-align: left; }
.tp-event .devtools-message-size { text-align: right; }
.tp-activity .tp-split>:first-child { container-type: inline-size; }
.tp-activity .devtools-inspector-header { min-height: 36px; padding: 4px 10px; gap: 6px; overflow: auto; }
.devtools-inspector-header .tp-name { font-weight: 600; flex: 1; font-size: 12px; }
.tp-inspect-tabs { display: flex; flex: none; border-bottom: 1px solid var(--dt-border); padding: 0 6px; }
.tp-inspect-tabs .devtools-tab { min-height: 31px; padding: 5px 10px; }
.tp-inspect-body {
  padding: 12px 14px;
  overflow: auto;
  line-height: 1.55;
  font-size: 12px;
  overflow-wrap: anywhere;
}
.tp-inspect-body .tp-sync,.tp-delivery {
  display: flex;
  align-items: center;
  gap: 4px 12px;
  flex-wrap: wrap;
  font-size: 11px;
}
.tp-inspect-body .tp-sync { margin-bottom: 8px; }
.tp-outcome { font-weight: 600; margin-bottom: 3px; }
.tp-op .tp-outcome { margin-top: 5px; }
.tp-field { font: 11px/1.7 var(--dt-font-mono); white-space: pre-wrap; }
.tp-trace { margin: 4px 0 12px; }
.tp-trace-row {
  display: grid;
  grid-template-columns: 1fr auto auto 10px;
  align-items: center;
  text-align: left;
  width: 100%;
  padding: 5px 4px;
  gap: 12px;
  background: none;
  border: 0;
  border-bottom: 1px solid var(--dt-border);
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.tp-trace-row:hover,.tp-trace-row:focus-visible { background: var(--dt-bg-hover); }
.tp-member-picker {
  width: 100%;
  margin-bottom: 10px;
  padding: 5px;
  background: var(--dt-bg-secondary);
  color: inherit;
  border: 1px solid var(--dt-border);
  border-radius: 4px;
  font: inherit;
}
.tp-payload,.tp-inspect-body .devtools-inspector-error-box { margin-bottom: 12px; }
.tp-inspect-body .devtools-progress-wrapper { padding: 10px; display: flex; }
.tp-inspect-body .devtools-progress-track { flex: 1; }
.tp-delivery:not(:empty) {
  border-bottom: 1px solid var(--dt-border);
  padding-bottom: 10px;
  margin-bottom: 12px;
}
.tp-delivery>:last-child,.tp-copy { margin-left: auto; }
.tp-copy {
  cursor: pointer;
  background: transparent;
  color: var(--dt-info);
  font: 500 11px var(--dt-font-sans,sans-serif);
  border: 0;
  padding: 2px;
  white-space: nowrap;
}
.tp-copy:hover { text-decoration: underline; }
.tp-op,.tp-code,.tp-payload>details {
  background: var(--dt-bg-secondary);
  border: 1px solid var(--dt-border);
  border-radius: 5px;
  padding: 8px 10px;
  margin-top: 6px;
}
.tp-code,.tp-leaf,.tp-inspect-body summary { white-space: pre-wrap; font: 11px/1.65 var(--dt-font-mono); }
.tp-code { overflow: auto; white-space: pre; }
.tp-inspect-body summary { cursor: pointer; }
.tp-inspect-body summary:hover { background: var(--dt-bg-hover); }
.tp-insert summary { color: var(--dt-success); }
.tp-delete summary { color: var(--dt-error); }
.tp-op .tp-time { padding: 6px 0 0 14px; line-height: 1.6; }
.tp-note,.tp-inspect-body .devtools-inspector-card { margin-bottom: 12px; color: var(--dt-text-secondary); }
.tp-payload details>details,.tp-leaf { padding-left: 12px; border-left: 1px solid var(--dt-border); }
.tp-payload summary { color: var(--dt-text-secondary); }
.tp-inspect-body .devtools-inspector-copy-icon:focus { opacity: 1; }
@container(max-width:650px) {
  .tp-event,.tp-columns { grid-template-columns: 104px minmax(0,1fr) 100px 74px 92px; }
  :is(.tp-columns,.tp-event)>:nth-child(4) { display: none; }
  .tp-peer { grid-template-columns: minmax(0,1fr) 100px 85px; }
  .tp-peer>:is(:nth-child(3),:nth-child(5)) { display: none; }
}
@container(max-width:515px) {
  .tp-event,.tp-columns,.tp-line { grid-template-columns: 104px minmax(0,1fr) 32px 72px; }
  :is(.tp-event,.tp-columns)>:nth-child(5),.tp-line:has(>:nth-child(5))>:nth-child(4) { display: none; }
  .tp-line:not(:has(>:nth-child(5))) { grid-template-columns: 104px minmax(0,1fr) 70px 72px; }
  .tp-columns>:last-child { padding: 0 3px; }
  .tp-direction .tp-tag,.tp-columns>:nth-child(3),.tp-line.tp-label:has(>:nth-child(5))>:nth-child(3) {
    font-size: 0;
    padding: 0;
    justify-content: center;
    text-align: center;
    background: none;
  }
  .tp-direction .tp-tag:before,.tp-columns>:nth-child(3):before,.tp-line.tp-label:has(>:nth-child(5))>:nth-child(3):before {
    content: "↕";
    font-size: 13px;
  }
  .tp-direction .tp-ok:before { content: "↓"; }
  .tp-direction .tp-blue:before { content: "↑"; }
  .tp-split:not(.tp-full) { grid-template-columns: 0 0 100%; }
  .tp-split:not(.tp-full)>:not(:last-child) { visibility: hidden; }
  .devtools-connection-status>:is(:nth-child(3),:last-child) { display: none; }
}
@container(max-width:355px) {
  .tp-event,.tp-columns,.tp-line { grid-template-columns: minmax(0,1fr) 32px 70px; }
  .tp-line:not(:has(>:nth-child(5))) { grid-template-columns: minmax(0,1fr) 62px 70px; }
  :is(.tp-event,.tp-columns,.tp-line)>:first-child { display: none; }
}
.tp-connection {
  display: grid;
  grid-template-columns: repeat(auto-fit,minmax(min(345px,100%),1fr));
  align-content: start;
  gap: 24px;
  padding: 16px 20px;
  flex: 1;
  background: var(--dt-bg-primary);
}
.tp-connection .devtools-connection-panel-section { margin: 0; padding: 0; border: 0; min-width: 0; }
.tp-connection .devtools-connection-panel-grid { row-gap: 9px; }
.tp-connection .devtools-connection-panel-section-title {
  margin-bottom: 12px;
  color: var(--dt-text-primary);
  text-transform: none;
  letter-spacing: 0;
  font-size: 14px;
}
@container(max-width:670px) {
  .tp-health { display: none; }
  .tp-bar { padding: 0 10px; }
}
`;
