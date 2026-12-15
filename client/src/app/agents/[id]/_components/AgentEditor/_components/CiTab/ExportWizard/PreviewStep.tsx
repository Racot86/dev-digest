/* PreviewStep — step 2: "FILES TO CREATE" tree + a pane. Only the workflow is an
   editable textarea; every other file is a read-only <pre>; the runner bundle
   shows size + SHA-256 only. Notices (incl. the token-scope one) sit above the pane. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, Skeleton } from "@devdigest/ui";
import type { CiFile } from "@devdigest/shared";
import { formatBytes, isRunnerBundle, isWorkflowFile } from "./helpers";

const paneBase: React.CSSProperties = {
  margin: 0,
  padding: 14,
  fontSize: 11.5,
  lineHeight: 1.6,
  overflow: "auto",
  flex: 1,
  color: "var(--text-primary)",
  background: "var(--code-bg)",
  border: "none",
  resize: "none",
  width: "100%",
  boxSizing: "border-box",
  whiteSpace: "pre",
};

function FileTreeRow({ file, active, onSelect }: { file: CiFile; active: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? "true" : undefined}
      style={{
        display: "flex", alignItems: "center", gap: 7, padding: "5px 8px", borderRadius: 5, fontSize: 12,
        width: "100%", textAlign: "left", border: "none", cursor: "pointer",
        background: active ? "var(--accent-bg)" : "transparent",
      }}
    >
      <Icon.FileText size={13} style={{ color: active ? "var(--accent)" : "var(--text-muted)", flexShrink: 0 }} />
      <span className="mono" style={{ color: active ? "var(--accent-text)" : "var(--text-secondary)", overflowWrap: "anywhere" }}>
        {file.path}
      </span>
    </button>
  );
}

export function PreviewStep({
  files,
  notices,
  selected,
  onSelect,
  loading,
  failed,
  workflowText,
  onEditWorkflow,
}: {
  files: CiFile[];
  notices: string[];
  selected: string | null;
  onSelect: (path: string) => void;
  loading: boolean;
  failed: boolean;
  workflowText: string | null;
  onEditWorkflow: (v: string) => void;
}) {
  const t = useTranslations("ci.wizard");
  const file = files.find((f) => f.path === selected) ?? null;
  const editable = file ? isWorkflowFile(file) : false;
  const notes = [t("tokenScopeNotice"), t("secretNote"), ...notices];

  return (
    <div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
        {notes.map((n, i) => (
          <div key={i} role="note" style={{ display: "flex", gap: 9, padding: "9px 12px", borderRadius: 8, border: "1px solid var(--border)", background: "var(--bg-surface)", fontSize: 12.5, color: "var(--text-secondary)", lineHeight: 1.5 }}>
            <Icon.Info size={15} style={{ color: "var(--text-muted)", flexShrink: 0, marginTop: 1 }} />
            <span>{n}</span>
          </div>
        ))}
      </div>
      {failed && <div role="alert" style={{ color: "var(--crit)", fontSize: 12.5, marginBottom: 8 }}>{t("previewLoadError")}</div>}
      <div aria-busy={loading} style={{ display: "grid", gridTemplateColumns: "260px 1fr", height: 340, border: "1px solid var(--border)", borderRadius: 9, overflow: "hidden" }}>
        <div style={{ borderRight: "1px solid var(--border)", padding: 10, background: "var(--bg-surface)", overflow: "auto" }}>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--text-muted)", letterSpacing: "0.05em", padding: "2px 8px 8px" }}>{t("filesToCreate")}</div>
          {loading && files.length === 0 ? <Skeleton height={80} /> : files.map((f) => (
            <FileTreeRow key={f.path} file={f} active={f.path === selected} onSelect={() => onSelect(f.path)} />
          ))}
        </div>
        <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
          <div style={{ padding: "8px 12px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", gap: 8 }}>
            <span className="mono" style={{ fontSize: 12, flex: 1, overflowWrap: "anywhere" }}>{loading ? t("generating") : (file?.path ?? "")}</span>
            {file && (editable ? <Badge color="var(--text-muted)" icon="Edit">{t("editable")}</Badge> : <Badge color="var(--text-muted)">{t("readOnly")}</Badge>)}
          </div>
          {file && editable ? (
            <textarea
              className="mono"
              aria-label={t("workflowEditorLabel")}
              value={workflowText ?? file.contents}
              onChange={(e) => onEditWorkflow(e.target.value)}
              spellCheck={false}
              style={paneBase}
            />
          ) : file && isRunnerBundle(file) ? (
            <div style={{ ...paneBase, whiteSpace: "normal" }}>
              <p className="mono" style={{ margin: 0, overflowWrap: "anywhere" }}>
                {t("runnerSummary", { size: formatBytes(file.size_bytes), sha: file.sha256 ?? "—" })}
              </p>
              <p style={{ color: "var(--text-muted)", fontSize: 12 }}>{t("runnerNoContent")}</p>
            </div>
          ) : (
            <pre className="mono" aria-label={file?.path} style={paneBase}>{file?.contents ?? ""}</pre>
          )}
        </div>
      </div>
    </div>
  );
}
