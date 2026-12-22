/** Pure helpers shared by the CI tab and the CI Runs page. */

const GITHUB_PREFIX = "https://github.com/";

/** True only for `https://github.com/…` URLs (AC-61) — anything else is rendered as text. */
export function isGithubUrl(url: string | null | undefined): url is string {
  return typeof url === "string" && url.startsWith(GITHUB_PREFIX) && url.length > GITHUB_PREFIX.length;
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];

/** "4 minutes ago" for an ISO timestamp; "—" when missing or unparsable. */
export function relativeTime(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "—";
  const diffS = Math.round((ms - now) / 1000);
  const fmt = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  for (const [unit, secs] of UNITS) {
    if (Math.abs(diffS) >= secs) return fmt.format(Math.round(diffS / secs), unit);
  }
  return fmt.format(diffS, "second");
}

/** Absolute, locale-stable timestamp "2026-12-15 09:41" (UTC) for table cells. */
export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toISOString().slice(0, 16).replace("T", " ");
}

/** First 7 chars of a head SHA, or null. */
export function shortSha(sha: string | null | undefined): string | null {
  return sha ? sha.slice(0, 7) : null;
}
