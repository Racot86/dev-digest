/* FindingCardEval — FindingCard plus the "Turn into eval case" action resolved
   from the review's agent. Shared by the Findings panel and the Files-changed card.
   Without an agentId no hooks run and no button shows. */
"use client";

import React from "react";
import { FindingCard } from "./FindingCard";
import { useEvalAction } from "./useEvalAction";

type CardProps = Omit<React.ComponentProps<typeof FindingCard>, "evalAction">;

function WithAction({ agentId, ...props }: CardProps & { agentId: string }) {
  const evalAction = useEvalAction(agentId, props.f.id);
  return <FindingCard {...props} evalAction={evalAction} />;
}

export function FindingCardEval({ agentId, ...props }: CardProps & { agentId: string | null | undefined }) {
  return agentId ? <WithAction agentId={agentId} {...props} /> : <FindingCard {...props} />;
}
