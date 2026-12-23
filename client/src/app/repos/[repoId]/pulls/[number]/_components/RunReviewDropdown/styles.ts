import type { CSSProperties } from "react";

/** Co-located styles for RunReviewDropdown and its agent picker. */
export const s = {
  anchor: { position: "relative", display: "inline-block" },
  picker: {
    position: "absolute",
    top: "calc(100% + 6px)",
    right: 0,
    width: 270,
    display: "flex",
    flexDirection: "column",
    gap: 8,
    padding: 12,
    background: "var(--bg-elevated)",
    border: "1px solid var(--border-strong)",
    borderRadius: 9,
    boxShadow: "var(--shadow-modal)",
    zIndex: 40,
  },
  pickerTitle: { fontSize: 12, color: "var(--text-muted)" },
  pickerRow: { display: "flex", alignItems: "center", gap: 8, fontSize: 14, cursor: "pointer" },
  pickerError: { fontSize: 12, color: "var(--crit)" },
} satisfies Record<string, CSSProperties>;
