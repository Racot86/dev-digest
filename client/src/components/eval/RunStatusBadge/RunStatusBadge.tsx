/* RunStatusBadge — run status; `done/total` lives in a polite live region while active. */
"use client";

import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { EvalRun } from "@devdigest/shared";

const COLOR: Record<EvalRun["status"], { color: string; bg: string }> = {
  queued: { color: "var(--text-secondary)", bg: "var(--bg-hover)" },
  running: { color: "var(--accent-text)", bg: "var(--accent-bg)" },
  done: { color: "var(--ok)", bg: "var(--ok-bg)" },
  failed: { color: "var(--crit)", bg: "var(--crit-bg)" },
};

export function RunStatusBadge({ run }: { run: Pick<EvalRun, "status" | "progress" | "error"> }) {
  const t = useTranslations("eval.runStatus");
  const active = run.status === "queued" || run.status === "running";
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <Badge {...COLOR[run.status]}>{t(run.status)}</Badge>
      <span aria-live="polite" className="tnum" style={{ fontSize: 12, color: "var(--text-muted)" }}>
        {active ? t("progress", { done: run.progress.done, total: run.progress.total }) : null}
      </span>
      {run.status === "failed" && run.error ? (
        <span style={{ fontSize: 12, color: "var(--crit)" }}>{t("failedReason", { reason: run.error })}</span>
      ) : null}
    </span>
  );
}
