import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import { TrendChart, TrendTooltipContent } from "./TrendChart";
import { renderIntl } from "../testUtils";

afterEach(cleanup);

const pt = (n: number, ds: string) => ({
  run_id: `r${n}`, finished_at: "2026-01-0" + n, recall: 0.8, precision: 0.9, grounding_pass_rate: 1,
  model: "gpt-4.1", provider: "openai", prompt_version: "v" + n, agent_version: n, dataset_version: ds, cost_usd: 0.23, trials: 3,
});

describe("TrendChart", () => {
  it("lists dataset-change markers and the tooltip shows model, prompt, dataset, cost, trials", () => {
    renderIntl(<TrendChart trend={[pt(1, "d1"), pt(2, "d1"), pt(3, "d2")]} />);
    // Contract (AC-54): a dataset change is announced between runs 2 and 3.
    expect(screen.getByText("Dataset changed at run 3: d1 to d2")).toBeInTheDocument();
    cleanup();
    renderIntl(<TrendTooltipContent point={pt(3, "d2")} />);
    expect(screen.getByText("Model: gpt-4.1")).toBeInTheDocument();
    expect(screen.getByText("Prompt: v3")).toBeInTheDocument();
    expect(screen.getByText("Dataset: d2")).toBeInTheDocument();
    expect(screen.getByText("Cost: $0.23")).toBeInTheDocument();
    expect(screen.getByText("Trials: 3")).toBeInTheDocument();
  });
});
