import type React from "react";
import type { ConventionStatus } from "@devdigest/shared";

const ACCENT: Record<ConventionStatus, string> = {
  pending: "var(--border)",
  accepted: "var(--ok)",
  rejected: "var(--crit)",
};

export const s = {
  card: (status: ConventionStatus): React.CSSProperties => ({
    background: "var(--bg-surface)",
    borderTop: "1px solid var(--border)",
    borderRight: "1px solid var(--border)",
    borderBottom: "1px solid var(--border)",
    borderLeft: `3px solid ${ACCENT[status]}`,
    borderRadius: 10,
    padding: "14px 16px",
    display: "flex",
    flexDirection: "column",
    gap: 10,
    opacity: status === "rejected" ? 0.65 : 1,
  }),
  head: { display: "flex", alignItems: "flex-start", gap: 12 } as React.CSSProperties,
  rule: { flex: 1, fontSize: 14, fontWeight: 600, lineHeight: 1.45 } as React.CSSProperties,
  meta: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    fontSize: 12,
    color: "var(--text-muted)",
    flexWrap: "wrap",
  } as React.CSSProperties,
  evidenceLink: {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    fontSize: 12,
    color: "var(--accent)",
    textDecoration: "none",
    wordBreak: "break-all",
  } as React.CSSProperties,
  snippet: {
    margin: 0,
    fontSize: 12,
    lineHeight: 1.5,
    background: "var(--bg-hover)",
    borderRadius: 6,
    padding: "8px 12px",
    overflow: "auto",
    maxHeight: 160,
    color: "var(--text-secondary)",
  } as React.CSSProperties,
  actions: { display: "flex", gap: 8, alignItems: "center" } as React.CSSProperties,
  editArea: {
    width: "100%",
    resize: "vertical",
    padding: "8px 10px",
    borderRadius: 7,
    border: "1px solid var(--border-strong)",
    background: "var(--bg-elevated)",
    color: "var(--text-primary)",
    fontSize: 14,
    lineHeight: 1.45,
    outline: "none",
  } as React.CSSProperties,
};
