"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import { isValidRange, PERIOD_KINDS, periodQuery, type Period } from "../../lib/period";
import { s } from "./styles";

type Props = { value: Period; onChange: (next: Period) => void };

/** 1 day / 30 days / custom from–to (UTC days). */
export function PeriodSelector({ value, onChange }: Props) {
  const t = useTranslations("agentPerformance.period");
  const [custom, setCustom] = React.useState(value.period === "custom");
  const [from, setFrom] = React.useState(value.period === "custom" ? value.from : "");
  const [to, setTo] = React.useState(value.period === "custom" ? value.to : "");
  // The drafts follow the URL (back / forward) without remounting, so focus stays on the button.
  const [shown, setShown] = React.useState(periodQuery(value));
  if (shown !== periodQuery(value)) {
    setShown(periodQuery(value));
    setCustom(value.period === "custom");
    setFrom(value.period === "custom" ? value.from : "");
    setTo(value.period === "custom" ? value.to : "");
  }
  const active = custom ? "custom" : value.period;
  const invalid = !!from && !!to && !isValidRange(from, to);

  return (
    <div style={s.period} role="group" aria-label={t("label")}>
      {PERIOD_KINDS.map((kind) => (
        <Button
          key={kind}
          size="sm"
          kind={active === kind ? "primary" : "secondary"}
          aria-pressed={active === kind}
          onClick={() => {
            if (kind === "custom") return setCustom(true);
            setCustom(false);
            if (kind !== value.period) onChange({ period: kind });
          }}
        >
          {t(kind)}
        </Button>
      ))}
      {custom && (
        <>
          <label style={s.dateLabel}>
            {t("from")}
            <input type="date" style={s.date} value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label style={s.dateLabel}>
            {t("to")}
            <input type="date" style={s.date} value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <Button size="sm" disabled={!isValidRange(from, to)} onClick={() => onChange({ period: "custom", from, to })}>
            {t("apply")}
          </Button>
          <span style={s.muted}>{t("utcDays")}</span>
          {invalid && (
            <span role="alert" style={s.invalid}>
              {t("invalidRange")}
            </span>
          )}
        </>
      )}
    </div>
  );
}
