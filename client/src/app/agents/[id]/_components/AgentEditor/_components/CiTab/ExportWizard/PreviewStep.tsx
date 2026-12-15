/* PreviewStep — step 2: "FILES TO CREATE" tree + a pane. Only the workflow is an
   editable textarea; every other file is a read-only <pre>; the runner bundle
   shows size + SHA-256 only. Notices (incl. the token-scope one) sit above the pane. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, Skeleton } from "@devdigest/ui";
import type { CiFile } from "@devdigest/shared";
import { formatBytes, isRunnerBundle, isWorkflowFile } from "./helpers";
import { s } from "./styles";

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
  const serverHasScopeNotice = notices.some((n) => /workflow write permission/i.test(n));
  const notes = [...(serverHasScopeNotice ? [] : [t("tokenScopeNotice")]), t("secretNote"), ...notices];

  return (
    <div>
      <div style={s.notes}>
        {notes.map((n, i) => (
          <div key={i} role="note" style={s.note}>
            <Icon.Info size={15} style={s.infoIcon} />
            <span>{n}</span>
          </div>
        ))}
      </div>
      {failed && <div role="alert" style={s.previewError}>{t("previewLoadError")}</div>}
      <div aria-busy={loading} style={s.previewGrid}>
        <div style={s.fileList}>
          <div style={s.fileListTitle}>{t("filesToCreate")}</div>
          {loading && files.length === 0 ? <Skeleton height={80} /> : files.map((f) => (
            <FileTreeRow key={f.path} file={f} active={f.path === selected} onSelect={() => onSelect(f.path)} />
          ))}
        </div>
        <div style={s.paneCol}>
          <div style={s.paneHead}>
            <span className="mono" style={s.paneTitle}>{loading ? t("generating") : (file?.path ?? "")}</span>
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
              <p className="mono" style={s.wrapAnywhere}>
                {t("runnerSummary", { size: formatBytes(file.size_bytes), sha: file.sha256 ?? "—" })}
              </p>
              <p style={s.mutedSmall}>{t("runnerNoContent")}</p>
            </div>
          ) : (
            <pre className="mono" aria-label={file?.path} style={paneBase}>{file?.contents ?? ""}</pre>
          )}
        </div>
      </div>
    </div>
  );
}
