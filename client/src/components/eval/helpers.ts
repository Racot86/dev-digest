/* Pure helpers shared by the eval components. */
import type { EvalRun, EvalTrendPoint } from "@devdigest/shared";

export type RateKey = "recall" | "precision" | "grounding_pass_rate";

/** 0.824 -> "82%"; null -> "—". */
/** "2026-12-08T19:05:01.855Z" -> "2026-12-08 19:05" (UTC, display only). */
export const fmtDate = (iso: string): string => iso.slice(0, 16).replace("T", " ");

export function fmtPct(v: number | null | undefined): string {
  return v == null ? "—" : `${Math.round(v * 100)}%`;
}

/** Fraction delta (newer minus older) shown x100 as points with an arrow ("▲4pt" / "▼2pt"); null -> "—". */
export function fmtDeltaPts(d: number | null | undefined): string {
  if (d == null) return "—";
  const pts = Math.round(d * 100);
  if (pts === 0) return "→0pt";
  return `${pts > 0 ? "▲" : "▼"}${Math.abs(pts)}pt`;
}

/** Latest-vs-previous delta for one rate; null when either side is missing. */
export function rateDelta(
  latest: EvalRun | null | undefined,
  previous: EvalRun | null | undefined,
  key: RateKey,
): number | null {
  const a = latest?.metrics?.[key];
  const b = previous?.metrics?.[key];
  return a == null || b == null ? null : a - b;
}

/** KPI deltas from the server summary (AC-53): only against the previous run on the SAME dataset. */
export function kpiDelta(
  latest: EvalRun | null | undefined,
  previousSameDataset: EvalRun | null | undefined,
): Record<RateKey, number | null> {
  const prev =
    previousSameDataset && latest && previousSameDataset.dataset_version === latest.dataset_version
      ? previousSameDataset
      : null;
  return {
    recall: rateDelta(latest, prev, "recall"),
    precision: rateDelta(latest, prev, "precision"),
    grounding_pass_rate: rateDelta(latest, prev, "grounding_pass_rate"),
  };
}

export const TREND_METRICS = ["recall", "precision", "grounding_pass_rate"] as const;

export interface TrendRow {
  idx: number;
  point: EvalTrendPoint;
  segment: number;
  /** `${metric}__${segment}` -> value; other segments' keys are absent so lines never join. */
  [seriesKey: string]: unknown;
}

export interface DatasetMarker {
  /** x position between the last point of the old dataset and the first of the new. */
  x: number;
  runNumber: number;
  from: string;
  to: string;
}

export const seriesKey = (metric: string, segment: number) => `${metric}__${segment}`;

/** Splits the trend into per-dataset segments (AC-54) and finds the dataset-change markers. */
export function splitSeriesByDataset(trend: EvalTrendPoint[]): {
  rows: TrendRow[];
  segments: number;
  markers: DatasetMarker[];
} {
  const rows: TrendRow[] = [];
  const markers: DatasetMarker[] = [];
  let segment = 0;
  trend.forEach((point, idx) => {
    const prev = trend[idx - 1];
    if (prev && prev.dataset_version !== point.dataset_version) {
      segment += 1;
      markers.push({ x: idx - 0.5, runNumber: idx + 1, from: prev.dataset_version, to: point.dataset_version });
    }
    const row: TrendRow = { idx, point, segment };
    for (const m of TREND_METRICS) row[seriesKey(m, segment)] = point[m];
    rows.push(row);
  });
  return { rows, segments: trend.length ? segment + 1 : 0, markers };
}

export type DiffOp = { kind: "same" | "add" | "del"; text: string };

/** Line diff via LCS. Above ~4M cells it degrades to "all removed, all added". */
export function lineDiff(a: string, b: string): DiffOp[] {
  const x = a === "" ? [] : a.split("\n");
  const y = b === "" ? [] : b.split("\n");
  if (x.length * y.length > 4_000_000) {
    return [...x.map((text) => ({ kind: "del" as const, text })), ...y.map((text) => ({ kind: "add" as const, text }))];
  }
  const n = x.length;
  const m = y.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i]![j] = x[i] === y[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  const out: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      out.push({ kind: "same", text: x[i]! });
      i++;
      j++;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) out.push({ kind: "del", text: x[i++]! });
    else out.push({ kind: "add", text: y[j++]! });
  }
  while (i < n) out.push({ kind: "del", text: x[i++]! });
  while (j < m) out.push({ kind: "add", text: y[j++]! });
  return out;
}
