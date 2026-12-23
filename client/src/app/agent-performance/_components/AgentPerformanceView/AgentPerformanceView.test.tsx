import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { AgentPerformanceReport, PerfAgentRow } from "@devdigest/shared";
import messages from "../../../../../messages/en/agentPerformance.json";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn() }));
const query = vi.hoisted(() => ({ result: {} as Record<string, unknown>, periods: [] as unknown[] }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => "/agent-performance",
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/lib/hooks/performance", () => ({
  useAgentPerformance: (period: unknown) => {
    query.periods.push(period);
    return query.result;
  },
}));

import { AgentPerformanceView } from "./AgentPerformanceView";

const metrics = (over: Partial<PerfAgentRow> = {}) => ({
  runs: 1,
  priced_runs: 1,
  unpriced_runs: 0,
  total_cost_usd: 0.5,
  avg_cost_usd: 0.5,
  avg_duration_ms: 2000,
  accepted: 0,
  dismissed: 0,
  pending: 0,
  decided: 0,
  accept_rate: null,
  small_sample: false,
  last_run_at: "2026-06-30T10:00:00.000Z",
  ...over,
});
const row = (name: string, over: Partial<PerfAgentRow> = {}): PerfAgentRow => ({
  agent_id: name,
  agent_name: name,
  models: [{ provider: "openai", model: `${name}-model`, ...metrics(over) }],
  ...metrics(over),
});

const rows = [
  row("Few", { runs: 9, accepted: 2, decided: 2, accept_rate: 1, small_sample: true }),
  row("Solid", { runs: 5, accepted: 8, decided: 10, accept_rate: 0.8 }),
  row("Weak", { runs: 3, accepted: 1, decided: 10, accept_rate: 0.1 }),
  row("Silent", { runs: 1, total_cost_usd: null, avg_cost_usd: null }),
];

const report = (over: Partial<AgentPerformanceReport> = {}): AgentPerformanceReport => ({
  period: { kind: "30d", from: "2026-06-01T00:00:00.000Z", to: "2026-07-01T00:00:00.000Z", timezone: "UTC" },
  min_decided: 5,
  in_progress_runs: 0,
  summary: { ...metrics({ runs: 18 }), most_active_agent: { agent_id: "Few", agent_name: "Few", runs: 9 } },
  agents: rows,
  cost_by_agent: [{ agent_id: "Silent", agent_name: "Silent", cost_usd: null, runs: 1, unpriced_runs: 1 }],
  cost_by_model: [{ provider: null, model: null, cost_usd: 0.5, runs: 1, unpriced_runs: 0 }],
  ...over,
});

const view = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ agentPerformance: messages }}>
      <AgentPerformanceView />
    </NextIntlClientProvider>,
  );

const names = () =>
  within(screen.getByRole("table", { name: "Agents" }))
    .getAllByRole("row")
    .slice(1)
    .map((r) => r.querySelector("button")!.textContent!.replace(/^[▸▾·]/, ""));

beforeEach(() => {
  nav.search = "";
  nav.replace.mockClear();
  query.periods = [];
});
afterEach(cleanup);

describe("AgentPerformanceView states", () => {
  it("loading shows no placeholder numbers", () => {
    query.result = { data: undefined, isError: false };
    view();
    expect(screen.getByText("Loading agent performance")).toBeInTheDocument();
    expect(screen.queryByText("Total runs")).not.toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });

  it("error offers a retry", () => {
    const refetch = vi.fn();
    query.result = { isError: true, refetch };
    view();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(refetch).toHaveBeenCalledOnce();
    expect(screen.queryByText("Total runs")).not.toBeInTheDocument();
  });

  it("a period without runs has its own state and no cards", () => {
    query.result = { data: report({ summary: { ...metrics({ runs: 0 }), most_active_agent: null } }) };
    view();
    expect(screen.getByText("No agent runs in this period")).toBeInTheDocument();
    expect(screen.queryByText("Total runs")).not.toBeInTheDocument();
  });

  it("shows unpriced cost as a dash and labels estimates", () => {
    query.result = { data: report() };
    view();
    const byAgent = screen.getByRole("region", { name: "Cost by agent" });
    expect(within(byAgent).getByText("—")).toBeInTheDocument();
    expect(screen.queryByText("$0.00")).not.toBeInTheDocument();
    expect(screen.getByText(/not reconciled billing/)).toBeInTheDocument();
  });
});

describe("AgentPerformanceView table", () => {
  beforeEach(() => {
    query.result = { data: report() };
  });

  it("sorts by columns and keeps small samples below sufficient ones", () => {
    view();
    expect(names()).toEqual(["Few", "Solid", "Weak", "Silent"]);
    const accept = screen.getByRole("button", { name: /accept rate/i });
    fireEvent.click(accept);
    expect(names()).toEqual(["Solid", "Weak", "Few", "Silent"]);
    fireEvent.click(accept);
    expect(names()).toEqual(["Weak", "Solid", "Few", "Silent"]);
    fireEvent.click(screen.getByRole("button", { name: /avg cost/i }));
    expect(names()[3]).toBe("Silent");
    fireEvent.click(screen.getByRole("button", { name: /^agent/i }));
    expect(names()).toEqual(["Few", "Silent", "Solid", "Weak"]);
  });

  it("expands the per-model split and marks the small sample", () => {
    view();
    expect(screen.queryByText("openai/Few-model")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Few$/ }));
    expect(screen.getByText("openai/Few-model")).toBeInTheDocument();
    expect(screen.getAllByText("Small sample")).toHaveLength(2);
    expect(screen.getAllByText("2 of 2 decided")).toHaveLength(2);
  });

  it("View keeps the custom period; choosing a period updates the URL", () => {
    nav.search = "period=custom&from=2026-06-01&to=2026-06-10";
    view();
    expect(screen.getByRole("link", { name: "View stats of Solid" })).toHaveAttribute(
      "href",
      "/agents/Solid?tab=stats&period=custom&from=2026-06-01&to=2026-06-10",
    );
    expect(query.periods[0]).toEqual({ period: "custom", from: "2026-06-01", to: "2026-06-10" });
    fireEvent.click(screen.getByRole("button", { name: "1 day" }));
    expect(nav.replace).toHaveBeenCalledWith("/agent-performance?period=1d");
  });
});
