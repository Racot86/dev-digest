/* ManualInputPane — Case Editor input: paste a unified diff and name the PR. */
"use client";

import { useTranslations } from "next-intl";
import { s } from "./styles";

export function ManualInputPane({
  diff, title, fileCount, error, onDiff, onTitle,
}: {
  diff: string; title: string; fileCount: number; error?: string;
  onDiff: (v: string) => void; onTitle: (v: string) => void;
}) {
  const t = useTranslations("evalCase");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={s.label}>{t("input.title")}</div>
      <div style={s.field}>
        <label htmlFor="ec-pr-title" style={s.label}>{t("manual.prTitle")}</label>
        <input id="ec-pr-title" style={s.control(false)} value={title} onChange={(e) => onTitle(e.target.value)} />
      </div>
      <div style={s.field}>
        <label htmlFor="ec-diff" style={s.label}>{t("manual.diff")}</label>
        <textarea
          id="ec-diff" rows={14} spellCheck={false} value={diff} placeholder={t("manual.diffPlaceholder")}
          aria-invalid={error ? true : undefined} aria-describedby={error ? "ec-diff-err" : undefined}
          style={{ ...s.control(!!error), ...s.mono, fontSize: 12.5 }}
          onChange={(e) => onDiff(e.target.value)}
        />
        {error && <span id="ec-diff-err" style={s.error}>{error}</span>}
        <span style={s.muted}>{t("manual.filesFound", { count: fileCount })}</span>
      </div>
    </div>
  );
}
