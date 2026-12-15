/* One selectable agent card on the Configure screen (checkbox semantics). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import { s } from "../../styles";

export interface AgentPickCardProps {
  name: string;
  description: string;
  model: string;
  enabled: boolean;
  color: string;
  on: boolean;
  /** Not selectable: the 6-agent cap is reached and this card is off. */
  locked: boolean;
  /** "12.3s · $0.04" or null when the agent has no history. */
  estimate: string | null;
  onToggle: () => void;
}

export function AgentPickCard({
  name,
  description,
  model,
  enabled,
  color,
  on,
  locked,
  estimate,
  onToggle,
}: AgentPickCardProps) {
  const t = useTranslations("runs");
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-disabled={locked}
      onClick={() => {
        if (!locked) onToggle();
      }}
      style={s.pickCard(on, color, locked)}
    >
      <span style={s.checkBox(on, color)}>
        {on && <Icon.Check size={12} style={{ color: "#fff" }} />}
      </span>
      <span style={s.iconTile(color)}>
        <Icon.Cpu size={16} />
      </span>
      <span style={s.cardText}>
        <span style={{ ...s.cardName, display: "block" }}>
          {name}
          {!enabled && (
            <span style={{ ...s.monoMuted, marginLeft: 8 }}>{t("page.configure.disabledHint")}</span>
          )}
        </span>
        <span style={{ ...s.cardDesc, display: "block" }}>
          {t("page.configure.agentMeta", { description, model })}
        </span>
      </span>
      <span className="mono" style={s.monoMuted}>
        {estimate ?? t("page.configure.noHistory")}
      </span>
    </button>
  );
}
