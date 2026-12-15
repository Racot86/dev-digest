/* EvalActionButton — "Turn into eval case" / "Open eval case" on a finding card.
   Own component so the evalCase i18n namespace is only read when an action exists. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import { evalCaseHref } from "@/components/eval/EvalCaseModal/helpers";
import { s } from "./styles";

export function EvalActionButton({
  findingId,
  agentId,
  existingCaseId,
  decided,
  onOpen,
}: {
  findingId: string;
  agentId: string;
  existingCaseId: string | null;
  decided: boolean;
  onOpen: () => void;
}) {
  const te = useTranslations("evalCase");
  if (existingCaseId) {
    return (
      <Link href={evalCaseHref(agentId, existingCaseId)} style={s.evalLink}>
        {te("action.open")}
      </Link>
    );
  }
  const reasonId = `eval-reason-${findingId}`;
  return (
    <>
      <Button
        kind="ghost"
        size="sm"
        icon="Plus"
        disabled={!decided}
        aria-describedby={decided ? undefined : reasonId}
        onClick={onOpen}
      >
        {te("action.turnInto")}
      </Button>
      {!decided && (
        <span id={reasonId} style={s.srOnly}>
          {te("action.needsDecision")}
        </span>
      )}
    </>
  );
}
