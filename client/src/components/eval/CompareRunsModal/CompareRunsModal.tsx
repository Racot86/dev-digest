/* CompareRunsModal — two runs side by side: deltas, dataset warning, skills diff, flipped cases, prompt diff. */
"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { Modal } from "@devdigest/ui";
import type { EvalCompare, EvalRun } from "@devdigest/shared";
import { useEvalCompare } from "@/lib/hooks/eval";
import { formatCost } from "@/lib/cost";
import { fmtDeltaPts, fmtPct } from "../helpers";
import { PromptLineDiff } from "../PromptLineDiff";
import { PromptVersionLabel } from "../PromptVersionLabel";
import { useDialogKeys } from "../RunDetailDrawer/useDialogKeys";

const list = (xs: string[], none: string) => (xs.length ? xs.join(", ") : none);

function RunColumn({ run, title }: { run: EvalRun; title: string }) {
  const t = useTranslations("eval.compare");
  return (
    <div style={{ flex: 1, fontSize: 13 }}>
      <strong>{title}</strong>
      <div>{t("model")}: <span className="mono">{run.model}</span></div>
      <div>{t("prompt")}: <PromptVersionLabel version={run.prompt_version} /></div>
      <div>{t("dataset")}: <span className="mono">{run.dataset_version}</span></div>
      <div>{t("cost")}: {formatCost(run.cost_usd)}</div>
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
  const costDelta = d.cost_usd == null ? "—" : `${d.cost_usd < 0 ? "−" : "+"}${formatCost(Math.abs(d.cost_usd))}`;
  const rows: [string, string, string, string][] = [
    [t("recall"), fmtPct(ma?.recall), fmtPct(mb?.recall), fmtDeltaPts(d.recall)],
    [t("precision"), fmtPct(ma?.precision), fmtPct(mb?.precision), fmtDeltaPts(d.precision)],
    [t("grounding"), fmtPct(ma?.grounding_pass_rate), fmtPct(mb?.grounding_pass_rate), fmtDeltaPts(d.grounding_pass_rate)],
    [t("invalidCitations"), String(ma?.invalid_citation_count ?? "—"), String(mb?.invalid_citation_count ?? "—"),
      d.invalid_citation_count == null ? "—" : String(d.invalid_citation_count)],
    [t("cost"), formatCost(c.a.cost_usd), formatCost(c.b.cost_usd), costDelta],
  ];
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ display: "flex", gap: 16 }}>
        <RunColumn run={c.a} title={t("runA")} />
        <RunColumn run={c.b} title={t("runB")} />
      </div>
      {!c.same_dataset ? (
        <div role="alert" style={{ padding: 10, borderRadius: 6, background: "var(--warn-bg)", color: "var(--warn)" }}>
          {t("datasetWarning", {
            a: c.a.dataset_version, b: c.b.dataset_version,
            added: list(c.dataset_diff.added, none), removed: list(c.dataset_diff.removed, none), changed: list(c.dataset_diff.changed, none),
          })}
        </div>
      ) : null}
      {partial ? <div role="status" style={{ fontSize: 13, color: "var(--warn)" }}>{t("partial")}</div> : null}
      <section>
        <h4 style={{ margin: "0 0 6px" }}>{t("metrics")}</h4>
        {!bothDone ? (
          <p style={{ color: "var(--text-muted)" }}>{t("notDone")}</p>
        ) : (
          <table style={{ borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr>
              <th scope="col" style={{ textAlign: "left", paddingRight: 24 }}>{t("metric")}</th>
              <th scope="col" style={{ textAlign: "left", paddingRight: 24 }}>{t("runA")}</th>
              <th scope="col" style={{ textAlign: "left", paddingRight: 24 }}>{t("runB")}</th>
              <th scope="col" style={{ textAlign: "left" }}>{t("delta")}</th>
            </tr></thead>
            <tbody>
              {rows.map(([k, a, b, v]) => (
                <tr key={k}>
                  <th scope="row" style={{ textAlign: "left", fontWeight: 400, paddingRight: 24 }}>{k}</th>
                  <td className="tnum" style={{ paddingRight: 24 }}>{a}</td>
                  <td className="tnum" style={{ paddingRight: 24 }}>{b}</td>
                  <td className="tnum">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section style={{ fontSize: 13 }}>
        <h4 style={{ margin: "0 0 6px" }}>{t("skills")}</h4>
        <div>{t("skillsAdded", { names: list(c.skills_diff.added, none) })}</div>
        <div>{t("skillsRemoved", { names: list(c.skills_diff.removed, none) })}</div>
        <div>{t("skillsChanged", { names: list(c.skills_diff.version_changed, none) })}</div>
      </section>
      {c.flipped_cases.length > 0 ? (
        <section style={{ fontSize: 13 }}>
          <h4 style={{ margin: "0 0 6px" }}>{t("flipped")}</h4>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {c.flipped_cases.map((f) => (
              <li key={f.case_id}>{t("flippedRow", { name: f.name, from: f.a_passed ? t("pass") : t("fail"), to: f.b_passed ? t("pass") : t("fail") })}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <section>
        <h4 style={{ margin: "0 0 6px" }}>{t("promptDiff")}</h4>
        <PromptLineDiff a={c.system_prompt.a} b={c.system_prompt.b} />
      </section>
    </div>
  );
}

export function CompareRunsModal({ a, b, onClose }: { a: string; b: string; onClose: () => void }) {
  const t = useTranslations("eval.compare");
  const ref = useRef<HTMLDivElement>(null);
  const { data, isLoading, isError } = useEvalCompare(a, b);
  useDialogKeys(ref, onClose);
  return (
    <div ref={ref}>
      <Modal width={820} title={t("title")} onClose={onClose}>
        <div style={{ padding: "16px 24px 24px" }}>
          {isLoading ? <p>{t("loading")}</p> : null}
          {isError ? <p role="alert">{t("error")}</p> : null}
          {data ? <Body c={data} /> : null}
        </div>
      </Modal>
    </div>
  );
}
