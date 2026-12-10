"use client";

import React from "react";
import type { Verdict } from "@devdigest/shared";
import { usePrReviews } from "@/lib/hooks/reviews";
import { VerdictBanner } from "../VerdictBanner";
import { latestVerdictReview } from "./helpers";

/** Verdict + PR score from the latest completed review run; renders nothing without one. */
export function BriefBanner({ prId }: { prId: string }) {
  const { data } = usePrReviews(prId);
  const review = latestVerdictReview(data);
  if (!review || !review.verdict) return null;
  const blockers = review.findings.filter((f) => f.severity === "CRITICAL" && !f.dismissed_at).length;
  return (
    <VerdictBanner
      verdict={review.verdict as Verdict}
      summary={review.summary}
      score={review.score}
      findingsCount={review.findings.length}
      blockers={blockers}
      agentName={review.agent_name}
    />
  );
}
