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
  text: { fontSize: 13, color: "var(--text-muted)", margin: 0 } satisfies CSSProperties,
} as const;
