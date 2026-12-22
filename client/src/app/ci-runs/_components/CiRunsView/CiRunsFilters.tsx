/* CiRunsFilters — agent / repo / status dropdowns (ANDed; owned by URL params). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { STATUS_VALUES } from "./constants";
import { s } from "./styles";

interface Option {
  value: string;
  label: string;
}

function FilterSelect({
  label,
  allLabel,
  value,
  options,
  onChange,
}: {
  label: string;
  allLabel: string;
  value: string;
  options: Option[];
  onChange: (v: string) => void;
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} style={s.select}>
      <option value="">{allLabel}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function CiRunsFilters({
  agentId,
  repo,
  status,
  agents,
  repos,
  onChange,
}: {
  agentId: string;
  repo: string;
  status: string;
  agents: Option[];
  repos: Option[];
  onChange: (key: "agent_id" | "repo" | "status", value: string) => void;
}) {
  const t = useTranslations("ci.runs.filters");
  const st = useTranslations("ci.status");
  const statusOptions = STATUS_VALUES.map((v) => ({
    value: v,
    label: st(v === "succeeded" ? "passed" : v === "no_findings" ? "noFindings" : v),
  }));
  return (
    <div style={s.filters}>
      <FilterSelect label={t("agent")} allLabel={t("allAgents")} value={agentId} options={agents} onChange={(v) => onChange("agent_id", v)} />
      <FilterSelect label={t("repo")} allLabel={t("allRepos")} value={repo} options={repos} onChange={(v) => onChange("repo", v)} />
      <FilterSelect label={t("status")} allLabel={t("allStatuses")} value={status} options={statusOptions} onChange={(v) => onChange("status", v)} />
    </div>
  );
}
