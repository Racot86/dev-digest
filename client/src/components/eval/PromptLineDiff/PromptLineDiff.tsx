/* PromptLineDiff — local LCS line diff of two system prompts; +/- markers, not colour alone. */
"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { lineDiff } from "../helpers";

const MARK = { same: " ", add: "+", del: "-" } as const;
const BG = { same: "transparent", add: "var(--code-add)", del: "var(--code-del)" } as const;
const FG = { same: "var(--text-secondary)", add: "var(--code-add-text)", del: "var(--code-del-text)" } as const;

export function PromptLineDiff({ a, b }: { a: string; b: string }) {
  const t = useTranslations("eval.compare");
  const ops = useMemo(() => lineDiff(a, b), [a, b]);
  if (a === b) return <p style={{ color: "var(--text-muted)", fontSize: 13 }}>{t("promptSame")}</p>;
  return (
    <pre className="mono" style={{ margin: 0, padding: "8px 0", fontSize: 12, lineHeight: 1.6, background: "var(--code-bg)", border: "1px solid var(--border)", borderRadius: 8, overflow: "auto", maxHeight: 280 }}>
      {ops.map((op, i) => (
        <div key={i} data-diff={op.kind} style={{ background: BG[op.kind], color: FG[op.kind], padding: "0 14px", whiteSpace: "pre-wrap" }}>
          {MARK[op.kind]} {op.text}
        </div>
      ))}
    </pre>
  );
}
