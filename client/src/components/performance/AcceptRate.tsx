"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { PerfMetrics } from "@devdigest/shared";
import { formatPercent } from "./format";
import { s } from "./styles";

type Props = {
  metrics: Pick<PerfMetrics, "accept_rate" | "accepted" | "decided" | "small_sample">;
  minDecided: number;
};

/** Rate with its denominator; few decisions are marked as a small sample. */
export function AcceptRate({ metrics, minDecided }: Props) {
  const t = useTranslations("agentPerformance");
  return (
    <span style={s.rate}>
      <span>{formatPercent(metrics.accept_rate)}</span>
      <span style={s.muted}>{t("decidedOf", { accepted: metrics.accepted, decided: metrics.decided })}</span>
      {metrics.small_sample && (
        <span style={s.smallSample} title={t("smallSampleHint", { min: minDecided })}>
          {t("smallSample")}
        </span>
      )}
    </span>
  );
}
