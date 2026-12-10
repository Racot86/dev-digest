/* DocumentPanel — right pane of the Project Context master/detail layout.
   Shows the selected document: a Preview tab, a disabled Edit tab (a stub —
   the clone mirrors the remote, so a resync would overwrite local edits), a
   "Used by N agents" count, and the rendered markdown. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Markdown, Skeleton, Icon } from "@devdigest/ui";
import { useDocument } from "@/lib/hooks/projectContext";
import type { DiscoveredDocument } from "@devdigest/shared";

export function DocumentPanel({
  repoId,
  doc,
}: {
  repoId: string;
  doc: DiscoveredDocument;
}) {
  const t = useTranslations("projectContext");

  const { data, isLoading, isError } = useDocument(repoId, doc.path);

  const filename = doc.path.includes("/")
    ? doc.path.slice(doc.path.lastIndexOf("/") + 1)
    : doc.path;

  const editHintId = React.useId();

  return (
    <div style={s.panel}>
      {/* Header: filename + Preview/Edit tabs + Used by N agents */}
      <div style={s.header}>
        <div style={s.headerLeft}>
          <span style={s.filename}>{filename}</span>
          <div style={s.tabBar} role="tablist" aria-label={filename}>
            <button role="tab" aria-selected style={tabStyle(true)}>
              {t("edit.tabPreview")}
            </button>
            <button
              role="tab"
              aria-selected={false}
              disabled
              aria-describedby={editHintId}
              title={t("edit.disabledHint")}
              style={{ ...tabStyle(false), opacity: 0.5, cursor: "not-allowed" }}
            >
              {t("edit.tabEdit")}
            </button>
          </div>
        </div>

        {doc.used_by_agents != null && (
          <span style={s.usedBy}>
            <Icon.Cpu size={13} style={{ color: "var(--text-muted)" }} />
            {t("panel.usedByAgents", { count: doc.used_by_agents })}
          </span>
        )}
      </div>

      <div id={editHintId} style={s.hint}>
        {t("edit.disabledHint")}
      </div>

      {/* Body */}
      <div style={s.body}>
        {isLoading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <Skeleton height={20} />
            <Skeleton height={20} />
            <Skeleton height={20} />
          </div>
        ) : isError ? (
          <p style={s.errorText}>{t("preview.loadError")}</p>
        ) : (
          <Markdown>{data?.text}</Markdown>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function tabStyle(active: boolean): React.CSSProperties {
  return {
    padding: "4px 12px",
    fontSize: 13,
    fontWeight: active ? 600 : 400,
    color: active ? "var(--text-primary)" : "var(--text-secondary)",
    background: active ? "var(--bg-hover)" : "transparent",
    border: active ? "1px solid var(--border-strong)" : "1px solid transparent",
    borderRadius: 5,
    cursor: "pointer",
    transition: "background .1s, color .1s",
  };
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const s = {
  panel: {
    display: "flex",
    flexDirection: "column" as const,
    height: "100%",
    minWidth: 0,
  } satisfies React.CSSProperties,

  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    padding: "16px 24px",
    borderBottom: "1px solid var(--border)",
  } satisfies React.CSSProperties,

  headerLeft: {
    display: "flex",
    alignItems: "center",
    gap: 14,
    minWidth: 0,
  } satisfies React.CSSProperties,

  filename: {
    fontSize: 14,
    fontWeight: 600,
    fontFamily: "var(--font-mono, monospace)",
    color: "var(--text-primary)",
    whiteSpace: "nowrap" as const,
    overflow: "hidden",
    textOverflow: "ellipsis",
  } satisfies React.CSSProperties,

  tabBar: {
    display: "flex",
    gap: 4,
    flexShrink: 0,
  } satisfies React.CSSProperties,

  usedBy: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    fontSize: 12,
    color: "var(--text-secondary)",
    whiteSpace: "nowrap" as const,
    flexShrink: 0,
  } satisfies React.CSSProperties,

  body: {
    flex: 1,
    overflowY: "auto" as const,
    padding: "24px",
    minHeight: 0,
  } satisfies React.CSSProperties,

  errorText: {
    fontSize: 13,
    color: "var(--crit)",
    margin: 0,
  } satisfies React.CSSProperties,

  hint: {
    fontSize: 12,
    color: "var(--text-muted)",
    padding: "8px 24px",
    borderBottom: "1px solid var(--border)",
    lineHeight: 1.4,
  } satisfies React.CSSProperties,
};
