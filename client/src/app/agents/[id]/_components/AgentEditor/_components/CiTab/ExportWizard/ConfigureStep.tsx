/* ConfigureStep — step 3: trigger chips (opened/synchronize locked on, reopened
   toggles), Post-results radios, Fail-CI-on hint, "manual edits were replaced" notice. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, FormField, Icon } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { POST_AS, type PostAs } from "./constants";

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
    <div style={{ maxWidth: 600 }} aria-busy={busy}>
      <FormField label={t("triggerLabel")}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
          {(["opened", "synchronize"] as const).map((k) => (
            <button key={k} type="button" aria-pressed="true" aria-disabled="true" title={t("triggerLocked")} style={chip(true, true)}>
              <Icon.Check size={13} />
              {t(`triggers.${k}`)}
            </button>
          ))}
          <button type="button" aria-pressed={reopened} onClick={() => onReopened(!reopened)} style={chip(reopened, false)}>
            {reopened && <Icon.Check size={13} />}
            {t("triggers.reopened")}
            <span style={{ fontSize: 11, opacity: 0.7 }}>{t("triggerOptional")}</span>
          </button>
        </div>
      </FormField>
      <div role="radiogroup" aria-label={t("postResultsLabel")}>
        <FormField label={t("postResultsLabel")}>
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            {POST_AS.map((o) => (
              <label key={o.value} style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 13, color: "var(--text-secondary)", cursor: "pointer" }}>
                <input type="radio" name="ci-post-as" value={o.value} checked={postAs === o.value} onChange={() => onPostAs(o.value)} style={{ accentColor: "var(--accent)" }} />
                {t(`postAs.${o.labelKey}`)}
                {o.recommended && <Badge color="var(--accent-text)" bg="var(--accent-bg)">{t("recommended")}</Badge>}
              </label>
            ))}
          </div>
        </FormField>
      </div>
      {editsReplaced && (
        <div role="status" style={{ padding: "9px 12px", borderRadius: 8, border: "1px solid var(--warn)", background: "var(--warn-bg)", fontSize: 12.5, marginBottom: 14 }}>
          {t("editsReplaced")}
        </div>
      )}
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "11px 13px", borderRadius: 8, border: "1px solid var(--border)", background: "var(--bg-surface)" }}>
        <Icon.Info size={15} style={{ color: "var(--text-muted)", flexShrink: 0, marginTop: 1 }} />
        <div style={{ fontSize: 12.5, color: "var(--text-secondary)", lineHeight: 1.5 }}>
          <div style={{ fontWeight: 600, color: "var(--text-primary)", marginBottom: 4 }}>
            {t("failOnCurrent", { value: tab(`failOn.${agent.ci_fail_on}`) })}
          </div>
          {t("failOnHint")}
        </div>
      </div>
    </div>
  );
}
