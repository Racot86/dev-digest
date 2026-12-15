/* CiRunsTable — 9-column grid of ingested CI runs (AC-47). Every string that
   originates from GitHub/an artifact is rendered as plain text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import type { CiRun } from "@devdigest/shared";
import { CiFindingsCell, CiStatusBadge, SafeGithubLink, formatTimestamp, shortSha } from "@/components/ci";
import { formatCost } from "@/lib/cost";
import { githubPrUrl } from "@/lib/github-urls";
import { GRID } from "./constants";
import { s } from "./styles";

const COLUMNS = ["timestamp", "pullRequest", "agent", "source", "duration", "findings", "cost", "status", "job"] as const;

function PullRequestCell({ run }: { run: CiRun }) {
  if (run.pr_number == null) return <span style={s.mono}>—</span>;
  const label = `${run.repo ? `${run.repo}` : ""}#${run.pr_number}`;
  const sha = shortSha(run.head_sha);
  const url = run.repo ? githubPrUrl(run.repo, run.pr_number) : null;
  return (
    <div style={s.ellipsis}>
      <SafeGithubLink href={url} mono>
        {label}
      </SafeGithubLink>
      {sha && <span className="mono" style={{ ...s.mono, marginLeft: 8 }}>{sha}</span>}
    </div>
  );
}

export function CiRunsTable({ runs, agentNames }: { runs: CiRun[]; agentNames: Map<string, string> }) {
  const t = useTranslations("ci.runs");
  return (
    <div role="table" aria-label={t("title")} style={s.card}>
      <div role="row" style={{ ...s.head, gridTemplateColumns: GRID }}>
        {COLUMNS.map((c) => (
          <div role="columnheader" key={c}>
            {t(`table.${c}`)}
          </div>
        ))}
      </div>
      {runs.map((r, i) => {
        const agentLabel = r.agent_id ? (agentNames.get(r.agent_id) ?? r.agent ?? t("deletedAgent")) : (r.agent ?? t("deletedAgent"));
        return (
          <div
            role="row"
            key={r.id}
            style={{ ...s.row, gridTemplateColumns: GRID, borderBottom: i < runs.length - 1 ? "1px solid var(--border)" : "none" }}
          >
            <span role="cell" className="mono" style={s.mono}>{formatTimestamp(r.ran_at)}</span>
            <div role="cell" style={{ minWidth: 0 }}><PullRequestCell run={r} /></div>
            <span role="cell" style={{ ...s.ellipsis, display: "inline-flex", alignItems: "center", gap: 6, color: "var(--text-secondary)" }}>
              <Icon.Cpu size={13} style={{ color: "var(--text-muted)", flexShrink: 0 }} />
              <span style={s.ellipsis}>{agentLabel}</span>
            </span>
            <div role="cell"><Badge color="var(--text-secondary)" icon="Workflow">{t("source")}</Badge></div>
            <span role="cell" className="tnum">{r.duration_s != null ? `${Math.round(r.duration_s)}s` : "—"}</span>
            <div role="cell"><CiFindingsCell critical={r.critical} warning={r.warning} suggestion={r.suggestion} /></div>
            <span role="cell" className="mono tnum" style={{ color: "var(--text-secondary)" }}>{formatCost(r.cost_usd)}</span>
            <div role="cell"><CiStatusBadge status={r.status} /></div>
            <div role="cell"><SafeGithubLink href={r.github_url} mono>{t("job")}</SafeGithubLink></div>
          </div>
        );
      })}
    </div>
  );
}
