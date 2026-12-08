"use client";

import React from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import type { PrHistoryItem } from "@devdigest/shared";
import { githubPrUrl } from "@/lib/github-urls";
import { formatMergedDate } from "./helpers";
import { s } from "./styles";

interface PriorPrsAccordionProps {
  items: PrHistoryItem[];
  loading: boolean;
  repoFullName: string | null;
}

/** Collapsed-by-default list of earlier PRs that touched the same files. An error is passed in as no items. */
export function PriorPrsAccordion({ items, loading, repoFullName }: PriorPrsAccordionProps) {
  const t = useTranslations("blast");
  const locale = useLocale();
  const [open, setOpen] = React.useState(false);
  const Chevron = open ? Icon.ChevronDown : Icon.ChevronRight;

  return (
    <div style={s.divider}>
      <button type="button" style={s.accHeader} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon.History size={14} style={s.chevron} aria-hidden="true" />
        <span>{t("prior.title")}</span>
        <Badge>{loading ? t("prior.loading") : String(items.length)}</Badge>
        <Chevron size={14} style={{ ...s.chevron, marginLeft: "auto" }} aria-hidden="true" />
      </button>

      {open && (
        <div style={s.accBody}>
          {loading ? (
            <p style={s.text} role="status">{t("prior.loading")}</p>
          ) : items.length === 0 ? (
            <p style={s.text}>{t("prior.empty")}</p>
          ) : (
            items.map((pr) => {
              const date = formatMergedDate(pr.merged_at, locale);
              return (
                <div key={pr.pr_number} style={s.priorItem}>
                  <div style={s.priorHead}>
                    {repoFullName ? (
                      <a className="mono" style={s.callerLink} href={githubPrUrl(repoFullName, pr.pr_number)} target="_blank" rel="noopener noreferrer">
                        #{pr.pr_number}
                      </a>
                    ) : (
                      <span className="mono">#{pr.pr_number}</span>
                    )}
                    <span style={s.priorTitle}>{pr.title}</span>
                    <span style={s.muted}>{t("prior.by", { author: pr.author })}</span>
                    {date && <span style={s.muted}>{t("prior.mergedOn", { date })}</span>}
                  </div>
                  {pr.notes && <p style={s.priorNotes}>{pr.notes}</p>}
                  {pr.files_overlap.length > 0 && (
                    <div className="mono" style={s.priorFiles} aria-label={t("prior.filesOverlap")}>
                      {pr.files_overlap.map((f) => (
                        <span key={f}>{f}</span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
