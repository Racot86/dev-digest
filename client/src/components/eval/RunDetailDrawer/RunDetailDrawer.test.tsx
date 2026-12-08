import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";

const state = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock("@/lib/hooks/eval", () => ({
  useEvalRunDetail: () => ({ data: state.data, isLoading: false, isError: false }),
}));

import { RunDetailDrawer } from "./RunDetailDrawer";
import { renderIntl, mkRun } from "../testUtils";

afterEach(cleanup);

const finding = (id: string, title: string) => ({
  id, severity: "WARNING", category: "bug", title, file: "a.ts", start_line: 1, end_line: 2, rationale: "r", confidence: 0.9,
});
const res = (id: string, over: Record<string, unknown>) => ({
  frozen_case_id: id, case_deleted: false, case_snapshot: { name: `case-${id}`, input: { files: [], meta: {} } },
  kept_findings: [], dropped_findings: [], matched: false, matched_finding_ids: [], false_positive_count: 0,
  duplicate_count: 0, unlabelled_count: 0, citation_valid_count: 0, citation_invalid_count: 0,
  passed: false, errored: false, cost_usd: 0.01, tokens_in: 1, tokens_out: 1, duration_ms: 1, ...over,
});

describe("RunDetailDrawer", () => {
  it("renders each result kind, the partial banner, and closes on Escape", () => {
    state.data = {
      ...(mkRun() as object),
      results: [
        res("1", { passed: true, matched: true, matched_finding_ids: ["f1"], kept_findings: [finding("f1", "SQL injection")], duplicate_count: 2, unlabelled_count: 3 }),
        res("2", { passed: false, dropped_findings: [{ finding: finding("f2", "Bad cite"), reason: "line out of range" }] }),
        res("3", { errored: true, error: "model timeout" }),
        res("4", { case_deleted: true, passed: true }),
      ],
    };
    const onClose = vi.fn();
    renderIntl(<RunDetailDrawer runId="r1" onClose={onClose} />);
    // Contract (AC-43a): partial banner counts scored vs errored; every result kind is visible.
    expect(screen.getByText("3 scored · 1 errored")).toBeInTheDocument();
    expect(screen.getByText("Reason: model timeout")).toBeInTheDocument();
    expect(screen.getByText(/Dropped: line out of range/)).toBeInTheDocument();
    expect(screen.getByText(/Matched findings: SQL injection/)).toBeInTheDocument();
    expect(screen.getByText(/2 duplicate · 3 unlabelled/)).toBeInTheDocument();
    expect(screen.getByText("Case deleted")).toBeInTheDocument();
    expect(screen.getAllByText("Passed").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Failed").length).toBeGreaterThan(0);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});
