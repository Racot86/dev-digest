/* CiRunsView — /ci-runs: header + Refresh, URL-synced filters, runs table,
   empty state and non-blocking per-installation sync warnings. */
"use client";

import React from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import type { CiRefreshResult } from "@devdigest/shared";
import { AppShell } from "@/components/app-shell";
import { relativeTime } from "@/components/ci";
import { useAgents } from "@/lib/hooks/agents";
import { useCiRefresh, useCiRuns } from "@/lib/hooks/ci";
import { useToast } from "@/lib/toast";
import { isStatusValue } from "./constants";
import { CiRunsFilters } from "./CiRunsFilters";
import { CiRunsTable } from "./CiRunsTable";
import { s } from "./styles";

export function CiRunsView() {
  const t = useTranslations("ci.runs");
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const toast = useToast();

  const agentId = search.get("agent_id") ?? "";
  const repo = search.get("repo") ?? "";
  const rawStatus = search.get("status");
  const status = isStatusValue(rawStatus) ? rawStatus : undefined;

  const { data: agents } = useAgents();
  const runs = useCiRuns({ agent_id: agentId || undefined, repo: repo || undefined, status });
  // The repo filter lists every repo that has a run; query once without filters for the options.
  const all = useCiRuns({});
  const refresh = useCiRefresh();
  const [result, setResult] = React.useState<CiRefreshResult | null>(null);
  const [, tick] = React.useReducer((n: number) => n + 1, 0);

  const doRefresh = React.useCallback(
    (announce: boolean) =>
      refresh.mutate(undefined, {
        onSuccess: (res) => {
          if (!res) return;
          setResult(res);
          if (announce) toast.success(t("refreshResult", { ingested: res.ingested, rejected: res.rejected.length }));
        },
      }),
    [refresh, toast, t],
  );

  // Sync once on mount (AC-34); the ref guard keeps StrictMode from firing it twice.
  const synced = React.useRef(false);
  React.useEffect(() => {
    if (synced.current) return;
    synced.current = true;
    doRefresh(false);
  }, [doRefresh]);
  // Keep "Last synced <relative>" fresh.
  React.useEffect(() => {
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);

  const setFilter = (key: "agent_id" | "repo" | "status", value: string) => {
    const sp = new URLSearchParams(search.toString());
    if (value) sp.set(key, value);
    else sp.delete(key);
    const qs = sp.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  };

  const agentNames = React.useMemo(() => new Map((agents ?? []).map((a) => [a.id, a.name])), [agents]);
  const agentOptions = (agents ?? []).map((a) => ({ value: a.id, label: a.name }));
  const repoOptions = [...new Set((all.data ?? []).map((r) => r.repo).filter((r): r is string => !!r))]
    .sort()
    .map((r) => ({ value: r, label: r }));

  const crumb = [{ label: t("crumbSkillsLab") }, { label: t("title") }];
  const filtered = !!(agentId || repo || status);
  const rows = runs.data ?? [];

  let body: React.ReactNode;
  if (runs.isLoading) {
    body = (
      <div style={{ margin: "6px 28px" }} aria-busy="true">
        <Skeleton height={48} />
      </div>
    );
  } else if (runs.isError) {
    body = <ErrorState title={t("loadError")} onRetry={() => runs.refetch()} />;
  } else if (rows.length === 0 && !filtered) {
    body = (
      <EmptyState icon="Workflow" title={t("emptyTitle")} body={t("emptyBody")} cta={t("emptyCta")} onCta={() => router.push("/agents")} />
    );
  } else if (rows.length === 0) {
    body = <EmptyState icon="Workflow" title={t("noMatch")} />;
  } else {
    body = <CiRunsTable runs={rows} agentNames={agentNames} />;
  }

  return (
    <AppShell crumb={crumb}>
      <div style={s.header}>
        <div>
          <h1 style={s.title}>{t("title")}</h1>
          <p style={s.subtitle}>{t("subtitle")}</p>
        </div>
        <div style={s.headerRight}>
          <span style={s.synced} aria-live="polite">
            {result ? t("lastSynced", { time: relativeTime(result.synced_at) }) : t("notSynced")}
          </span>
          <Button kind="secondary" size="sm" icon="RefreshCw" loading={refresh.isPending} disabled={refresh.isPending} onClick={() => doRefresh(true)}>
            {refresh.isPending ? t("refreshing") : t("refresh")}
          </Button>
        </div>
      </div>
      <CiRunsFilters agentId={agentId} repo={repo} status={status ?? ""} agents={agentOptions} repos={repoOptions} onChange={setFilter} />
      {result && (result.errors.length > 0 || result.rejected.length > 0) && (
        <div role="alert" style={s.warning}>
          <strong>{t("syncWarningTitle")}</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
            {result.errors.map((e) => (
              <li key={`${e.installation_id}-${e.repo}`}>
                <span className="mono">{e.repo}</span>: {e.message}
              </li>
            ))}
            {result.rejected.map((r) => (
              <li key={`${r.installation_id}-${r.run_id}`}>
                <span className="mono">{r.repo}</span> #{r.run_id}: {r.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
      {body}
    </AppShell>
  );
}
