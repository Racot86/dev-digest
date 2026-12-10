import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";

const state = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock("@/lib/hooks/eval", () => ({
  useEvalCompare: () => ({ data: state.data, isLoading: false, isError: false }),
}));

const agent = vi.hoisted(() => ({ prompt: "current", mutate: vi.fn(), pending: false }));
vi.mock("@/lib/hooks/agents", () => ({
  useAgent: () => ({ data: { id: "a", system_prompt: agent.prompt } }),
  useUpdateAgent: () => ({ mutate: agent.mutate, isPending: agent.pending, isError: false }),
}));

import { CompareRunsModal } from "./CompareRunsModal";
import { renderIntl, mkRun } from "../testUtils";

afterEach(cleanup);

const base = (over: Record<string, unknown> = {}) => ({
  a: mkRun({ id: "a", dataset_version: "d1" }), b: mkRun({ id: "b", dataset_version: "d2", prompt_version: "v8", agent_version: 8 }),
  same_dataset: false, dataset_diff: { added: ["case-x"], removed: [], changed: [] },
  deltas: { recall: 0.04, precision: -0.02, grounding_pass_rate: null, invalid_citation_count: 0, cost_usd: 0.02 },
  system_prompt: { a: "one\ntwo", b: "one\nthree" }, skills_diff: { added: ["s1"], removed: [], version_changed: [] },
  flipped_cases: [{ case_id: "c", name: "stripe-leak", a_passed: false, b_passed: true }], warnings: [], ...over,
});

describe("CompareRunsModal", () => {
  it("shows deltas, dataset warning with ids, flipped cases and prompt diff; hides deltas when a run is not done", () => {
    state.data = base();
    renderIntl(<CompareRunsModal a="a" b="b" onClose={vi.fn()} />);
    // Contract: deltas ×100 with sign; mismatched datasets warn with ids; partial runs keep deltas.
    expect(screen.getByText("▲4pt")).toBeInTheDocument();
    expect(screen.getByText("▼2pt")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/d1 vs d2.*case-x/);
    expect(screen.getByText(/A run has errored cases/)).toBeInTheDocument();
    expect(screen.getByText(/stripe-leak: fail to pass/)).toBeInTheDocument();
    expect(screen.getByText(/three/)).toBeInTheDocument();
    cleanup();
    state.data = base({ a: mkRun({ id: "a", status: "running" }) });
    renderIntl(<CompareRunsModal a="a" b="b" onClose={vi.fn()} />);
    expect(screen.getByText(/Both runs must be finished/)).toBeInTheDocument();
    expect(screen.queryByText("▲4pt")).not.toBeInTheDocument();
  });

  it("Promote sets the agent system prompt to run B's prompt then closes; disabled when already current", () => {
    state.data = base();
    const onClose = vi.fn();
    agent.mutate.mockImplementation((_v: unknown, o: { onSuccess: () => void }) => o.onSuccess());
    renderIntl(<CompareRunsModal a="a" b="b" onClose={onClose} />);
    // Contract: PUT payload is B's prompt; modal closes on success.
    fireEvent.click(screen.getByRole("button", { name: /Promote v8/ }));
    expect(agent.mutate).toHaveBeenCalledWith({ id: "a", patch: { system_prompt: "one\nthree" } }, expect.anything());
    expect(onClose).toHaveBeenCalled();
    cleanup();
    agent.prompt = "one\nthree";
    renderIntl(<CompareRunsModal a="a" b="b" onClose={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Promote v8/ })).toBeDisabled();
  });
});
