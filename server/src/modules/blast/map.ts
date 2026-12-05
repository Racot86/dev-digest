import type { BlastLimits, BlastRadius, DownstreamImpact } from '@devdigest/shared';
import type { BlastCallerRow, BlastResult, IndexStatus } from '../repo-intel/index.js';

export interface BlastMapContext {
  changedFiles: string[];
  indexStatus?: IndexStatus;
  limits: BlastLimits;
}

const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const sortedUnique = (xs: Iterable<string>) => [...new Set(xs)].sort(byName);

/**
 * Pure: flat facade result -> grouped `BlastRadius` (one entry per changed symbol
 * that has callers). Ordering, caps, self-file exclusion and stats are decided
 * here so the page and the MCP tool see the same answer.
 */
export function toBlastRadius(result: BlastResult, ctx: BlastMapContext): BlastRadius {
  const declFilesByName = new Map<string, string[]>();
  for (const s of result.changedSymbols) {
    const files = declFilesByName.get(s.name);
    if (files) {
      if (!files.includes(s.file)) files.push(s.file);
    } else declFilesByName.set(s.name, [s.file]);
  }

  // Group by viaSymbol, dropping references from the symbol's own declaring file.
  const groups = new Map<string, BlastCallerRow[]>();
  for (const c of result.callers) {
    if (declFilesByName.get(c.viaSymbol)?.includes(c.file)) continue;
    const arr = groups.get(c.viaSymbol);
    if (arr) arr.push(c);
    else groups.set(c.viaSymbol, [c]);
  }

  const withRank: { impact: DownstreamImpact; rank: number }[] = [];
  for (const [symbol, rows] of groups) {
    rows.sort((a, b) => b.rank - a.rank || byName(a.file, b.file) || a.line - b.line);
    const kept = rows.slice(0, ctx.limits.max_callers_per_symbol);
    if (kept.length === 0) continue;
    const endpoints = new Set<string>();
    const crons = new Set<string>();
    for (const c of kept) {
      const facts = result.factsByFile?.[c.file];
      for (const e of facts?.endpoints ?? []) endpoints.add(e);
      for (const e of facts?.crons ?? []) crons.add(e);
    }
    const rank = Math.max(...kept.map((c) => c.rank));
    const file = declFilesByName.get(symbol)?.[0];
    withRank.push({
      rank,
      impact: {
        symbol,
        callers: kept.map((c) => ({ name: c.symbol, file: c.file, line: c.line })),
        endpoints_affected: sortedUnique(endpoints),
        crons_affected: sortedUnique(crons),
        ...(file !== undefined ? { file } : {}),
        rank,
      },
    });
  }
  withRank.sort(
    (a, b) =>
      b.rank - a.rank ||
      b.impact.callers.length - a.impact.callers.length ||
      byName(a.impact.symbol, b.impact.symbol),
  );
  const downstream = withRank.map((x) => x.impact);

  const unattributed = result.factsByFile ? [] : sortedUnique(result.impactedEndpoints);
  const allEndpoints = new Set<string>([
    ...downstream.flatMap((d) => d.endpoints_affected),
    ...unattributed,
  ]);
  const allCrons = new Set(downstream.flatMap((d) => d.crons_affected));
  const stats = {
    symbols: result.changedSymbols.length,
    callers: downstream.reduce((n, d) => n + d.callers.length, 0),
    endpoints: allEndpoints.size,
    crons: allCrons.size,
  };

  const partial = ctx.indexStatus === 'partial';
  const degraded = result.degraded === true || partial;
  const reason = !degraded
    ? undefined
    : ctx.changedFiles.length === 0
      ? ('no_changed_files' as const)
      : (result.reason ?? (partial ? ('index_partial' as const) : ('no_data' as const)));

  return {
    changed_symbols: result.changedSymbols.map((s) => ({ name: s.name, file: s.file, kind: s.kind })),
    downstream,
    summary: `${stats.symbols} changed symbols, ${stats.callers} callers, ${stats.endpoints} endpoints, ${stats.crons} cron jobs.`,
    stats,
    limits: ctx.limits,
    degraded,
    ...(reason ? { reason } : {}),
    ...(unattributed.length > 0 ? { unattributed_endpoints: unattributed } : {}),
  };
}
