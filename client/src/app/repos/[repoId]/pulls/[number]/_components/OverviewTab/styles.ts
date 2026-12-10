import type { CSSProperties } from "react";

export const s = {
  root: { display: "flex", flexDirection: "column", gap: 20 } satisfies CSSProperties,
  // Two columns on wide screens, stacked when narrow.
  cards: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))",
    gap: 20,
    alignItems: "start",
  } satisfies CSSProperties,
  column: { display: "flex", flexDirection: "column", gap: 20 } satisfies CSSProperties,
  descriptionBox: {
    border: "1px solid var(--border)",
    borderRadius: 8,
    background: "var(--bg-elevated)",
    padding: 18,
    fontSize: 14,
    color: "var(--text-secondary)",
    whiteSpace: "pre-wrap",
    lineHeight: 1.55,
  } satisfies CSSProperties,
  missingBox: {
    border: "1px solid var(--warn)",
    borderRadius: 8,
    background: "var(--warn-bg)",
    padding: "10px 12px",
    display: "flex",
    flexDirection: "column",
    gap: 4,
  } satisfies CSSProperties,
  missingTitle: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    margin: 0,
    fontSize: 12,
    fontWeight: 700,
    color: "var(--warn)",
  } satisfies CSSProperties,
  missingIcon: { flexShrink: 0 } satisfies CSSProperties,
  missingHint: { margin: 0, fontSize: 12, color: "var(--text-secondary)" } satisfies CSSProperties,
  missingList: {
    margin: 0,
    paddingLeft: 18,
    fontSize: 12,
    color: "var(--text-secondary)",
    wordBreak: "break-word",
  } satisfies CSSProperties,
} as const;
