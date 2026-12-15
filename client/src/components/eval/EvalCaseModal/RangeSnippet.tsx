/* RangeSnippet — read-only render of one file's hunks from the case input diff,
   with the expected NEW-side range highlighted. Plain text only (React escapes). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { fileRows, inRange } from "./helpers";
import { s } from "./styles";

export function RangeSnippet({
  diff,
  file,
  start,
  end,
}: {
  diff: string;
  file: string;
  start: number | null;
  end: number | null;
}) {
  const t = useTranslations("evalCase");
  const rows = React.useMemo(() => fileRows(diff, file), [diff, file]);
  const hasRange = start !== null && end !== null;
  return (
    <div style={s.snippet} data-testid="range-snippet">
      <div style={s.snippetCaption}>
        {hasRange ? (
          <span role="note" aria-label={t("snippet.expectedRange", { start, end })}>
            {t("snippet.expectedRange", { start, end })}
          </span>
        ) : (
          t("snippet.noRange")
        )}
      </div>
      {rows.length === 0 ? (
        <div style={{ padding: 10 }}>{t("snippet.empty")}</div>
      ) : (
        rows.map((r, i) => {
          const hit = hasRange && inRange(r, start, end);
          return (
            <div key={i} className="mono" style={{ ...s.mono, ...s.row(r.kind, hit) }} data-expected={hit ? "true" : undefined}>
              <span style={s.gutter}>{r.newNo ?? ""}</span>
              <span>{r.text}</span>
            </div>
          );
        })
      )}
    </div>
  );
}
