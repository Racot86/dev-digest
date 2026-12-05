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
};

function statsOf(b: BlastRadius): BlastStats {
  if (b.stats) return b.stats;
  const endpoints = new Set([
    ...b.downstream.flatMap((d) => d.endpoints_affected),
    ...(b.unattributed_endpoints ?? []),
  ]);
  return {
    symbols: b.changed_symbols.length,
    callers: b.downstream.reduce((n, d) => n + d.callers.length, 0),
    endpoints: endpoints.size,
    crons: new Set(b.downstream.flatMap((d) => d.crons_affected)).size,
  };
}

export function compactBlast(b: BlastRadius): CompactBlast {
  const out: CompactBlast = {
    summary: b.summary,
    stats: statsOf(b),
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
  if (b.limits !== undefined) out.limits = b.limits;
  if (b.unattributed_endpoints && b.unattributed_endpoints.length > 0) {
    out.unattributed_endpoints = b.unattributed_endpoints;
  }
  return out;
}
