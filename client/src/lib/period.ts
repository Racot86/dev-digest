/* Period in the URL (`?period=&from=&to=`), shared by the dashboard and the Stats tab.
   Same parameters as both endpoints. Type-only contract import. */
import type { PeriodKind } from "@devdigest/shared";

export const PERIOD_KINDS = ["1d", "30d", "custom"] as const satisfies readonly PeriodKind[];

export type Period =
  | { period: "1d" | "30d" }
  | { period: "custom"; from: string; to: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day in the range the API accepts. */
function isDay(value: string): boolean {
  if (!DAY.test(value) || value < "1970-01-01" || value > "9998-12-31") return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isValidRange(from: string, to: string): boolean {
  return isDay(from) && isDay(to) && from <= to;
}

/** Anything unusable falls back to the 30-day default. */
export function parsePeriod(params: { get(name: string): string | null }): Period {
  const kind = params.get("period");
  if (kind === "1d") return { period: "1d" };
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  if (kind === "custom" && isValidRange(from, to)) return { period: "custom", from, to };
  return { period: "30d" };
}

export function periodQuery(p: Period): string {
  const sp = new URLSearchParams({ period: p.period });
  if (p.period === "custom") {
    sp.set("from", p.from);
    sp.set("to", p.to);
  }
  return sp.toString();
}

export function statsHref(agentId: string, p: Period): string {
  return `/agents/${agentId}?tab=stats&${periodQuery(p)}`;
}
