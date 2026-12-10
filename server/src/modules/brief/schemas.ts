import { z } from 'zod';
import { RiskSeverity } from '@devdigest/shared';

/**
 * What the model returns. Internal (not a shared contract). Deliberately free of
 * `.min/.max/.int` refinements: OpenAI strict json_schema rejects some keywords, so
 * caps, trimming and integer-line checks happen in `grounding.ts`. `line` accepts a
 * string so one bad value drops one item instead of failing the whole response.
 */
export const BriefModelOutput = z.object({
  summary: z.string(),
  risks: z.array(
    z.object({
      kind: z.string(),
      title: z.string(),
      explanation: z.string(),
      severity: RiskSeverity,
      file_refs: z.array(z.string()),
    }),
  ),
  review_focus: z.array(
    z.object({
      file: z.string(),
      line: z.union([z.number(), z.string()]),
      reason: z.string(),
    }),
  ),
});
export type BriefModelOutput = z.infer<typeof BriefModelOutput>;
