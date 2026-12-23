/* Quick agent choice on the PR page: checkboxes + "Run multi-agent review (N)".
   Estimates and the full setup stay on the Configure run page. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import { useAgents } from "../../../../../../../lib/hooks/agents";
import { useStartMultiAgentRun } from "../../../../../../../lib/hooks/multi-agent";
import { MAX_AGENTS } from "../../../../multi-agent/constants";
import { s } from "./styles";

export function MultiAgentPicker({
  repoId,
  prId,
  onClose,
}: {
  repoId: string;
  prId: string;
  onClose: () => void;
}) {
  const t = useTranslations("prReview.runReview");
  const router = useRouter();
  const { data: agents } = useAgents();
  const start = useStartMultiAgentRun();
  const [picked, setPicked] = React.useState<string[] | null>(null);
  const ref = React.useRef<HTMLDivElement>(null);

  const all = agents ?? [];
  const selected = picked ?? all.filter((a) => a.enabled).map((a) => a.id).slice(0, MAX_AGENTS);
  const full = selected.length >= MAX_AGENTS;

  React.useEffect(() => {
    ref.current?.focus();
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const toggle = (id: string) =>
    setPicked(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  const submit = () =>
    start
      .mutateAsync({ repoId, prId, agentIds: selected })
      .then((res) => {
        onClose();
        if (res.multi_agent_run_id) router.push(`/repos/${repoId}/multi-agent?run=${res.multi_agent_run_id}`);
      })
      .catch(() => undefined); // shown from start.isError

  return (
    <div ref={ref} role="dialog" aria-label={t("pickAgents")} tabIndex={-1} style={s.picker}>
      <div style={s.pickerTitle}>{t("pickAgents")}</div>
      {all.map((a) => {
        const on = selected.includes(a.id);
        return (
          <label key={a.id} style={s.pickerRow}>
            <input type="checkbox" checked={on} disabled={!on && full} onChange={() => toggle(a.id)} />
            <span>{a.name}</span>
          </label>
        );
      })}
      {start.isError && (
        <div role="alert" style={s.pickerError}>
          {t("multiFailed")}
        </div>
      )}
      <Button kind="primary" size="sm" disabled={selected.length === 0} loading={start.isPending} onClick={submit}>
        {t("runMulti", { count: selected.length })}
      </Button>
      <Button kind="secondary" size="sm" onClick={() => router.push(`/repos/${repoId}/multi-agent?view=configure&pr=${prId}`)}>
        {t("moreOptions")}
      </Button>
    </div>
  );
}
