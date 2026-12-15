import type { LLMProvider } from "./llm";

export interface FindingInput {
  file: string;
  line: number;
  severity: "critical" | "warning" | "suggestion";
  title: string;
}

export interface ReviewSummary {
  headline: string;
  bySeverity: Record<FindingInput["severity"], number>;
  generatedAt: string;
  model: string;
}

export async function summarizeReview(
  llm: LLMProvider,
  model: string,
  findings: FindingInput[],
): Promise<ReviewSummary> {
  const bySeverity = { critical: 0, warning: 0, suggestion: 0 };
  for (const f of findings) bySeverity[f.severity] += 1;

  if (findings.length === 0) {
    return { headline: "No findings.", bySeverity, generatedAt: new Date().toISOString(), model };
  }

  const list = findings.map((f) => `- [${f.severity}] ${f.file}:${f.line} ${f.title}`).join("\n");
  const res = await llm.complete({
    model,
    system: "Summarise these code review findings in one sentence.",
    prompt: list,
  });
  const headline = res.text.trim().split("\n")[0]!.slice(0, 200);
  return { headline, bySeverity, generatedAt: new Date().toISOString(), model };
}
