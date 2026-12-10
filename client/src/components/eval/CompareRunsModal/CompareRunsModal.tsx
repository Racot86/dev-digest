/* CompareRunsModal — two runs side by side: deltas, dataset warning, skills diff, flipped cases, prompt diff. */
"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import type { EvalCompare, EvalRun } from "@devdigest/shared";
import { useEvalCompare } from "@/lib/hooks/eval";
import { useAgent, useUpdateAgent } from "@/lib/hooks/agents";
import { formatCost } from "@/lib/cost";
import { fmtDeltaPts, fmtPct, runVersion } from "../helpers";
import { MetricCard } from "./MetricCard";
import { PromptLineDiff } from "../PromptLineDiff";
import { PromptVersionLabel } from "../PromptVersionLabel";
import { useDialogKeys } from "../RunDetailDrawer/useDialogKeys";

const COLORS = { recall: "#3b82f6", precision: "#10b981", citation: "#f59e0b", cost: "var(--text-primary)" } as const;
const h4: React.CSSProperties = { margin: "0 0 6px", fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text-muted)" };

const list = (xs: string[], none: string) => (xs.length ? xs.join(", ") : none);

function RunColumn({ run, title }: { run: EvalRun; title: string }) {
  const t = useTranslations("eval.compare");
  return (
    <div style={{ flex: 1, fontSize: 12, color: "var(--text-secondary)", display: "flex", flexWrap: "wrap", gap: "2px 12px" }}>
      <strong style={{ color: "var(--text-primary)" }}>{title}</strong>
      <span>{t("model")}: <span className="mono">{run.model}</span></span>
      <span>{t("prompt")}: <PromptVersionLabel version={run.prompt_version} /></span>
      <span>{t("dataset")}: <span className="mono">{run.dataset_version}</span></span>
      <span>{t("cost")}: {formatCost(run.cost_usd)}</span>
    </div>
  );
}

