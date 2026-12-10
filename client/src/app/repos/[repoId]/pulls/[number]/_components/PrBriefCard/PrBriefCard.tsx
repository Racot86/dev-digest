"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Card, SectionLabel, Skeleton } from "@devdigest/ui";
import { useBrief, useGenerateBrief } from "@/lib/hooks/brief";
import { BriefBanner } from "./BriefBanner";
import { BriefMissingList } from "./BriefMissingList";
import { s } from "./styles";

/** Top "PR Brief" card: verdict banner, summary, freshness notes. Risks/focus are sibling components. */
export function PrBriefCard({ prId }: { prId: string }) {
  const t = useTranslations("brief");
  const { data, isLoading, isError, refetch } = useBrief(prId);
  const gen = useGenerateBrief(prId);
  const brief = data?.brief ?? null;
  const pending = gen.isPending;

  const action = (
    <Button
      kind="ghost"
      size="sm"
      icon={brief ? "RefreshCw" : undefined}
      disabled={pending || isLoading}
      onClick={() => gen.mutate()}
    >
      {brief ? t("refresh") : t("generate")}
    </Button>
  );

  return (
    <Card pad style={{ marginBottom: 0 }}>
      <SectionLabel icon="FileText" right={action}>
        {t("title")}
      </SectionLabel>
      <div style={s.stack} aria-busy={pending || isLoading}>
        <BriefBanner prId={prId} />
        {gen.isError && (
          <div role="alert" style={s.error}>
            <span>{t("error")}</span>
            <Button kind="secondary" size="sm" disabled={pending} onClick={() => gen.mutate()}>
              {t("retry")}
            </Button>
          </div>
        )}
        {isError && !brief && (
          <div role="alert" style={s.error}>
            <span>{t("loadError")}</span>
            <Button kind="secondary" size="sm" onClick={() => refetch()}>
              {t("retry")}
            </Button>
          </div>
        )}
        {(pending || isLoading) && (
          <div style={s.stack}>
            <span className="sr-only" role="status">{t("generating")}</span>
            <Skeleton height={14} width="90%" />
            <Skeleton height={14} width="75%" />
          </div>
        )}
        {!pending && !isLoading && !isError && !brief && <p style={s.meta}>{t("unavailableHint")}</p>}
        {!pending && brief && (
          <>
            <p style={s.summary}>{brief.summary}</p>
            {data?.stale && <p style={s.note}>{t("stale")}</p>}
            <p style={s.meta}>{t("generatedAt", { date: new Date(brief.generated_at).toLocaleString() })}</p>
            <BriefMissingList items={brief.missing_context} />
            {(brief.dropped.risks > 0 || brief.dropped.review_focus > 0) && (
              <p style={s.meta}>
                {t("dropped", { risks: brief.dropped.risks, focus: brief.dropped.review_focus })}
              </p>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
