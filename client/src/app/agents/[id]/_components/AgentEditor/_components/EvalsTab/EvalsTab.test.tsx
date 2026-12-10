import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import { renderIntl, mkRun } from "@/components/eval/testUtils";

const cases = [
  { id: "c1", name: "stripe-key-leak", status: "active", source_kind: "finding", expectation_kind: "must_find", severity: "CRITICAL", category: "security", last_outcome: { outcome: "passed", expected: 1, got: 1 } },
  { id: "c2", name: "never-ran", status: "draft", source_kind: "manual", expectation_kind: "must_find", last_outcome: null },
];
vi.mock("@/lib/hooks/eval", () => ({
  useEvalCases: () => ({ data: cases }),
  useEvalAgentSummary: () => ({ data: { latest_done: null, previous_same_dataset_done: null, trend: [] } }),
  useEvalRuns: () => ({ data: { items: [] } }),
  useEvalRunStatus: () => ({ data: null }),
  useStartEvalRun: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null }),
  useDeleteEvalCase: () => ({ mutate: vi.fn(), isError: false }),
}));
vi.mock("@/components/eval/EvalCaseModal", () => ({ EvalCaseModal: () => <div role="dialog">edit modal</div> }));

import { EvalsTab } from "./EvalsTab";
void mkRun;

afterEach(cleanup);

describe("EvalsTab", () => {
  it("lists cases with outcome / never run, counts active cases and opens the ?case= modal", () => {
    renderIntl(<EvalsTab agentId="a" caseId="c1" />);
    // Contract: passed case shows expected/got, unrun case says never run, Run all counts active cases only.
    expect(screen.getByText("stripe-key-leak")).toBeInTheDocument();
    expect(screen.getByText(/expected 1 finding, got 1/)).toBeInTheDocument();
    expect(screen.getByText("never run")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run all evals" })).toBeEnabled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    // Pill counts passed cases; per-row edit / delete icon buttons and the new-case link exist.
    expect(screen.getByText("1 / 2 passing")).toBeInTheDocument();
    // The outcome icon is labelled for screen readers.
    expect(screen.getByRole("img", { name: "passed" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit never-ran" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /New eval case/ })).toBeInTheDocument();
    expect(screen.getByText("CRITICAL · security")).toBeInTheDocument();
  });
});
