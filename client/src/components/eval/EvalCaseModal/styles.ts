import type { CSSProperties } from "react";

export const s = {
  overlay: { position: "fixed", inset: 0, zIndex: 60, display: "grid", placeItems: "center", padding: 28 } satisfies CSSProperties,
  backdrop: { position: "absolute", inset: 0, background: "rgba(0,0,0,0.5)" } satisfies CSSProperties,
  dialog: {
    position: "relative", width: 760, maxWidth: "100%", maxHeight: "92%", display: "flex", flexDirection: "column",
    background: "var(--bg-elevated)", border: "1px solid var(--border-strong)", borderRadius: 14, overflow: "hidden",
    boxShadow: "var(--shadow-modal)",
  } satisfies CSSProperties,
  header: { display: "flex", gap: 14, padding: "18px 24px", borderBottom: "1px solid var(--border)" } satisfies CSSProperties,
  title: { fontSize: 16, fontWeight: 700 } satisfies CSSProperties,
  subtitle: { fontSize: 13, color: "var(--text-secondary)", marginTop: 2 } satisfies CSSProperties,
  body: { flex: 1, overflow: "auto", padding: "18px 24px", display: "flex", flexDirection: "column", gap: 14 } satisfies CSSProperties,
  footer: { display: "flex", justifyContent: "flex-end", gap: 8, padding: "14px 24px", borderTop: "1px solid var(--border)" } satisfies CSSProperties,
  grid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 } satisfies CSSProperties,
  field: { display: "flex", flexDirection: "column", gap: 6 } satisfies CSSProperties,
  label: { fontSize: 13, fontWeight: 600, color: "var(--text-secondary)" } satisfies CSSProperties,
  control: (invalid: boolean): CSSProperties => ({
    padding: "9px 11px", borderRadius: 7, fontSize: 14, color: "var(--text-primary)", background: "var(--bg-elevated)",
    borderStyle: "solid", borderWidth: 1, borderColor: invalid ? "var(--crit)" : "var(--border-strong)", width: "100%",
  }),
  error: { fontSize: 12, color: "var(--crit)" } satisfies CSSProperties,
  notice: { fontSize: 13, padding: "9px 12px", borderRadius: 7, background: "var(--bg-hover)", color: "var(--text-secondary)" } satisfies CSSProperties,
  warn: { fontSize: 13, padding: "9px 12px", borderRadius: 7, background: "var(--warn-bg, var(--bg-hover))", color: "var(--warn, var(--text-primary))" } satisfies CSSProperties,
  banner: { fontSize: 13, padding: "9px 12px", borderRadius: 7, background: "var(--crit-bg)", color: "var(--crit)" } satisfies CSSProperties,
  snippet: { border: "1px solid var(--border)", borderRadius: 7, overflow: "auto", maxHeight: 240, fontSize: 12.5 } satisfies CSSProperties,
  snippetCaption: { fontSize: 12, padding: "6px 10px", color: "var(--text-muted)", borderBottom: "1px solid var(--border)" } satisfies CSSProperties,
  row: (kind: string, hit: boolean): CSSProperties => ({
    display: "flex", gap: 10, padding: "0 10px", whiteSpace: "pre-wrap", wordBreak: "break-all",
    background: hit ? "var(--accent-bg, rgba(80,120,255,0.18))" : kind === "add" ? "var(--ok-bg, transparent)" : "transparent",
    color: kind === "hunk" ? "var(--text-muted)" : "var(--text-primary)",
    borderLeft: hit ? "3px solid var(--accent)" : "3px solid transparent",
  }),
  gutter: { width: 36, textAlign: "right", color: "var(--text-muted)", flexShrink: 0 } satisfies CSSProperties,
} as const;
