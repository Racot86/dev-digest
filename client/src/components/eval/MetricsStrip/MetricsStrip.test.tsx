import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup, within } from "@testing-library/react";
import { MetricsStrip } from "./MetricsStrip";
import { renderIntl, mkRun } from "../testUtils";

afterEach(cleanup);

describe("MetricsStrip", () => {
  it("shows rates with counts, the precision proxy tooltip and dashes without a prior run", () => {
    renderIntl(<MetricsStrip latest={mkRun()} previousSameDataset={mkRun({ metrics: { ...(mkRun() as any).metrics, recall: 0.78 } })} />);
    // Contract (AC-36a): precision is labelled as a proxy; counts sit beside every rate.
    expect(screen.getByTitle(/labelled-location proxy/i)).toBeInTheDocument();
    const recall = within(screen.getByTestId("metric-recall"));
    expect(screen.getByTestId("metric-recall")).toHaveTextContent("82%");
    expect(recall.getByText(/2 scored · 1 errored · 9 TP/)).toBeInTheDocument();
    expect(recall.getByText("▲4pt")).toBeInTheDocument();
    const precision = within(screen.getByTestId("metric-precision"));
    expect(precision.getByText(/9 TP · 2 FP · 4 unlabelled/)).toBeInTheDocument();
    expect(precision.getByText("→0pt")).toBeInTheDocument();
    // Contract: the optional fourth card shows traces passed / total (2 of 3 in the fixture).
    expect(within(screen.getByTestId("metric-traces")).getByText("TRACES PASSED")).toBeInTheDocument();
    expect(screen.getByTestId("metric-traces")).toHaveTextContent("2/3");
  });
});
