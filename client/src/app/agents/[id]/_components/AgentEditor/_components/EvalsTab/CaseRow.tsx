/* CaseRow — one eval case card: status icon, name, outcome line, tag chip, small meta chips, edit / delete. */
"use client";

import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import type { EvalCase } from "@devdigest/shared";

const row: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", marginBottom: 8,
  background: "var(--bg-surface)", border: "1px solid var(--border)", borderRadius: 8,
};
const iconBtn: React.CSSProperties = { background: "none", border: 0, cursor: "pointer", color: "var(--text-muted)", padding: 4 };

export function CaseRow({ c, onEdit, onDelete }: { c: EvalCase; onEdit: () => void; onDelete: () => void }) {
  const t = useTranslations("eval.evalsTab");
  const lo = c.last_outcome;
  const outcome = lo && lo.outcome !== "never_run" ? lo : null;
  const needsExpectation = c.expectation_kind == null;
  const tags = c.expectation_kind === "must_not_flag" ? t("emptyExpectation") : [c.severity?.toUpperCase(), c.category].filter(Boolean).join(" · ");
  return (
    <li style={row} data-case-id={c.id}>
      {/* The icon carries the outcome; role=img + label keeps it available to screen readers. */}
      <span role="img" aria-label={outcome ? t(outcome.outcome) : t("neverRun")} style={{ width: 18, display: "inline-flex", justifyContent: "center", color: "var(--text-muted)" }}>
        {outcome?.outcome === "passed" ? <Icon.CheckCircle size={16} style={{ color: "var(--ok)" }} /> : null}
        {outcome?.outcome === "failed" ? <Icon.XCircle size={16} style={{ color: "var(--crit)" }} /> : null}
        {outcome?.outcome === "errored" ? <Icon.AlertTriangle size={16} style={{ color: "var(--warn)" }} /> : null}
        {!outcome ? <Icon.Dot size={16} /> : null}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="mono" style={{ fontWeight: 600 }}>{c.name}</div>
        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
          {outcome ? (
            <>
              {t("expected", { expected: outcome.expected, got: outcome.got })}
            </>
          ) : (
            t("neverRun")
          )}
        </div>
      </div>
      <Badge color="var(--text-muted)" mono>{c.source_kind === "finding" ? t("sourceFinding") : t("sourceManual")}</Badge>
      <Badge color={needsExpectation ? "var(--warn)" : c.status === "active" ? "var(--ok)" : "var(--text-muted)"}>
        {needsExpectation ? t("needsExpectation") : c.status === "active" ? t("statusActive") : t("statusDraft")}
      </Badge>
      {tags ? <Badge color="var(--text-secondary)" mono>{tags}</Badge> : null}
      <button type="button" style={iconBtn} aria-label={`${t("edit")} ${c.name}`} onClick={onEdit}><Icon.Edit size={15} /></button>
      <button type="button" style={iconBtn} aria-label={`${t("delete")} ${c.name}`} onClick={onDelete}><Icon.Trash size={15} /></button>
    </li>
  );
}
