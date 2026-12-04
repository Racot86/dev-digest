/* SeverityCounters — one chip per severity level with that level's finding
   count ("3 CRITICAL · 5 WARNING · 2 SUGGESTION"). Clicking a chip filters the
   run's list to that level; clicking the active chip clears the filter. Purely
   presentational: counts and the active level come from FindingsPanel. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SEV } from "@devdigest/ui";
import type { Severity } from "@devdigest/shared";
import { SEVERITY_LEVELS } from "./constants";
import { s } from "./styles";

export function SeverityCounters({
  counts,
  active,
  onChange,
}: {
  counts: Record<Severity, number>;
  active: Severity | null;
  onChange: (next: Severity | null) => void;
}) {
  const t = useTranslations("prReview");

  return (
    <div role="group" aria-label={t("panel.severityFilterLabel")} style={s.counters}>
      {SEVERITY_LEVELS.map((sev, i) => {
        const isActive = active === sev;
        // An empty level has nothing to filter to — but the active chip always
        // stays clickable so the filter can be cleared.
        const disabled = counts[sev] === 0 && !isActive;
        const tone = SEV[sev];
        return (
          <React.Fragment key={sev}>
            {i > 0 && (
              <span aria-hidden style={s.counterSeparator}>
                ·
              </span>
            )}
            <button
              type="button"
              aria-pressed={isActive}
              disabled={disabled}
              onClick={() => onChange(isActive ? null : sev)}
              className="tnum"
              style={{
                ...s.counter,
                color: isActive ? "#fff" : tone.c,
                background: isActive ? tone.c : "transparent",
                border: `1px solid ${tone.c}`,
                opacity: disabled ? 0.4 : active && !isActive ? 0.55 : 1,
                cursor: disabled ? "default" : "pointer",
              }}
            >
              {t(`panel.severityCount.${sev}`, { count: counts[sev] })}
            </button>
          </React.Fragment>
        );
      })}
    </div>
  );
}
