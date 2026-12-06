/* SmartDiffGroup — one role group on the Files changed tab: a sticky header
   (role, description, files-with-findings counter, file count) and, when open,
   the group's files in the shared DiffViewer. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import { DiffViewer, type DiffCommentApi, type DiffFindingApi } from "@/components/diff-viewer";
import { COLLAPSED_BY_DEFAULT, ROLE_DESC_KEY, ROLE_LABEL_KEY } from "../DiffTab/constants";
import type { DiffGroupView } from "../DiffTab/helpers";
import { s } from "./styles";

interface SmartDiffGroupProps {
  group: DiffGroupView;
  /** A review exists — only then are counters meaningful (no zero counters before). */
  reviewed: boolean;
  /** Height of the sticky PR header the group header must stick below. */
  stickyTop: number;
  commenting?: DiffCommentApi;
  findings?: DiffFindingApi;
}

export function SmartDiffGroup({ group, reviewed, stickyTop, commenting, findings }: SmartDiffGroupProps) {
  const t = useTranslations("prReview.smartDiff");
  const [open, setOpen] = React.useState(!COLLAPSED_BY_DEFAULT.has(group.role));
  const showCounter = reviewed && group.filesWithFindings > 0;

  return (
    <div style={s.wrap}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={s.header(stickyTop)}
      >
        <Icon.ChevronRight size={14} style={s.chevron(open)} />
        <span style={s.square} aria-hidden />
        <span style={s.label}>{t(ROLE_LABEL_KEY[group.role])}</span>
        <span style={s.desc}>{t(ROLE_DESC_KEY[group.role])}</span>
        <span style={s.spacer} />
        {showCounter && (
          <span
            data-testid="group-finding-count"
            style={s.counter}
            title={t("filesWithFindings", { count: group.filesWithFindings })}
            aria-label={t("filesWithFindings", { count: group.filesWithFindings })}
          >
            <span style={s.dot} aria-hidden />
            {group.filesWithFindings}
          </span>
        )}
        <span style={s.count}>{t("filesCount", { count: group.files.length })}</span>
      </button>
      {open && <DiffViewer files={group.files} commenting={commenting} findings={findings} />}
    </div>
  );
}
