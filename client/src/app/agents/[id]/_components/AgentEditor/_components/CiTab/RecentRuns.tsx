/* RecentRuns — the agent's 10 latest CI runs + a link to /ci-runs filtered by agent (AC-57). */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CiFindingsCell, CiStatusBadge, SafeGithubLink, formatTimestamp } from "@/components/ci";
import { formatCost } from "@/lib/cost";
import { githubPrUrl } from "@/lib/github-urls";
import { useCiRuns } from "@/lib/hooks/ci";
import { s } from "./styles";

export function RecentRuns({ agentId }: { agentId: string }) {
  const t = useTranslations("ci.tab");
  const tr = useTranslations("ci.runs");
  const { data: runs } = useCiRuns({ agent_id: agentId, limit: 10 });
  return (
    <section style={{ marginTop: 28 }} aria-label={t("recentRuns")}>
      <div style={s.headRow}>
        <h3 style={{ ...s.h2, fontSize: 14 }}>{t("recentRuns")}</h3>
        <Link href={`/ci-runs?agent_id=${encodeURIComponent(agentId)}`} style={{ marginLeft: "auto", fontSize: 12.5, color: "var(--accent-text)" }}>
          {t("viewAllRuns")}
        </Link>
      </div>
      {!runs || runs.length === 0 ? (
        <div style={s.muted}>{t("noRecentRuns")}</div>
      ) : (
        <div style={{ border: "1px solid var(--border)", borderRadius: 8, background: "var(--bg-elevated)" }}>
          {runs.map((r) => (
            <div key={r.id} style={s.runRow}>
              <span className="mono" style={s.muted}>{formatTimestamp(r.ran_at)}</span>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {r.pr_number != null ? (
                  <SafeGithubLink href={r.repo ? githubPrUrl(r.repo, r.pr_number) : null} mono>
                    {`${r.repo ?? ""}#${r.pr_number}`}
                  </SafeGithubLink>
                ) : (
                  "—"
                )}
              </span>
              <CiStatusBadge status={r.status} />
              <CiFindingsCell critical={r.critical} warning={r.warning} suggestion={r.suggestion} />
              <span className="mono tnum" style={s.muted}>{formatCost(r.cost_usd)}</span>
              <SafeGithubLink href={r.github_url} mono>{tr("job")}</SafeGithubLink>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
