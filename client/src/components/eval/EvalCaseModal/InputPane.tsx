/* InputPane — Diff | Files | PR meta tabs over the case input snapshot (read-only). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalCaseInputSnapshot } from "@devdigest/shared";
import { RangeSnippet } from "./RangeSnippet";
import { diffFiles } from "./helpers";
import { s } from "./styles";

type Tab = "diff" | "files" | "meta";
const TABS: readonly Tab[] = ["diff", "files", "meta"];
const LABEL: Record<Tab, "diff" | "files" | "prMeta"> = { diff: "diff", files: "files", meta: "prMeta" };

export function InputPane({
  input, file, start, end,
}: { input: EvalCaseInputSnapshot; file: string; start: number | null; end: number | null }) {
  const t = useTranslations("evalCase");
  const [tab, setTab] = React.useState<Tab>("diff");
  const files = React.useMemo(() => diffFiles(input.diff, input.files.map((f) => f.path)), [input]);
  const { title, body } = input.meta ?? {};
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={s.label}>{t("input.title")}</div>
      <div role="tablist" aria-label={t("input.tabs")} style={s.tabs}>
        {TABS.map((k) => (
          <button key={k} type="button" role="tab" id={`ec-tab-${k}`} aria-selected={tab === k}
            aria-controls="ec-tabpanel" style={s.tab(tab === k)} onClick={() => setTab(k)}>
            {t(`input.${LABEL[k]}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="ec-tabpanel" aria-labelledby={`ec-tab-${tab}`}>
        {tab === "diff" && <RangeSnippet diff={input.diff} file={file} start={start} end={end} />}
        {tab === "files" && (files.length === 0 ? <div style={s.muted}>{t("input.noFiles")}</div> : (
          <ul style={s.fileList}>
            {files.map((f) => <li key={f} className="mono" style={s.mono}>{f}</li>)}
          </ul>
        ))}
        {tab === "meta" && (title || body ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 13 }}>
            {title && <div><div style={s.label}>{t("input.metaTitle")}</div>{title}</div>}
            {body && <div><div style={s.label}>{t("input.metaBody")}</div><div style={{ whiteSpace: "pre-wrap" }}>{body}</div></div>}
          </div>
        ) : <div style={s.muted}>{t("input.noMeta")}</div>)}
      </div>
    </div>
  );
}
