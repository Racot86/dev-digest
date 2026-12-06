"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel } from "@devdigest/ui";
import { s } from "./styles";
import { IntentCard } from "./IntentCard";
import { BlastRadiusCard } from "../BlastRadiusCard";
import { PrBriefCard, RiskList, FocusList } from "../PrBriefCard";
import type { PrFile } from "@devdigest/shared";

interface OverviewTabProps {
  prBody: string | null | undefined;
  prId: string | null;
  repoId: string;
  repoFullName: string | null;
  headSha: string | null;
  files: PrFile[];
  onOpenInDiff: (file: string, line: number | null) => void;
}

export function OverviewTab({ prBody, prId, repoId, repoFullName, headSha, files, onOpenInDiff }: OverviewTabProps) {
  const t = useTranslations("prReview");
  return (
    <div style={s.root}>
      {prId && (
        <>
          <PrBriefCard prId={prId} />
          <div style={s.cards}>
            <div style={s.column}>
              <IntentCard prId={prId} />
              <RiskList prId={prId} files={files} onOpenInDiff={onOpenInDiff} />
            </div>
            <BlastRadiusCard prId={prId} repoId={repoId} repoFullName={repoFullName} headSha={headSha} />
          </div>
          <FocusList prId={prId} files={files} onOpenInDiff={onOpenInDiff} />
        </>
      )}
      {prBody && (
        <section>
          <SectionLabel icon="MessageSquare">{t("overview.descriptionLabel")}</SectionLabel>
          <div style={s.descriptionBox}>{prBody}</div>
        </section>
      )}
    </div>
  );
}
