/**
 * Blast-radius shaper — application layer, pure (no I/O).
 *
 * Projects the server's BlastRadius into a compact answer. Order is preserved
 * exactly as the server returns it (the server is the single source of
 * ordering); nothing here re-sorts.
 */

import type { BlastRadius, BlastStats, BlastLimits, BlastDegradedReason } from '@devdigest/shared';

export type CompactBlast = {
  summary: string;
  stats: BlastStats;
  degraded: boolean;
  reason?: BlastDegradedReason;
  limits?: BlastLimits;
  symbols: Array<{
    symbol: string;
    file?: string;
    callers: string[];
    endpoints: string[];
    crons: string[];
  }>;
  unattributed_endpoints?: string[];
  /** Next step for the caller when the answer cannot be computed yet. */
  hint?: string;
};

/** The server always sends `stats`; a missing one reads as zeros (no re-derivation here). */
const ZERO_STATS: BlastStats = { symbols: 0, callers: 0, endpoints: 0, crons: 0 };

export function compactBlast(b: BlastRadius): CompactBlast {
  const out: CompactBlast = {
    summary: b.summary,
    stats: b.stats ?? ZERO_STATS,
    degraded: b.degraded === true,
    symbols: b.downstream.map((d) => ({
      symbol: d.symbol,
      ...(d.file !== undefined ? { file: d.file } : {}),
      callers: d.callers.map((c) => `${c.file}:${c.line} (${c.name})`),
      endpoints: d.endpoints_affected,
      crons: d.crons_affected,
    })),
  };
  if (b.reason !== undefined) out.reason = b.reason;
  if (b.reason === 'no_changed_files') {
    out.hint = 'DevDigest has no changed files for this PR yet: open or sync the PR in DevDigest first, then call again.';
  }
  if (b.limits !== undefined) out.limits = b.limits;
  if (b.unattributed_endpoints && b.unattributed_endpoints.length > 0) {
    out.unattributed_endpoints = b.unattributed_endpoints;
  }
  return out;
}
