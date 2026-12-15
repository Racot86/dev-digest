/* FindingsPanel — severity counters/filter + hide-low-confidence + j/k
   navigation + FindingCard list, wiring the accept/dismiss action hook (A2). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Toggle, EmptyState } from "@devdigest/ui";
import type { FindingRecord, Severity } from "@devdigest/shared";
import { FindingCardEval } from "../FindingCard";
import { useFindingAction } from "../../../../../../../lib/hooks/reviews";
import { KEY_TO_ACTION } from "./constants";
import { confidentFindings, countBySeverity, visibleFindings } from "./helpers";
import { SeverityCounters } from "./SeverityCounters";
import { s } from "./styles";

export function FindingsPanel({
  findings,
  prId,
  repoFullName,
  headSha,
  agentId = null,
  targetFindingId = null,
}: {
  findings: FindingRecord[];
  prId: string;
  repoFullName?: string | null;
  headSha?: string | null;
  /** Agent that produced these findings (drives the eval-case action). */
  agentId?: string | null;
  /** Finding to focus (scroll to + expand) on mount/param change. */
  targetFindingId?: string | null;
}) {
  const t = useTranslations("prReview");
  const action = useFindingAction();
  const [hideLow, setHideLow] = React.useState(false);
  const [severity, setSeverity] = React.useState<Severity | null>(null);
  const [focusIdx, setFocusIdx] = React.useState(0);

  // Counters are derived from the findings already in memory (no request) and
  // describe the list as it stands before the severity filter, so each number
  // equals how many cards that level has — also with "hide low confidence" on.
  const counts = React.useMemo(
    () => countBySeverity(confidentFindings(findings, hideLow)),
    [findings, hideLow],
  );
  const shown = React.useMemo(
    () => visibleFindings(findings, hideLow, severity),
    [findings, hideLow, severity],
  );

  const handleSeverity = React.useCallback((next: Severity | null) => {
    setSeverity(next);
    setFocusIdx(0);
  }, []);

  // Focus a specific finding (from a findings popover / deep-link): move the
  // keyboard focus index to it and scroll its card into view.
  // Once per target: `shown` gets a new identity after every accept/dismiss or
  // filter change, and re-focusing then would steal the keyboard focus back.
  const handledTargetRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!targetFindingId) {
      handledTargetRef.current = null;
      return;
    }
    if (handledTargetRef.current === targetFindingId) return;
    const idx = shown.findIndex((f) => f.id === targetFindingId);
    if (idx < 0) return; // not loaded yet (or filtered out) — retry on the next change
    setFocusIdx(idx);
    // Mark the target handled only once the scroll has run: the cleanup below
    // cancels the timer, so marking it earlier would let a re-run of this effect
    // inside the 60 ms (React StrictMode on mount) skip the scroll for good.
    const id = window.setTimeout(() => {
      handledTargetRef.current = targetFindingId;
      document
        .querySelector(`[data-finding-id="${CSS.escape(targetFindingId)}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
    return () => window.clearTimeout(id);
  }, [targetFindingId, shown]);

  // j/k navigation + a/d shortcuts on the focused finding (keyboard).
  React.useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "j") setFocusIdx((i) => Math.min(i + 1, shown.length - 1));
      else if (e.key === "k") setFocusIdx((i) => Math.max(i - 1, 0));
      else if (KEY_TO_ACTION[e.key] && shown[focusIdx]) {
        action.mutate({ findingId: shown[focusIdx]!.id, action: KEY_TO_ACTION[e.key]!, prId });
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [shown, focusIdx, action, prId]);

  return (
    <div>
      <div style={s.toolbar}>
        <SeverityCounters counts={counts} active={severity} onChange={handleSeverity} />
        <div style={s.toggleGroup}>
          {t("panel.hideLowConfidence")}
          <Toggle on={hideLow} onChange={setHideLow} size={16} />
        </div>
      </div>

      <div style={s.list}>
        {shown.length === 0 ? (
          <EmptyState icon="Filter" title={t("panel.noMatchTitle")} body={t("panel.noMatchBody")} />
        ) : (
          shown.map((f, i) => (
            <FindingCardEval
              agentId={agentId}
              key={f.id}
              f={f}
              focused={i === focusIdx}
              defaultExpanded={i === 0 || f.id === targetFindingId}
              pending={action.isPending}
              repoFullName={repoFullName}
              headSha={headSha}
              onAction={(act) => {
                const vars = { findingId: f.id, action: act, prId };
                if (act === "learn") return action.mutateAsync(vars);
                action.mutate(vars);
              }}
            />
          ))
        )}
      </div>
    </div>
  );
}
