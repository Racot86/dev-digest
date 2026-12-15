import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import { renderIntl, mkRun } from "@/components/eval/testUtils";
import { AgentEvalTable } from "./AgentEvalTable";
import { RecentRunsTable } from "../RecentRunsTable";
import { EmptyEvalState } from "../EmptyEvalState";

afterEach(cleanup);

describe("eval dashboard components", () => {
  it("rows show latest_done metrics even when the latest run failed", () => {
    // Contract: rates come from latest_done; the failed latest run is surfaced separately.
    renderIntl(
      <AgentEvalTable
        agents={[
          {
            agent_id: "a", name: "Sec", model: "gpt-4.1", cases_active: 3,
            latest_done: mkRun(), latest_run: mkRun({ id: "r2", status: "failed", error: "boom" }), sparkline: [],
          },
        ]}
      />,
    );
    expect(screen.getByText("82%")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Sec/ })).toHaveAttribute("href", "/eval/a");
  });

  it("recent runs list statuses and empty state renders", () => {
    renderIntl(<RecentRunsTable runs={[mkRun({ status: "running", metrics: null })]} />);
    expect(screen.getByText("Running")).toBeInTheDocument();
    cleanup();
    renderIntl(<EmptyEvalState />);
    expect(screen.getByText("No eval cases yet")).toBeInTheDocument();
  });
});
