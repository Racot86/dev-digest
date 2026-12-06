"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { Card, Icon, SectionLabel } from "@devdigest/ui";
import type { PrFile, Risk } from "@devdigest/shared";
import { useBrief } from "@/lib/hooks/brief";
import { SEVERITY_META } from "./constants";
import { parseFileRef, severityRank } from "./helpers";
import { NotInDiff } from "./NotInDiff";
import { useOpenRef } from "./useOpenRef";
import { s } from "./styles";

interface RiskListProps {
  prId: string;
  files: PrFile[];
  onOpenInDiff: (file: string, line: number | null) => void;
}

function RiskRow({ risk, onOpen }: { risk: Risk; onOpen: (file: string, line: number | null) => void }) {
  const t = useTranslations("brief");
  const [expanded, setExpanded] = useState(false);
  const meta = SEVERITY_META[risk.severity];
  const SevIcon = Icon[meta.icon];
  const regionId = `risk-${risk.kind}-${risk.title}`.replace(/\s+/g, "-");
  return (
    <li style={s.riskRow}>
      <div style={s.riskHead}>
        <span style={s.severity(meta.color, meta.bg)}>
          <SevIcon size={12} />
          {t(`severity.${risk.severity}`)}
        </span>
        <span style={s.riskTitle}>{risk.title}</span>
        <button
          type="button"
          style={s.toggle}
          aria-expanded={expanded}
          aria-controls={regionId}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? t("risk.collapse") : t("risk.expand")}
          <Icon.ChevronDown size={14} style={{ transform: expanded ? "rotate(180deg)" : "none" }} />
        </button>
      </div>
      <div style={s.refs}>
        {risk.file_refs.map((ref) => {
          const { file, line } = parseFileRef(ref);
          return (
            <button
              key={ref}
              type="button"
              style={s.ref}
              aria-label={t("risk.openFile", { file: ref })}
              onClick={() => onOpen(file, line)}
            >
              {ref}
            </button>
          );
        })}
      </div>
      {expanded && (
        <p id={regionId} style={s.explanation}>
          {risk.explanation}
        </p>
      )}
    </li>
  );
}

export function RiskList({ prId, files, onOpenInDiff }: RiskListProps) {
  const t = useTranslations("brief");
  const { data } = useBrief(prId);
  const { open, notInDiff } = useOpenRef(files, onOpenInDiff);
  const risks = data?.brief?.risks.risks;
  if (!risks) return null;
  if (risks.length === 0) {
    return (
      <Card pad style={{ marginBottom: 0 }}>
        <SectionLabel icon="AlertTriangle">{t("block.risks")}</SectionLabel>
        <p style={s.explanation}>{t("noRisks")}</p>
      </Card>
    );
  }
  const sorted = [...risks].sort((a, b) => severityRank(a.severity) - severityRank(b.severity));
  return (
    <Card pad style={{ marginBottom: 0 }}>
      <SectionLabel icon="AlertTriangle">{t("block.risks")}</SectionLabel>
      <ul style={s.list}>
        {sorted.map((r) => (
          <RiskRow key={`${r.kind}:${r.title}`} risk={r} onOpen={open} />
        ))}
      </ul>
      <NotInDiff show={notInDiff} />
    </Card>
  );
}
