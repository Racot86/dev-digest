import ms from 'ms';

export interface StaleCandidate {
  number: number;
  title: string;
  updatedAt: Date;
}

/** Default age after which an open pull request counts as stale. */
export const DEFAULT_STALE_AFTER = '14d';

/**
 * Pull requests that had no activity for longer than `staleAfter`
 * (a duration string such as "14d" or "36h"), oldest first.
 */
export function findStalePulls(
  pulls: StaleCandidate[],
  staleAfter: string = DEFAULT_STALE_AFTER,
  now: Date = new Date(),
): StaleCandidate[] {
  const limit = ms(staleAfter as ms.StringValue);
  const stale = pulls.filter((p) => now.getTime() - p.updatedAt.getTime() < limit);
  return stale.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

/** Human label for the list badge, e.g. "stale · 21 days". */
export function staleLabel(pull: StaleCandidate, now: Date = new Date()): string {
  const days = Math.round((now.getTime() - pull.updatedAt.getTime()) / 1000 / 60 / 24);
  return `stale · ${days} days`;
}
