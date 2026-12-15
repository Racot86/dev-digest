/* Meta row: PR number + title on the left, run totals on the right. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { MultiAgentRun } from "@devdigest/shared";
import { formatCost } from "@/lib/cost";
import { formatSeconds } from "../../helpers";
import { s } from "../../styles";

export function MetaRow({ run }: { run: MultiAgentRun }) {
  const t = useTranslations("runs");
  return (
    <div style={s.metaRow}>
      <span className="mono" style={{ color: "var(--text-muted)" }}>
        #{run.pr_number ?? "—"}
      </span>
      <span style={s.metaTitle}>{run.pr_title ?? t("page.untitledPr")}</span>
      <span style={s.metaRight}>
        <Icon.Cpu size={14} style={{ color: "var(--accent)" }} />
        {t("page.meta", {
          count: run.agent_count,
          duration: formatSeconds(run.total_duration_ms),
          cost: formatCost(run.total_cost_usd),
        })}
      </span>
    </div>
  );
}