function Body({ c }: { c: EvalCompare }) {
  const t = useTranslations("eval.compare");
  const none = t("none");
  const bothDone = c.a.status === "done" && c.b.status === "done";
  const partial = (c.a.metrics?.cases_errored ?? 0) > 0 || (c.b.metrics?.cases_errored ?? 0) > 0;
  const d = c.deltas;
  const ma = c.a.metrics;
  const mb = c.b.metrics;
  const rate = (label: string, color: string, oldV: number | null | undefined, newV: number | null | undefined, delta: number | null | undefined) => {
    const pts = delta == null ? 0 : Math.round(delta * 100);
    return <MetricCard label={label} oldText={fmtPct(oldV)} newText={fmtPct(newV)} color={color} deltaText={fmtDeltaPts(delta)} better={delta == null || pts === 0 ? null : pts > 0} />;
  };
  const cd = d.cost_usd;
  const costDelta = cd == null ? "—" : cd === 0 ? "→" : `${cd > 0 ? "▲" : "▼"}${formatCost(Math.abs(cd))}`;
  const invalid = d.invalid_citation_count;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16 }}>
      {!c.same_dataset ? (
        <div role="alert" style={{ padding: 10, borderRadius: 6, background: "var(--warn-bg)", color: "var(--warn)", fontSize: 13 }}>
          {t("datasetWarning", {
            a: c.a.dataset_version, b: c.b.dataset_version,
            added: list(c.dataset_diff.added, none), removed: list(c.dataset_diff.removed, none), changed: list(c.dataset_diff.changed, none),
          })}
        </div>
      ) : null}
      {partial ? <div role="status" style={{ fontSize: 13, color: "var(--warn)" }}>{t("partial")}</div> : null}
      {!bothDone ? (
        <p style={{ color: "var(--text-muted)", margin: 0 }}>{t("notDone")}</p>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 12 }}>
            {rate(t("recall"), COLORS.recall, ma?.recall, mb?.recall, d.recall)}
            {rate(t("precision"), COLORS.precision, ma?.precision, mb?.precision, d.precision)}
            {rate(t("citation"), COLORS.citation, ma?.grounding_pass_rate, mb?.grounding_pass_rate, d.grounding_pass_rate)}
            <MetricCard label={t("cost")} oldText={formatCost(c.a.cost_usd)} newText={formatCost(c.b.cost_usd)} color={COLORS.cost} deltaText={costDelta} better={cd == null || cd === 0 ? null : cd < 0} />
          </div>
          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            {t("invalidCitations")}: <span className="tnum">{ma?.invalid_citation_count ?? "—"} → {mb?.invalid_citation_count ?? "—"}</span>
            {invalid == null ? "" : ` (${invalid > 0 ? "+" : ""}${invalid})`}
          </div>
        </>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <RunColumn run={c.a} title={t("runA")} />
        <RunColumn run={c.b} title={t("runB")} />
      </div>
      <section style={{ fontSize: 12 }}>
        <h4 style={h4}>{t("skills")}</h4>
        <div>{t("skillsAdded", { names: list(c.skills_diff.added, none) })}</div>
        <div>{t("skillsRemoved", { names: list(c.skills_diff.removed, none) })}</div>
        <div>{t("skillsChanged", { names: list(c.skills_diff.version_changed, none) })}</div>
      </section>
      {c.flipped_cases.length > 0 ? (
        <section style={{ fontSize: 12 }}>
          <h4 style={h4}>{t("flipped")}</h4>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {c.flipped_cases.map((f) => (
              <li key={f.case_id}>{t("flippedRow", { name: f.name, from: f.a_passed ? t("pass") : t("fail"), to: f.b_passed ? t("pass") : t("fail") })}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <section>
        <h4 style={h4}>{t("promptDiff")}</h4>
        <div style={{ display: "flex", gap: 14, fontSize: 11, color: "var(--text-muted)", marginBottom: 8 }}>
          <span><span aria-hidden="true" style={{ color: "var(--code-del-text)" }}>▪</span> {t("legendOld", { version: runVersion(c.a) })}</span>
          <span><span aria-hidden="true" style={{ color: "var(--code-add-text)" }}>▪</span> {t("legendNew", { version: runVersion(c.b) })}</span>
        </div>
        <PromptLineDiff a={c.system_prompt.a} b={c.system_prompt.b} />
      </section>
    </div>
  );
}

export function CompareRunsModal({ a, b, onClose }: { a: string; b: string; onClose: () => void }) {
  const t = useTranslations("eval.compare");
  const ref = useRef<HTMLDivElement>(null);
  const { data, isLoading, isError } = useEvalCompare(a, b);
  const agent = useAgent(data?.b.agent_id);
  const update = useUpdateAgent();
  useDialogKeys(ref, onClose);
  const promote = () => {
    if (!data) return;
    update.mutate({ id: data.b.agent_id, patch: { system_prompt: data.system_prompt.b } }, { onSuccess: onClose });
  };
  const same = !!data && agent.data?.system_prompt === data.system_prompt.b;
  const footer = (
    <div style={{ display: "flex", justifyContent: "flex-start", alignItems: "center", gap: 8 }}>
      <Button kind="secondary" onClick={onClose}>{t("close")}</Button>
      {data ? (
        <Button kind="primary" icon="GitBranch" disabled={same || update.isPending || !agent.data || data.b.status !== "done"} onClick={promote}>
          {t("promote", { version: runVersion(data.b) })}
        </Button>
      ) : null}
      {update.isError ? <span role="alert" style={{ fontSize: 12, color: "var(--crit)" }}>{t("promoteFailed")}</span> : null}
    </div>
  );
  return (
    <div ref={ref}>
      <Modal
        width={900}
        title={data ? t("titleVersions", { a: runVersion(data.a), b: runVersion(data.b) }) : t("title")}
        subtitle={data ? t("subtitle", { count: data.b.case_count }) : undefined}
        onClose={onClose}
        footer={footer}
      >
        <div style={{ padding: "16px 24px 24px" }}>
          {isLoading ? <p>{t("loading")}</p> : null}
          {isError ? <p role="alert">{t("error")}</p> : null}
          {data ? <Body c={data} /> : null}
        </div>
      </Modal>
    </div>
  );
}
