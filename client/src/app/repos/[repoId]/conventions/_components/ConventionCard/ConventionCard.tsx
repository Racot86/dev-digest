/* ConventionCard — one candidate: rule (editable), evidence from real code,
   confidence, and the accept / reject decision. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon } from "@devdigest/ui";
import type { ConventionCandidate, ConventionStatus } from "@devdigest/shared";
import { confidencePercent, evidenceLabel } from "../../helpers";
import { s } from "./styles";

export function ConventionCard({
  candidate,
  evidenceUrl,
  busy,
  onStatus,
  onRule,
}: {
  candidate: ConventionCandidate;
  /** GitHub link to the evidence lines; omitted when the repo is unknown. */
  evidenceUrl?: string;
  busy?: boolean;
  onStatus: (status: ConventionStatus) => void;
  onRule: (rule: string) => void;
}) {
  const t = useTranslations("conventions");
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(candidate.rule);
  const status = candidate.status;
  const label = evidenceLabel(candidate);

  const save = () => {
    const next = draft.trim();
    if (next && next !== candidate.rule) onRule(next);
    setEditing(false);
  };

  // Clicking the active decision again clears it (back to undecided).
  const toggle = (target: ConventionStatus) => onStatus(status === target ? "pending" : target);

  return (
    <article style={s.card(status)} data-status={status} aria-label={candidate.rule}>
      <div style={s.head}>
        {editing ? (
          <textarea
            aria-label={t("card.ruleLabel")}
            value={draft}
            rows={2}
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            style={s.editArea}
          />
        ) : (
          <div style={s.rule}>{candidate.rule}</div>
        )}
        {status === "accepted" && (
          <Badge color="var(--ok)" icon="Check">
            {t("card.accepted")}
          </Badge>
        )}
        {status === "rejected" && (
          <Badge color="var(--crit)" icon="X">
            {t("card.rejected")}
          </Badge>
        )}
      </div>

      <div style={s.meta}>
        <span>{t("card.evidence")}</span>
        {evidenceUrl ? (
          <a
            href={evidenceUrl}
            target="_blank"
            rel="noreferrer"
            className="mono"
            style={s.evidenceLink}
            title={t("card.openOnGithub", { path: candidate.evidence_path })}
          >
            {label}
            <Icon.ExternalLink size={11} />
          </a>
        ) : (
          <span className="mono">{label}</span>
        )}
        <span>
          {t("card.confidence")} {confidencePercent(candidate.confidence)}
        </span>
      </div>

      <pre className="mono" style={s.snippet}>
        {candidate.evidence_snippet}
      </pre>

      <div style={s.actions}>
        {editing ? (
          <>
            <Button kind="primary" size="sm" onClick={save} disabled={!draft.trim()}>
              {t("card.save")}
            </Button>
            <Button
              kind="ghost"
              size="sm"
              onClick={() => {
                setDraft(candidate.rule);
                setEditing(false);
              }}
            >
              {t("card.cancel")}
            </Button>
          </>
        ) : (
          <>
            <Button
              kind={status === "accepted" ? "primary" : "secondary"}
              size="sm"
              icon="Check"
              disabled={busy}
              aria-pressed={status === "accepted"}
              onClick={() => toggle("accepted")}
            >
              {status === "accepted" ? t("card.undo") : t("card.accept")}
            </Button>
            <Button
              kind={status === "rejected" ? "danger" : "secondary"}
              size="sm"
              icon="X"
              disabled={busy}
              aria-pressed={status === "rejected"}
              onClick={() => toggle("rejected")}
            >
              {status === "rejected" ? t("card.undo") : t("card.reject")}
            </Button>
            <Button
              kind="ghost"
              size="sm"
              disabled={busy}
              onClick={() => {
                setDraft(candidate.rule);
                setEditing(true);
              }}
            >
              {t("card.edit")}
            </Button>
          </>
        )}
      </div>
    </article>
  );
}
