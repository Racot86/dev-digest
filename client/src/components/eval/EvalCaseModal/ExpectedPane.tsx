/* ExpectedPane — live read-only JSON preview of the structured expectation,
   plus the last-run banner when the case has one. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalCaseLastOutcome } from "@devdigest/shared";
import { expectedJson, parseLine, type CaseFormState } from "./helpers";
import { s } from "./styles";

export function ExpectedPane({
  form, title, lastOutcome, children,
}: { form: CaseFormState; title: string; lastOutcome?: EvalCaseLastOutcome | null; children: React.ReactNode }) {
  const t = useTranslations("evalCase");
  const mustNot = form.expectation_kind === "must_not_flag";
  const start = parseLine(form.start_line);
  const end = parseLine(form.end_line);
  const last = lastOutcome && lastOutcome.outcome !== "never_run" ? lastOutcome : null;
  const lastKey = last?.outcome === "passed" ? "lastPassed" : last?.outcome === "errored" ? "lastErrored" : "lastFailed";
  return (
    <>
      <div style={s.paneHead}>
        <div style={s.label}>{t("expected.title")}</div>
        <span style={s.validBadge}>✓ {t("expected.validJson")}</span>
      </div>
      <pre style={s.codeBlock} aria-label={t("expected.title")} data-testid="expected-json">{expectedJson(form, title)}</pre>
      {mustNot && (
        <div style={s.muted}>
          {start !== null && end !== null
            ? t("expected.mustNotFlag", { file: form.file, start, end })
            : t("expected.mustNotFlagNoRange", { file: form.file })}
        </div>
      )}
      {children}
      {last && (
        <div role="status" style={s.lastRun(last.outcome === "passed")}>
          <strong>{t(`expected.${lastKey}`)}</strong>
          {" · "}{t("expected.lastDetail", { expected: last.expected, got: last.got })}
        </div>
      )}
    </>
  );
}
