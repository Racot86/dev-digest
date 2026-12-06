/* UnanchoredFindings — footer list for review findings whose line is not part
   of the rendered patch, so a finding is never lost. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import { cs } from "../comments";
import type { DiffFindingApi } from "../findings";

export function UnanchoredFindings({
  findings,
  renderFinding,
}: {
  findings: FindingRecord[];
  renderFinding: DiffFindingApi["renderFinding"];
}) {
  const t = useTranslations("shell");
  if (findings.length === 0) return null;
  return (
    <div style={cs.outdatedWrap} data-testid="unanchored-findings">
      <span style={cs.outdatedTitle}>
        {t("diffViewer.unanchoredTitle", { count: findings.length })}
      </span>
      {findings.map((f) => renderFinding(f))}
    </div>
  );
}
