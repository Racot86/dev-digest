import type { BlastDegradedReason, BlastLimits, BlastRadius, DownstreamImpact } from '@devdigest/shared';
import type { BlastCallerRow, BlastResult, IndexStatus } from '../repo-intel/index.js';

export interface BlastMapContext {
  changedFiles: string[];
  indexStatus?: IndexStatus;
  /** Why the index is not serving full data, derived by the service from index state + flag. */
  indexReason?: BlastDegradedReason;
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

  // Group by declaration: (symbol name, declaring file) when the facade says which
  // declaration a caller references (`viaFile`), else by name. Self-file callers
  // are dropped per declaration.
  const groups = new Map<string, { symbol: string; file?: string; rows: BlastCallerRow[] }>();
  for (const c of result.callers) {
    const selfFiles = c.viaFile ? [c.viaFile] : (declFilesByName.get(c.viaSymbol) ?? []);
    if (selfFiles.includes(c.file)) continue;
    const key = `${c.viaSymbol}\u0000${c.viaFile ?? ''}`;
    const g = groups.get(key);
    if (g) g.rows.push(c);
    else groups.set(key, { symbol: c.viaSymbol, file: c.viaFile, rows: [c] });
  }

  const withRank: { impact: DownstreamImpact; rank: number }[] = [];
  for (const { symbol, file: viaFile, rows } of groups.values()) {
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
    const file = viaFile ?? declFilesByName.get(symbol)?.[0];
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
      byName(a.impact.symbol, b.impact.symbol) ||
      byName(a.impact.file ?? '', b.impact.file ?? ''),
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
      : (ctx.indexReason ??
        (partial ? ('index_partial' as const) : (result.reason ?? ('no_data' as const))));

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

/**
 * Pure: why the index is not serving full data, from what is observable.
 * `flag_off` (repo-intel disabled), `index_failed` (state `failed`),
 * `repo_too_large` (state stamped it), `index_partial` (state `partial`).
 * Anything else (no row, plain degraded) yields undefined -> the mapper falls
 * back to the facade's reason (`no_data`).
 */
export function deriveIndexReason(
  flagOn: boolean,
  state: { status: IndexStatus; degradedReason?: string },
): BlastDegradedReason | undefined {
  if (!flagOn) return 'flag_off';
  if (state.status === 'failed') return 'index_failed';
  if (state.degradedReason === 'repo_too_large') return 'repo_too_large';
  if (state.status === 'partial') return 'index_partial';
  return undefined;
}
