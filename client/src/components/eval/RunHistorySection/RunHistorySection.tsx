/* RunHistorySection — run history table with select-2 -> Compare and the run detail drawer. */
"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { EvalRun } from "@devdigest/shared";
import { CompareRunsModal } from "../CompareRunsModal";
import { RunDetailDrawer } from "../RunDetailDrawer";
import { RunHistoryTable } from "../RunHistoryTable";

export function RunHistorySection({ runs, hasMore, onLoadMore }: { runs: EvalRun[]; hasMore?: boolean; onLoadMore?: () => void }) {
  const t = useTranslations("eval.evalsTab");
  const [selected, setSelected] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);

  // Keep at most two selected: a third pick replaces the oldest.
  const toggle = (id: string) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id].slice(-2)));

  if (runs.length === 0) return <p style={{ color: "var(--text-muted)" }}>{t("historyEmpty")}</p>;
  return (
    <>
      <RunHistoryTable
        runs={runs}
        selected={selected}
        onToggle={toggle}
        onCompare={() => setComparing(true)}
        onOpen={setOpenId}
        hasMore={hasMore}
        onLoadMore={onLoadMore}
      />
      {openId ? <RunDetailDrawer runId={openId} onClose={() => setOpenId(null)} /> : null}
      {comparing && selected.length === 2 ? (
        <CompareRunsModal a={selected[0]!} b={selected[1]!} onClose={() => setComparing(false)} />
      ) : null}
    </>
  );
}
