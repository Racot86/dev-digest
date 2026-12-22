/** 9-column grid of the CI Runs table (design: screen_cizruns.jsx l.18-53). */
export const GRID = "140px minmax(180px,1fr) 150px 130px 70px 110px 70px 110px 70px";

/** Filter values accepted in `?status=` (mirrors the CiRunStatus contract; literals stay local). */
export const STATUS_VALUES = ["succeeded", "no_findings", "blocked", "failed", "running"] as const;
export type StatusValue = (typeof STATUS_VALUES)[number];

export function isStatusValue(v: string | null): v is StatusValue {
  return v !== null && (STATUS_VALUES as readonly string[]).includes(v);
}
