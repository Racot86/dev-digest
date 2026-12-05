import type { CSSProperties } from "react";

export const s = {
  stats: { display: "flex", flexWrap: "wrap", gap: 18, marginBottom: 14 } satisfies CSSProperties,
  stat: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  statValue: { fontSize: 15, fontWeight: 700, color: "var(--text-primary)" } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 6, margin: 0, padding: 0, listStyle: "none" } satisfies CSSProperties,
  row: { border: "1px solid var(--border)", borderRadius: 8, background: "var(--bg-elevated)" } satisfies CSSProperties,
  rowHeader: {
    display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "8px 10px",
    background: "transparent", border: "none", cursor: "pointer", color: "var(--text-primary)",
    textAlign: "left", fontSize: 13,
  } satisfies CSSProperties,
  symbolName: { fontWeight: 700, fontSize: 13 } satisfies CSSProperties,
  muted: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  count: { marginLeft: "auto", fontSize: 12, color: "var(--text-muted)", whiteSpace: "nowrap" } satisfies CSSProperties,
  body: { display: "flex", flexDirection: "column", gap: 8, padding: "0 12px 10px 34px" } satisfies CSSProperties,
  callerLine: { display: "flex", alignItems: "baseline", gap: 6, fontSize: 12 } satisfies CSSProperties,
  callerLink: { color: "var(--accent-text)", textDecoration: "none", wordBreak: "break-all" } satisfies CSSProperties,
  chips: { display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" } satisfies CSSProperties,
  note: { fontSize: 12, color: "var(--text-muted)", margin: "12px 0 0 0" } satisfies CSSProperties,
  degraded: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 } satisfies CSSProperties,
  skeleton: { display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  statIcon: { color: "var(--text-muted)" } satisfies CSSProperties,
  chevron: { color: "var(--text-muted)", flexShrink: 0 } satisfies CSSProperties,
  callerList: { display: "flex", flexDirection: "column", gap: 3, margin: 0, padding: 0, listStyle: "none" } satisfies CSSProperties,
  unattributed: { marginTop: 12 } satisfies CSSProperties,
  errorText: { fontSize: 12, color: "var(--crit)" } satisfies CSSProperties,
  headerRow: { display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 14 } satisfies CSSProperties,
  statsInline: { display: "flex", flexWrap: "wrap", gap: 18 } satisfies CSSProperties,
  toggle: {
    display: "inline-flex", gap: 2, padding: 2, borderRadius: 8,
    border: "1px solid var(--border)", background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  graphWrap: { overflowX: "auto", paddingBottom: 4 } satisfies CSSProperties,
  graphNote: { fontSize: 12, color: "var(--text-muted)", margin: "6px 0 0 0" } satisfies CSSProperties,
  divider: { borderTop: "1px solid var(--border)", marginTop: 14, paddingTop: 4 } satisfies CSSProperties,
  accHeader: {
    display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "8px 2px",
    background: "transparent", border: "none", cursor: "pointer", color: "var(--text-primary)",
    textAlign: "left", fontSize: 13, fontWeight: 600,
  } satisfies CSSProperties,
  accBody: { display: "flex", flexDirection: "column", gap: 10, padding: "4px 2px 6px 2px" } satisfies CSSProperties,
  priorItem: { display: "flex", flexDirection: "column", gap: 3, fontSize: 13 } satisfies CSSProperties,
  priorHead: { display: "flex", alignItems: "baseline", flexWrap: "wrap", gap: 8 } satisfies CSSProperties,
  priorTitle: { fontWeight: 600, color: "var(--text-primary)" } satisfies CSSProperties,
  priorNotes: { fontSize: 12, color: "var(--text-secondary)", margin: 0 } satisfies CSSProperties,
  priorFiles: { display: "flex", flexWrap: "wrap", gap: "2px 12px", fontSize: 11.5, color: "var(--text-muted)" } satisfies CSSProperties,
  text: { fontSize: 13, color: "var(--text-muted)", margin: 0 } satisfies CSSProperties,
} as const;

/** SVG paints for the graph (attributes, not CSS): colours only through existing CSS variables. */
export const graphPaint = {
  edge: { fill: "none", stroke: "var(--border-strong)", strokeWidth: 1.25 },
  symbol: { fill: "var(--accent-bg)", stroke: "var(--accent)", strokeWidth: 2, text: "var(--accent-text)", weight: 700 },
  caller: { fill: "var(--bg-elevated)", stroke: "var(--border-strong)", strokeWidth: 1, text: "var(--text-primary)", weight: 400 },
  endpoint: { fill: "var(--accent-bg)", stroke: "var(--accent-text)", strokeWidth: 1, text: "var(--accent-text)", weight: 400 },
  cron: { fill: "var(--warn-bg)", stroke: "var(--warn)", strokeWidth: 1, text: "var(--warn)", weight: 400 },
} as const;

