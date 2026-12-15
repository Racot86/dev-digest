/* Disagreements — "Where agents disagree": similar findings grouped across
   agents, with each agent's take. Ported from screen_multiagent.jsx
   ConflictsSection. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SectionLabel, Toggle } from "@devdigest/ui";
import type { FindingGroup } from "@devdigest/shared";
import { SEVERITY_COLOR } from "../../constants";
import { visibleGroups } from "../../helpers";
import { s } from "../../styles";

export function Disagreements({ groups }: { groups: FindingGroup[] }) {
  const t = useTranslations("runs");
  const [onlyConflicts, setOnlyConflicts] = React.useState(false);
  const shown = visibleGroups(groups, onlyConflicts);

  return (
    <section style={s.disagree}>
      <SectionLabel
        icon="Activity"
        right={
          <label style={s.toggleLabel}>
            {t("conflicts.onlyConflicts")}
            <Toggle on={onlyConflicts} onChange={setOnlyConflicts} size={15} />
          </label>
        }
      >
        {t("conflicts.title")}
      </SectionLabel>
      {shown.length === 0 ? (
        <p style={s.agree}>{t("conflicts.empty")}</p>
      ) : (
        <div style={s.groupList}>
          {shown.map((g) => (
            <div key={g.key} style={s.groupCard}>
              <div style={s.groupHead}>
                <Icon.Code size={13} style={{ color: "var(--text-muted)" }} />
                <span className="mono" style={{ fontSize: 12 }}>
                  {g.file}:{g.start_line}
                </span>
                <span style={s.groupTitle}>{g.title}</span>
              </div>
              <div style={s.takesGrid(g.takes.length)}>
                {g.takes.map((tk) => {
                  const flagged = tk.verdict !== "ignored";
                  return (
                    <div key={tk.run_id} style={s.take}>
                      <div style={s.takeAgent}>{tk.agent_name}</div>
                      <div style={s.verdictRow}>
                        <span
                          style={s.dot(
                            tk.verdict === "ignored" ? "var(--text-muted)" : SEVERITY_COLOR[tk.verdict],
                          )}
                        />
                        <span style={s.verdict(flagged)}>
                          {tk.verdict === "ignored" ? t("conflicts.didNotFlag") : tk.verdict}
                        </span>
                      </div>
                      <div style={s.takeNote}>{tk.note}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
