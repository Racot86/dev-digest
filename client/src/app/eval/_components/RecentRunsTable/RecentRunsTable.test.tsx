// Covers: eval dashboard — recent runs across agents with status and metrics (AC dashboard)
// Covers: empty list renders the no-runs message; row click opens the run
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderIntl, mkRun } from "@/components/eval/testUtils";
import { RecentRunsTable } from "./RecentRunsTable";

afterEach(cleanup);

describe("RecentRunsTable", () => {
  it("lists runs from several agents with status, failure reason and metrics, and opens a run on click", () => {
    const onOpen = vi.fn();
    renderIntl(
      <RecentRunsTable
        onOpen={onOpen}
        runs={[
          mkRun({ id: "r1", agent_name: "Security" }),
          mkRun({ id: "r2", agent_name: "Style", status: "failed", error: "boom", metrics: null }),
        ]}
      />,
    );
    // Contract: each run shows its agent name, so runs across agents are distinguishable.
    expect(screen.getByText("Security")).toBeInTheDocument();
    expect(screen.getByText("Style")).toBeInTheDocument();
    // Contract: a done run shows its recall as a percentage and its pass ratio.
    expect(screen.getByText("82%")).toBeInTheDocument();
    expect(screen.getByText("2/3")).toBeInTheDocument();
    // Contract: statuses are rendered per run, with the failure reason for failed ones.
    expect(screen.getByText("Done")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getByText(/boom/)).toBeInTheDocument();
    // Contract: a run without metrics shows the placeholder instead of numbers.
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText("Style"));
    // Contract: clicking a row reports that run's id.
    expect(onOpen).toHaveBeenCalledWith("r2");
  });

  it("shows the no-runs message when there are no runs", () => {
    renderIntl(<RecentRunsTable runs={[]} />);
    // Contract: empty list renders guidance and no table.
    expect(screen.getByText(/No runs yet/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
