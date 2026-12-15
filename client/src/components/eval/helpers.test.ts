import { describe, it, expect } from "vitest";
import type { EvalRun, EvalTrendPoint } from "@devdigest/shared";
import { fmtPct, fmtDeltaPts, kpiDelta, splitSeriesByDataset, lineDiff } from "./helpers";

const pt = (n: number, ds: string, recall: number | null = 0.8): EvalTrendPoint => ({
  run_id: `r${n}`, finished_at: "2026-01-01", recall, precision: 0.9, grounding_pass_rate: 1,
  model: "m", provider: "openai", prompt_version: "v1", agent_version: 1, dataset_version: ds, cost_usd: 0.1, trials: 1,
});
const run = (ds: string, recall: number | null): EvalRun =>
  ({ dataset_version: ds, metrics: { recall, precision: 0.9, grounding_pass_rate: 1 } }) as unknown as EvalRun;

describe("eval helpers", () => {
  it("formats rates and deltas with sign + arrow, null as a dash", () => {
    // Contract: null is "no data", never 0%.
    expect(fmtPct(null)).toBe("—");
    expect(fmtPct(0.824)).toBe("82%");
    expect(fmtDeltaPts(0.04)).toBe("▲4pt");
    expect(fmtDeltaPts(-0.02)).toBe("▼2pt");
    expect(fmtDeltaPts(null)).toBe("—");
  });

  it("kpiDelta compares only against the same dataset", () => {
    // Contract (AC-53): a previous run on a different dataset yields no delta.
    expect(kpiDelta(run("d1", 0.82), run("d1", 0.78)).recall).toBeCloseTo(0.04);
    expect(kpiDelta(run("d2", 0.82), run("d1", 0.78)).recall).toBeNull();
    expect(kpiDelta(run("d1", 0.82), null).recall).toBeNull();
  });

  it("splitSeriesByDataset never shares a series key across a dataset change", () => {
    // Contract (AC-54): points of different datasets live in different series, with one marker between.
    const { rows, segments, markers } = splitSeriesByDataset([pt(1, "a"), pt(2, "a"), pt(3, "b")]);
    expect(segments).toBe(2);
    expect(markers).toEqual([{ x: 1.5, runNumber: 3, from: "a", to: "b" }]);
    expect(rows[1]!["recall__0"]).toBe(0.8);
    expect(rows[1]!["recall__1"]).toBeUndefined();
    expect(rows[2]!["recall__0"]).toBeUndefined();
    expect(rows[2]!["recall__1"]).toBe(0.8);
  });

  it("lineDiff marks added and removed lines", () => {
    // Contract: unchanged lines stay "same"; edits become del + add.
    expect(lineDiff("a\nb\nc", "a\nx\nc")).toEqual([
      { kind: "same", text: "a" }, { kind: "del", text: "b" }, { kind: "add", text: "x" }, { kind: "same", text: "c" },
    ]);
  });
});

describe("eval presentation helpers", () => {
  it("builds stable vN labels, detects drops and zooms the trend domain", async () => {
    const h = await import("./helpers");
    // Contract: hash versions are numbered by first appearance, oldest run = v1; "vN" versions are kept.
    const labels = h.buildVersionLabels([
      { prompt_version: "bbb", started_at: "2026-01-02" },
      { prompt_version: "aaa", started_at: "2026-01-01" },
      { prompt_version: "bbb", started_at: "2026-01-03" },
    ]);
    expect(labels.get("aaa")).toBe("v1");
    expect(labels.get("bbb")).toBe("v2");
    // Contract: only whole-point drops count as a regression.
    expect(h.regressions({ recall: 0.04, precision: -0.02, grounding_pass_rate: -0.001 })).toEqual([{ key: "precision", pts: 2 }]);
    // Contract: the y domain pads to 0.1 steps and is at least 0.2 tall.
    const pt = (v: number) => ({ recall: v, precision: v, grounding_pass_rate: v }) as never;
    expect(h.trendDomain([pt(0.78), pt(0.95)])).toEqual([0.7, 1]);
    expect(h.trendDomain([pt(0.8)])).toEqual([0.7, 0.9]);
  });
});
