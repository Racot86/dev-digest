"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import type { DownstreamImpact } from "@devdigest/shared";
import { callerHref, callerLabel } from "./helpers";
import { s } from "./styles";

interface BlastSymbolRowProps {
  impact: DownstreamImpact;
  repoFullName: string | null;
  headSha: string | null;
  defaultOpen?: boolean;
}

export function BlastSymbolRow({ impact, repoFullName, headSha, defaultOpen = false }: BlastSymbolRowProps) {
  const t = useTranslations("blast");
  const [open, setOpen] = React.useState(defaultOpen);
  const Chevron = open ? Icon.ChevronDown : Icon.ChevronRight;

  return (
    <li style={s.row}>
      <button
        type="button"
        style={s.rowHeader}
        aria-expanded={open}
        aria-label={t(open ? "collapse" : "expand", { symbol: impact.symbol })}
        onClick={() => setOpen((v) => !v)}
      >
        <Chevron size={14} style={{ color: "var(--text-muted)", flexShrink: 0 }} aria-hidden="true" />
        <Icon.Code size={14} style={{ color: "var(--text-muted)", flexShrink: 0 }} aria-hidden="true" />
        <span className="mono" style={s.symbolName}>{`${impact.symbol}()`}</span>
        {impact.file && <span className="mono" style={s.muted}>{t("declaredIn", { file: impact.file })}</span>}
        <span style={s.count}>{t("callerCount", { count: impact.callers.length })}</span>
      </button>

      {open && (
        <div style={s.body}>
          {impact.callers.length > 0 && (
            <ul style={{ ...s.list, gap: 3 }}>
              {impact.callers.map((c) => {
                const href = callerHref(repoFullName, headSha, c);
                return (
                  <li key={`${c.file}:${c.line}:${c.name}`} style={s.callerLine}>
                    <span style={s.muted} aria-hidden="true">↳</span>
                    {href ? (
                      <a className="mono" style={s.callerLink} href={href} target="_blank" rel="noopener noreferrer">
                        {callerLabel(c)}
                      </a>
                    ) : (
                      <span className="mono">{callerLabel(c)}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {impact.endpoints_affected.length > 0 && (
            <div style={s.chips} role="group" aria-label={t("endpoints")}>
              {impact.endpoints_affected.map((e) => (
                <Badge key={e} icon="Globe" mono color="var(--accent-text)" bg="var(--accent-bg)">
                  {e}
                </Badge>
              ))}
            </div>
          )}

          {impact.crons_affected.length > 0 && (
            <div style={s.chips} role="group" aria-label={t("crons")}>
              {impact.crons_affected.map((c) => (
                <Badge key={c} icon="Clock" mono color="var(--warn)" bg="var(--warn-bg)">
                  {c}
                </Badge>
              ))}
            </div>
          )}
        </div>
      )}
    </li>
  );
}
