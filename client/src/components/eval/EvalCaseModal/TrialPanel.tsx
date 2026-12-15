/* TrialPanel — inline result of a dry-run "Run case": outcome, expected vs got, cost, duration. */
"use client";

import { useTranslations } from "next-intl";
import type { EvalCaseTrial } from "@devdigest/shared";
import { formatCost } from "@/lib/cost";
import { trialExpected, trialOutcome } from "../helpers";
import { s } from "./styles";

export type TrialState = { kind: "ok"; trial: EvalCaseTrial } | { kind: "error"; message: string } | null;

export function TrialPanel({ state }: { state: TrialState }) {
  const t = useTranslations("evalCase.trial");
  if (!state) return null;
  if (state.kind === "error") return <div role="alert" style={s.banner}>{state.message}</div>;
  const { trial } = state;
  const outcome = trialOutcome(trial);
  return (
    <div role="status" aria-label={t("title")} style={s.lastRun(outcome === "passed")} data-testid="trial-result">
      <strong>{t(outcome)}</strong>
      {" · "}{t("detail", { expected: trialExpected(trial), got: trial.kept_findings.length })}
      {" · "}{t("findings", { count: trial.kept_findings.length })}
      {" · "}{t("cost", { cost: formatCost(trial.cost_usd) })}
      {" · "}{t("duration", { seconds: (trial.duration_ms / 1000).toFixed(1) })}
      {trial.errored && trial.error ? <div>{trial.error}</div> : null}
      <div style={s.muted}>{t("note")}</div>
    </div>
  );
}
