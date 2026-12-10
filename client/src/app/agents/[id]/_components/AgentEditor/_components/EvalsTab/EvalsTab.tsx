/* EvalsTab — agent editor Evals tab: metrics, cases, Run all evals, history + drawer + compare. */
"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon, Skeleton } from "@devdigest/ui";
import type { EvalCase } from "@devdigest/shared";
import { ConfirmModal } from "@/components/ConfirmModal";
import { EvalCaseModal, MetricsStrip, RunHistorySection, RunStatusBadge, useRunControl } from "@/components/eval";
import { useDeleteEvalCase, useEvalAgentSummary, useEvalCases, useEvalRuns } from "@/lib/hooks/eval";
import { useActiveRepo } from "@/lib/repo-context";
import { CaseRow } from "./CaseRow";

const newCaseLink: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 6, height: 28, padding: "0 12px", borderRadius: 6,
  background: "var(--accent)", color: "#fff", fontSize: 12, fontWeight: 600, textDecoration: "none",
};

export function EvalsTab({ agentId, agentName, caseId, onCaseChange }: { agentId: string; agentName?: string; caseId?: string | null; onCaseChange?: (id: string | null) => void }) {
  const t = useTranslations("eval.evalsTab");
  // Cases are created from PR findings ("Turn into eval case"), so "New eval case" opens the PR list.
  const { repoId } = useActiveRepo();
  const newCaseHref = repoId ? `/repos/${repoId}/pulls` : "/";
  const cases = useEvalCases(agentId);
  const summary = useEvalAgentSummary(agentId);
  const runs = useEvalRuns(agentId);
  const control = useRunControl(agentId, runs.data?.items);
  const del = useDeleteEvalCase();
  const [deleting, setDeleting] = useState<EvalCase | null>(null);

  const list = cases.data ?? [];
  const active = list.filter((c) => c.status === "active").length;
  const passed = list.filter((c) => c.last_outcome?.outcome === "passed").length;
  const editing = caseId ? list.find((c) => c.id === caseId) ?? null : null;

  return (
    <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "flex", alignItems: "center" }}>
        <div>
          <h2 style={{ fontSize: 11, letterSpacing: "0.06em", margin: 0 }}>{t("metricsTitle")}</h2>
          <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--text-muted)" }}>{t("metricsSubtitle")}</p>
        </div>
        <span style={{ flex: 1 }} />
        <Link href={`/eval/${agentId}`} style={{ fontSize: 12 }}>{t("viewDashboard")}</Link>
      </div>
      <MetricsStrip trend={summary.data?.trend} latest={summary.data?.latest_done ?? null} previousSameDataset={summary.data?.previous_same_dataset_done ?? null} />

      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>{t("casesHeading")}</h2>
        {list.length > 0 ? <Badge color={passed === list.length ? "var(--ok)" : "var(--warn)"}>{t("passing", { passed, total: list.length })}</Badge> : null}
        <span style={{ flex: 1 }} />
        {control.current ? <RunStatusBadge run={control.current} /> : null}
        <Button kind="secondary" size="sm" icon="Play" disabled={control.busy || active === 0} onClick={control.run}>
          {control.busy ? t("running") : t("runAll", { count: active })}
        </Button>
        <Link href={newCaseHref} style={newCaseLink} title={t("newCaseHint")}>
          <Icon.Plus size={14} /> {t("newCase")}
        </Link>
      </div>
      {active === 0 && cases.data ? <p style={{ margin: 0, fontSize: 12, color: "var(--text-muted)" }}>{t("runAllHint")}</p> : null}
      {control.error ? <p role="alert" style={{ margin: 0, color: "var(--crit)" }}>{control.error}</p> : null}

      {cases.isLoading ? <Skeleton height={64} /> : null}
      {cases.isError ? <p role="alert">{t("loadFailed")}</p> : null}
      {cases.data && list.length === 0 ? <p style={{ color: "var(--text-muted)" }}>{t("emptyCases")}</p> : null}
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {list.map((c) => (
          <CaseRow key={c.id} c={c} onRun={() => onCaseChange?.(c.id)} onEdit={() => onCaseChange?.(c.id)} onDelete={() => setDeleting(c)} />
        ))}
      </ul>
      {del.isError ? <p role="alert" style={{ color: "var(--crit)" }}>{t("deleteFailed")}</p> : null}

      <RunHistorySection runs={runs.data?.items ?? []} />

      {editing ? <EvalCaseModal mode="edit" agentName={agentName} evalCase={editing} onClose={() => onCaseChange?.(null)} onSaved={() => onCaseChange?.(null)} /> : null}
      {deleting ? (
        <ConfirmModal
          title={t("deleteTitle")}
          body={t("deleteBody", { name: deleting.name })}
          confirmLabel={t("delete")}
          cancelLabel={t("cancel")}
          onCancel={() => setDeleting(null)}
          onConfirm={() => del.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
        />
      ) : null}
    </div>
  );
}
