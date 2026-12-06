import type { CSSProperties } from "react";

export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  /** Sticks below the (sticky, variable-height) PR header; z-index stays under it (5). */
  header: (stickyTop: number): CSSProperties => ({
    position: "sticky",
    top: stickyTop,
    zIndex: 2,
    display: "flex",
    alignItems: "center",
    gap: 10,
    width: "100%",
    padding: "8px 4px",
    border: "none",
    borderBottom: "1px solid var(--border)",
    background: "var(--bg-primary)",
    color: "var(--text-primary)",
    cursor: "pointer",
    textAlign: "left",
    font: "inherit",
  }),
  chevron: (open: boolean): CSSProperties => ({
    color: "var(--text-muted)",
    transform: open ? "rotate(90deg)" : "none",
    transition: "transform .12s",
  }),
  square: { width: 10, height: 10, borderRadius: 2, background: "var(--accent)", flexShrink: 0 } satisfies CSSProperties,
  label: { fontSize: 14, fontWeight: 700 } satisfies CSSProperties,
  desc: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  spacer: { flex: 1 } satisfies CSSProperties,
  counter: {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    fontSize: 12.5,
    fontWeight: 600,
    color: "var(--crit)",
  } satisfies CSSProperties,
  dot: { width: 8, height: 8, borderRadius: "50%", background: "var(--crit)" } satisfies CSSProperties,
  count: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
} as const;
