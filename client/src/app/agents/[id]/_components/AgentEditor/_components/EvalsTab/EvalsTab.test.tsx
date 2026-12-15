import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderIntl, mkRun } from "@/components/eval/testUtils";

const cases = [
  { id: "c1", name: "stripe-key-leak", status: "active", source_kind: "finding", expectation_kind: "must_find", severity: "CRITICAL", category: "security", last_outcome: { outcome: "passed", expected: 1, got: 1 } },
  { id: "c2", name: "never-ran", status: "draft", source_kind: "manual", expectation_kind: "must_find", last_outcome: null },
];
const tryMutate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/hooks/eval", () => ({
  useTrySavedEvalCase: () => ({ mutate: tryMutate, isPending: false, isError: false }),
  useEvalCases: () => ({ data: cases }),
  useEvalAgentSummary: () => ({ data: { latest_done: null, previous_same_dataset_done: null, trend: [] } }),
  useEvalRuns: () => ({ data: { items: [] } }),
  useEvalRunStatus: () => ({ data: null }),
  useStartEvalRun: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null }),
  useDeleteEvalCase: () => ({ mutate: vi.fn(), isError: false }),
}));
vi.mock("@/components/eval/EvalCaseModal", () => ({ EvalCaseModal: (p: { mode: string }) => <div role="dialog">{p.mode} modal</div> }));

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
    expect(screen.getByRole("button", { name: /New eval case/ })).toBeInTheDocument();
    expect(screen.getByText("CRITICAL · security")).toBeInTheDocument();
  });

  it("Run on a row dry-runs that case; New eval case opens the manual modal", () => {
    renderIntl(<EvalsTab agentId="a" />);
    // Contract: the per-case Run button calls the saved try endpoint with that case id.
    fireEvent.click(screen.getByRole("button", { name: "Run stripe-key-leak" }));
    expect(tryMutate).toHaveBeenCalledWith("c1", expect.anything());
    // Contract: New eval case is a modal in manual mode, not a link to the PR page.
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /New eval case/ }));
    expect(screen.getByRole("dialog")).toHaveTextContent("manual modal");
  });
});
