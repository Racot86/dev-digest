/* DocumentRow — one selectable item in the Project Context file list (left
   pane). Shows a file icon, filename, folder path (to disambiguate the many
   same-named files such as README.md), and a kind badge (spec/doc/insight/other,
   colour + text label for WCAG AA). Clicking selects the document. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { DiscoveredDocument, DocumentKind } from "@devdigest/shared";

// ---------------------------------------------------------------------------
// Bucket badge
// ---------------------------------------------------------------------------

/** Per-kind visual tokens. Colour + text label = WCAG 2.1 AA (not colour
 *  alone). The kind (not the free-form top-level folder) is what the injected
 *  prompt groups by, so it replaces the old bucket badge in the list. */
const KIND_META: Record<DocumentKind, { color: string; bg: string }> = {
  spec: { color: "var(--accent-text)", bg: "var(--accent-bg)" },
  doc: { color: "var(--ok)", bg: "color-mix(in srgb, var(--ok) 12%, transparent)" },
  insight: { color: "var(--warn)", bg: "var(--warn-bg)" },
  other: { color: "var(--text-secondary)", bg: "var(--bg-surface)" },
};

function KindBadge({ kind }: { kind: DocumentKind }) {
  const t = useTranslations("projectContext");
  const meta = KIND_META[kind] ?? KIND_META.other;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "1px 6px",
        borderRadius: 4,
        fontSize: 10,
        fontWeight: 700,
        letterSpacing: "0.05em",
        textTransform: "uppercase",
        color: meta.color,
        background: meta.bg,
        whiteSpace: "nowrap",
        flexShrink: 0,
      }}
    >
      {t(`kind.${kind}`)}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Split "client/src/vendor/ui/README.md" → { filename, folder }. */
function splitPath(path: string): { filename: string; folder: string } {
  const idx = path.lastIndexOf("/");
  if (idx === -1) return { filename: path, folder: "" };
  return {
    filename: path.slice(idx + 1),
    folder: path.slice(0, idx + 1),
  };
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function DocumentRow({
  doc,
  selected,
  onSelect,
}: {
  doc: DiscoveredDocument;
  selected: boolean;
  onSelect: () => void;
}) {
  const { filename, folder } = splitPath(doc.path);

  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      style={{ ...s.row, ...(selected ? s.rowSelected : null) }}
    >
      <Icon.FileText
        size={15}
        style={{ color: selected ? "var(--accent)" : "var(--text-muted)", flexShrink: 0, marginTop: 1 }}
      />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={s.filename}>{filename}</span>
        {folder && <span style={s.folder}>{folder}</span>}
      </span>
      <KindBadge kind={doc.kind} />
    </button>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const s = {
  row: {
    display: "flex",
    alignItems: "flex-start",
    gap: 9,
    width: "100%",
    padding: "8px 12px",
    // Use the `border` shorthand in BOTH states (never mix with `borderColor`),
    // otherwise React cannot clear the border when selection moves and a stale
    // outline is left on previously-selected tiles.
    border: "1px solid transparent",
    borderRadius: 6,
    background: "transparent",
    outline: "none",
    cursor: "pointer",
    textAlign: "left" as const,
    transition: "background .1s, border-color .1s",
  } satisfies React.CSSProperties,

  rowSelected: {
    background: "var(--bg-hover)",
    border: "1px solid var(--border-strong)",
  } satisfies React.CSSProperties,

  filename: {
    display: "block",
    fontSize: 13,
    fontWeight: 500,
    fontFamily: "var(--font-mono, monospace)",
    color: "var(--text-primary)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
  } satisfies React.CSSProperties,

  folder: {
    display: "block",
    fontSize: 10,
    color: "var(--text-muted)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
    marginTop: 2,
    fontFamily: "var(--font-mono, monospace)",
  } satisfies React.CSSProperties,
};
