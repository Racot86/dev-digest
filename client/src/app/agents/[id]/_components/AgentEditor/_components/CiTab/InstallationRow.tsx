/* InstallationRow — one CI installation of the agent (AC-53/54/55). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon } from "@devdigest/ui";
import type { CiInstallation } from "@devdigest/shared";
import { CiStatusBadge, SafeGithubLink, relativeTime } from "@/components/ci";
import { s } from "./styles";

export function InstallationRow({ inst, onUpdate }: { inst: CiInstallation; onUpdate: () => void }) {
  const t = useTranslations("ci.tab");
  return (
    <div style={s.row}>
      <Icon.GitBranch size={16} style={{ color: "var(--text-muted)" }} />
      <span className="mono" style={{ fontSize: 13, fontWeight: 600, flex: 1, minWidth: 140 }}>
        {inst.repo}
      </span>
      <Badge color="var(--text-secondary)" icon="Workflow">
        {t("githubActions")}
      </Badge>
      <span style={s.muted}>
        {inst.workflow_version != null && t("workflowVersion", { version: inst.workflow_version })}
        {inst.workflow_version != null && inst.agent_version != null && " · "}
        {inst.agent_version != null && t("agentVersion", { version: inst.agent_version })}
      </span>
      <span style={{ fontSize: 12 }}>
        {inst.pr_url ? (
          <SafeGithubLink href={inst.pr_url} label={t("pr")}>
            {t("pr")}
          </SafeGithubLink>
        ) : (
          <span style={s.muted}>{t("zip")}</span>
        )}
      </span>
      {inst.last_run ? (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <CiStatusBadge status={inst.last_run.status} />
          <span style={s.muted}>{relativeTime(inst.last_run.ran_at)}</span>
        </span>
      ) : (
        <span style={s.muted}>{t("noRunsYet")}</span>
      )}
      {inst.outdated && (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <Badge color="var(--warn)" bg="var(--warn-bg)" icon="AlertTriangle">
            {t("outdated")}
          </Badge>
          <span style={s.muted}>{t("outdatedHint")}</span>
        </span>
      )}
      <Button kind="secondary" size="sm" icon="RefreshCw" onClick={onUpdate}>
        {t("updateConfig")}
      </Button>
    </div>
  );
}
