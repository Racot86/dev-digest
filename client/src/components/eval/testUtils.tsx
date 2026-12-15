import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import evalMessages from "../../../messages/en/eval.json";

export const renderIntl = (ui: ReactElement) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: evalMessages }}>
      {ui}
    </NextIntlClientProvider>,
  );

export const mkRun = (over: Record<string, unknown> = {}) =>
  ({
    id: "r1", agent_id: "a", agent_name: "A", status: "done", provider: "openai", model: "gpt-4.1",
    prompt_version: "v7", agent_version: 7, dataset_version: "d1", case_count: 3, trials: 1,
    metrics: { recall: 0.82, precision: 0.91, grounding_pass_rate: 0.95, invalid_citation_count: 1, true_positives: 9, false_positives: 2, unlabelled_findings: 4, duplicate_findings: 1, cases_passed: 2, cases_total: 3, cases_errored: 1 },
    cost_usd: 0.23, tokens_in: 1, tokens_out: 1, started_at: "2026-05-29", progress: { done: 3, total: 3 }, ...over,
  }) as never;
