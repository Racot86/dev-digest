import type { PeriodInfo, PeriodQuery } from '@devdigest/shared';
import { ROLLING_WINDOW_MS } from './constants.js';
import type { RunWindow } from './types.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ResolvedPeriod {
  window: RunWindow;
  info: PeriodInfo;
}

/**
 * `1d` / `30d` are rolling windows of 24 h / 30×24 h ending now. `custom` covers
 * whole UTC days: from 00:00 of `from` up to (not including) 00:00 after `to`.
 * `query` must already be validated by the `PeriodQuery` contract.
 */
export function resolvePeriod(query: PeriodQuery, now: Date): ResolvedPeriod {
  let from: Date;
  let toExclusive: Date | null = null;
  if (query.period === 'custom') {
    from = new Date(`${query.from}T00:00:00.000Z`);
    toExclusive = new Date(new Date(`${query.to}T00:00:00.000Z`).getTime() + DAY_MS);
  } else {
    from = new Date(now.getTime() - ROLLING_WINDOW_MS[query.period]);
  }
  return {
    window: { from, toExclusive },
    info: {
      kind: query.period,
      from: from.toISOString(),
      to: (toExclusive ?? now).toISOString(),
      timezone: 'UTC',
    },
  };
}
