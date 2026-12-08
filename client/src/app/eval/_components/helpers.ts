/* Small pure helpers for the eval pages. */
import { fmtPct } from "@/components/eval";

/** "2026-05-29T09:14:00Z" -> "2026-05-29 09:14" (UTC, stable across locales). */
export const fmtDate = (iso: string): string => iso.slice(0, 16).replace("T", " ");

/** "17/20" from run metrics, "—" when the run has none. */
export const passRatio = (m: { cases_passed: number; cases_total: number } | null | undefined): string =>
  m ? `${m.cases_passed}/${m.cases_total}` : "—";

export { fmtPct };
