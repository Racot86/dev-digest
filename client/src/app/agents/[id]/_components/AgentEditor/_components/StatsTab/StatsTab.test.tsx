import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { AgentStatsReport } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/agentPerformance.json";

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
const query = vi.hoisted(() => ({ result: {} as Record<string, unknown> }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => "/agents/ag1",
  useSearchParams: () => new URLSearchParams("tab=stats"),
}));
vi.mock("@/lib/hooks/performance", () => ({ useAgentStats: () => query.result }));

import { StatsTab } from "./StatsTab";

const STATS = {
  runs: 2,
  in_progress_runs: 0,
  unpriced_runs: 2,
  total_cost_usd: null,
  avg_cost_usd: null,
  avg_latency_ms: null,
  accepted: 0,
  dismissed: 0,
  pending: 3,
  decided: 0,
  accept_rate: null,
  small_sample: false,
  min_decided: 5,
  findings_total: 3,
  avg_findings_per_run: 1.5,
  findings_by_severity: { CRITICAL: 1, WARNING: 2, SUGGESTION: 0 },
  last_run_at: "2026-06-30T10:00:00.000Z",
  trend: [],
  models: [],
} as unknown as AgentStatsReport;

const view = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ agentPerformance: messages }}>
      <StatsTab agentId="ag1" />
    </NextIntlClientProvider>,
  );

afterEach(cleanup);

describe("StatsTab", () => {
  it("loading and error states show no numbers", () => {
    query.result = { data: undefined, isError: false };
    view();
    expect(screen.getByText("Loading agent performance")).toBeInTheDocument();
    expect(screen.queryByText("Total cost")).not.toBeInTheDocument();
    cleanup();

    const refetch = vi.fn();
    query.result = { isError: true, refetch };
    view();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("has its own state for an agent with no runs, with the period selector", () => {
    query.result = { data: { ...STATS, runs: 0 } };
    view();
    expect(screen.getByText("No runs in this period")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "1 day" }));
    expect(nav.replace).toHaveBeenCalledWith("/agents/ag1?tab=stats&period=1d");
  });

  it("shows missing cost and accept rate as dashes, not zero", () => {
    query.result = { data: STATS };
    view();
    expect(screen.getByRole("group", { name: "Total cost" })).toHaveTextContent("—");
    expect(screen.getByRole("group", { name: "Accept rate" })).toHaveTextContent("—0 of 0 decided");
    expect(screen.queryByText("$0.00")).not.toBeInTheDocument();
    expect(screen.queryByText("0%")).not.toBeInTheDocument();
  });
});
