/* ConfigureStep — step 3: trigger chips (opened/synchronize locked on, reopened
   toggles), Post-results radios, Fail-CI-on hint, "manual edits were replaced" notice. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, FormField, Icon } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { POST_AS, type PostAs } from "./constants";
import { s } from "./styles";

const chip = (on: boolean, locked: boolean): React.CSSProperties => ({
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  padding: "5px 12px",
  borderRadius: 6,
  fontSize: 13,
  fontWeight: 500,
  border: `1px solid ${on ? "var(--accent)" : "var(--border)"}`,
  background: on ? "var(--accent-bg)" : "transparent",
  color: on ? "var(--accent-text)" : "var(--text-secondary)",
  cursor: locked ? "default" : "pointer",
  opacity: locked ? 0.85 : 1,
});

export function ConfigureStep({
  agent,
  reopened,
  onReopened,
  postAs,
  onPostAs,
  editsReplaced,
  busy,
}: {
  agent: Agent;
  reopened: boolean;
  onReopened: (v: boolean) => void;
  postAs: PostAs;
  onPostAs: (v: PostAs) => void;
  editsReplaced: boolean;
  busy: boolean;
}) {
  const t = useTranslations("ci.wizard");
  const tab = useTranslations("ci.tab");
  return (
    <div style={s.maxWidth600} aria-busy={busy}>
      <FormField label={t("triggerLabel")}>
        <div style={s.chips}>
          {(["opened", "synchronize"] as const).map((k) => (
            <button key={k} type="button" aria-pressed="true" aria-disabled="true" title={t("triggerLocked")} style={chip(true, true)}>
              <Icon.Check size={13} />
              {t(`triggers.${k}`)}
            </button>
          ))}
          <button type="button" aria-pressed={reopened} onClick={() => onReopened(!reopened)} style={chip(reopened, false)}>
            {reopened && <Icon.Check size={13} />}
            {t("triggers.reopened")}
            <span style={s.triggerOptional}>{t("triggerOptional")}</span>
          </button>
        </div>
      </FormField>
      <div role="radiogroup" aria-label={t("postResultsLabel")}>
        <FormField label={t("postResultsLabel")}>
          <div style={s.radioCol}>
            {POST_AS.map((o) => (
              <label key={o.value} style={s.radioLabel}>
                <input type="radio" name="ci-post-as" value={o.value} checked={postAs === o.value} onChange={() => onPostAs(o.value)} style={s.accent} />
                {t(`postAs.${o.labelKey}`)}
                {o.recommended && <Badge color="var(--accent-text)" bg="var(--accent-bg)">{t("recommended")}</Badge>}
              </label>
            ))}
          </div>
        </FormField>
      </div>
      {editsReplaced && (
        <div role="status" style={s.warnBox}>
          {t("editsReplaced")}
        </div>
      )}
      <div style={s.infoBox}>
        <Icon.Info size={15} style={s.infoIcon} />
        <div style={s.infoText}>
          <div style={s.infoTitle}>
            {t("failOnCurrent", { value: tab(`failOn.${agent.ci_fail_on}`) })}
          </div>
          {t("failOnHint")}
        </div>
      </div>
    </div>
  );
}
