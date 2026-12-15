/* EstimateLine — the "~Ns · $x" hint next to the run button. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { formatCost } from "@/lib/cost";
import { formatSeconds } from "../../helpers";
import { s } from "../../styles";

export interface EstimateLineProps {
  est: { durationMs: number | null; costUsd: number | null; missing: number };
}

export function EstimateLine({ est }: EstimateLineProps) {
  const t = useTranslations("runs");
  const values = { duration: formatSeconds(est.durationMs ?? 0), cost: formatCost(est.costUsd) };
  return (
    <span className="mono" style={s.estimate}>
      {est.durationMs == null
        ? t("page.configure.estimateNone")
        : est.missing === 0
          ? t("page.configure.estimate", values)
          : t("page.configure.estimatePartial", { ...values, missing: est.missing })}
    </span>
  );
}
