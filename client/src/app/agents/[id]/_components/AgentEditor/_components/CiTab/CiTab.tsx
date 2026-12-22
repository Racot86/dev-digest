/* CiTab — agent editor "CI" tab: empty state or deployment list, Fail-CI-on
   control, recent runs, and the Export wizard (AC-51…AC-57). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { Agent, CiInstallation, CiRefreshResult } from "@devdigest/shared";
import { useCiInstallations, useCiRefresh } from "@/lib/hooks/ci";
import { ExportWizard } from "./ExportWizard";
import { FailOnControl } from "./FailOnControl";
import { InstallationRow } from "./InstallationRow";
import { RecentRuns } from "./RecentRuns";
import { s } from "./styles";

export function CiTab({ agent }: { agent: Agent }) {
  const t = useTranslations("ci.tab");
  const { data: installations, isLoading, isError, refetch } = useCiInstallations(agent.id);
  const refresh = useCiRefresh();
  const [sync, setSync] = React.useState<CiRefreshResult | null>(null);
  // `wizard` is closed (null) or open with an optional installation to prefill from.
  const [wizard, setWizard] = React.useState<{ from: CiInstallation | null } | null>(null);

  // Sync this agent's installations on mount (AC-34); the ref guard keeps StrictMode from double-firing.
  const synced = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (synced.current === agent.id) return;
    synced.current = agent.id;
    refresh.mutate({ agent_id: agent.id }, { onSuccess: (res) => setSync(res) });
  }, [agent.id, refresh]);

  const list = installations ?? [];
  let body: React.ReactNode;
  if (isLoading) {
    body = <Skeleton height={120} />;
  } else if (isError) {
    body = <ErrorState title={t("loadError")} onRetry={() => refetch()} />;
  } else if (list.length === 0) {
    body = (
      <div style={s.emptyWrap}>
        <EmptyState icon="Workflow" title={t("emptyTitle")} body={t("emptyBody")} cta={t("addToCi")} onCta={() => setWizard({ from: null })} />
      </div>
    );
  } else {
    body = (
      <>
        <div style={s.headRow}>
          <h2 style={s.h2}>{t("heading")}</h2>
          <Badge color="var(--ok)" bg="var(--ok-bg)" dot>
            {t("activeIn", { count: list.length })}
          </Badge>
          <div style={{ marginLeft: "auto" }}>
            <Button kind="primary" size="sm" icon="Plus" onClick={() => setWizard({ from: null })}>
              {t("addToCi")}
            </Button>
          </div>
        </div>
        <FailOnControl agent={agent} />
        {sync?.errors.map((e) => (
          <div key={e.installation_id} role="alert" style={s.warning}>
            {t("syncWarning", { repo: e.repo, message: e.message })}
          </div>
        ))}
        {list.map((inst) => (
          <InstallationRow key={inst.id} inst={inst} onUpdate={() => setWizard({ from: inst })} />
        ))}
        <button type="button" style={s.addRepo} onClick={() => setWizard({ from: null })}>
          <Icon.Plus size={15} />
          {t("addRepository")}
        </button>
        <RecentRuns agentId={agent.id} />
      </>
    );
  }

  return (
    <div style={s.wrap}>
      {wizard && <ExportWizard agent={agent} from={wizard.from} onClose={() => setWizard(null)} />}
      {body}
    </div>
  );
}
