/* FailOnControl — "Fail CI on" 4-option segmented control (AC-56). Saves through
   the existing agent update, so the Config tab shows the same value. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { Agent, CiFailOn } from "@devdigest/shared";
import { useUpdateAgent } from "../../../../../../../lib/hooks/agents";
import { s } from "./styles";

/** Contract literals kept local (runtime import of the shared barrel breaks next build). */
const OPTIONS = ["never", "critical", "warning", "any"] as const satisfies readonly CiFailOn[];

export function FailOnControl({ agent }: { agent: Agent }) {
  const t = useTranslations("ci.tab");
  const update = useUpdateAgent();
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);

  const choose = (v: CiFailOn) => {
    if (v !== agent.ci_fail_on) update.mutate({ id: agent.id, patch: { ci_fail_on: v } });
  };
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const n = (i + step + OPTIONS.length) % OPTIONS.length;
    refs.current[n]?.focus();
    choose(OPTIONS[n]!);
  };

  return (
    <div style={s.card}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 13, fontWeight: 600 }}>{t("failOnTitle")}</div>
        <div style={{ ...s.muted, marginTop: 2 }}>{t("failOnHint")}</div>
      </div>
      <div role="radiogroup" aria-label={t("failOnLabel")} style={s.segmented}>
        {OPTIONS.map((v, i) => {
          const on = agent.ci_fail_on === v;
          return (
            <button
              key={v}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              disabled={update.isPending}
              onClick={() => choose(v)}
              onKeyDown={(e) => onKey(e, i)}
              style={{
                padding: "5px 12px",
                fontSize: 12,
                fontWeight: 600,
                borderRadius: 5,
                border: "none",
                cursor: "pointer",
                background: on ? "var(--bg-elevated)" : "transparent",
                color: on ? "var(--text-primary)" : "var(--text-muted)",
              }}
            >
              {t(`failOn.${v}`)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
