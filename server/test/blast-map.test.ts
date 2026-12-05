import { describe, it, expect } from 'vitest';
import { BlastRadius } from '@devdigest/shared';
import { toBlastRadius } from '../src/modules/blast/map.js';
import { BFS_DEPTH, MAX_CALLERS_PER_SYMBOL } from '../src/modules/repo-intel/constants.js';
import type { BlastCallerRow, BlastResult } from '../src/modules/repo-intel/index.js';

const limits = { max_callers_per_symbol: MAX_CALLERS_PER_SYMBOL, bfs_depth: BFS_DEPTH };
const ctx = { changedFiles: ['src/a.ts'], limits };
const sym = (name: string, file = 'src/a.ts') => ({ name, file, kind: 'function' });
const caller = (file: string, via: string, line: number, rank: number, symbol = 'fn'): BlastCallerRow => ({
  file,
  symbol,
  viaSymbol: via,
  line,
  rank,
});
const result = (p: Partial<BlastResult>): BlastResult => ({
  changedSymbols: [sym('foo'), sym('bar')],
  callers: [],
  impactedEndpoints: [],
  factsByFile: {},
  degraded: false,
  ...p,
});
const map = (r: BlastResult, c = ctx) => {
  const out = toBlastRadius(r, c);
  BlastRadius.parse(out); // (11)
  return out;
};

describe('toBlastRadius', () => {
  it('groups callers by viaSymbol', () => {
    const out = map(
      result({ callers: [caller('src/x.ts', 'foo', 1, 5), caller('src/y.ts', 'bar', 2, 3), caller('src/z.ts', 'foo', 3, 4)] }),
    );
    expect(out.downstream.map((d) => [d.symbol, d.callers.length])).toEqual([['foo', 2], ['bar', 1]]);
    expect(out.downstream[0]!.file).toBe('src/a.ts');
    expect(out.downstream[0]!.callers[0]).toEqual({ name: 'fn', file: 'src/x.ts', line: 1 });
  });

  it('drops a caller in the symbol declaring file but keeps it for another symbol', () => {
    const out = map(
      result({
        changedSymbols: [sym('foo'), sym('bar', 'src/b.ts')],
        callers: [caller('src/a.ts', 'foo', 1, 9), caller('src/a.ts', 'bar', 2, 8)],
      }),
    );
    expect(out.downstream.map((d) => d.symbol)).toEqual(['bar']);
    expect(out.downstream[0]!.callers[0]!.file).toBe('src/a.ts');
  });

  it('attributes endpoints and crons from caller files, deduped, sorted, separate', () => {
    const out = map(
      result({
        callers: [caller('src/x.ts', 'foo', 1, 5), caller('src/y.ts', 'foo', 2, 4)],
        factsByFile: {
          'src/x.ts': { endpoints: ['POST /b', 'GET /a'], crons: ['0 * * * *'] },
          'src/y.ts': { endpoints: ['GET /a'], crons: [] },
        },
      }),
    );
    expect(out.downstream[0]!.endpoints_affected).toEqual(['GET /a', 'POST /b']);
    expect(out.downstream[0]!.crons_affected).toEqual(['0 * * * *']);
  });

  it('orders groups by rank, then caller count, then name; callers by rank/file/line', () => {
    const out = map(
      result({
        changedSymbols: [sym('a'), sym('b'), sym('c'), sym('d')],
        callers: [
          caller('src/x.ts', 'a', 1, 5),
          caller('src/x.ts', 'b', 1, 9),
          caller('src/y.ts', 'c', 1, 5),
          caller('src/z.ts', 'c', 1, 5),
          caller('src/w.ts', 'd', 1, 5),
          caller('src/v.ts', 'd', 7, 5),
          caller('src/v.ts', 'd', 2, 5),
        ],
      }),
    );
    expect(out.downstream.map((d) => d.symbol)).toEqual(['b', 'd', 'c', 'a']);
    expect(out.downstream[1]!.callers.map((c) => `${c.file}:${c.line}`)).toEqual([
      'src/v.ts:2',
      'src/v.ts:7',
      'src/w.ts:1',
    ]);
  });

  it('computes stats and a summary containing each number', () => {
    const out = map(
      result({
        callers: [caller('src/x.ts', 'foo', 1, 5), caller('src/y.ts', 'bar', 2, 3)],
        factsByFile: {
          'src/x.ts': { endpoints: ['GET /a'], crons: ['c1'] },
          'src/y.ts': { endpoints: ['GET /a', 'GET /b'], crons: ['c1', 'c2'] },
        },
      }),
    );
    expect(out.stats).toEqual({ symbols: 2, callers: 2, endpoints: 2, crons: 2 });
    for (const n of Object.values(out.stats!)) expect(out.summary).toContain(String(n));
    expect(out.limits).toEqual(limits);
    expect(out.degraded).toBe(false);
    expect(out.reason).toBeUndefined();
  });

  it('keeps a caller-less symbol only in changed_symbols', () => {
    const out = map(result({}));
    expect(out.changed_symbols).toHaveLength(2);
    expect(out.downstream).toEqual([]);
    expect(out.stats!.callers).toBe(0);
  });

  it('degraded ripgrep shape: no_data and unattributed endpoints', () => {
    const out = map(
      result({
        callers: [caller('src/x.ts', 'foo', 1, 0)],
        impactedEndpoints: ['GET /b', 'GET /a'],
        factsByFile: undefined,
        degraded: true,
        reason: 'no_data',
      }),
    );
    expect(out.degraded).toBe(true);
    expect(out.reason).toBe('no_data');
    expect(out.unattributed_endpoints).toEqual(['GET /a', 'GET /b']);
    expect(out.downstream[0]!.endpoints_affected).toEqual([]);
    expect(out.stats!.endpoints).toBe(2);
  });

  it('flags a partial index that the facade reported as not degraded', () => {
    const out = map(result({}), { ...ctx, indexStatus: 'partial' });
    expect(out.degraded).toBe(true);
    expect(out.reason).toBe('index_partial');
  });

  it('empty changed files -> no_changed_files', () => {
    const out = map(
      result({ changedSymbols: [], degraded: true, reason: 'no_data' }),
      { ...ctx, changedFiles: [] },
    );
    expect(out.degraded).toBe(true);
    expect(out.reason).toBe('no_changed_files');
  });

  it('caps callers per symbol from ctx.limits', () => {
    const rows = Array.from({ length: MAX_CALLERS_PER_SYMBOL + 5 }, (_, i) =>
      caller(`src/f${i}.ts`, 'foo', 1, 100 - i),
    );
    const out = map(result({ callers: rows }));
    expect(out.downstream[0]!.callers).toHaveLength(MAX_CALLERS_PER_SYMBOL);
    expect(out.stats!.callers).toBe(MAX_CALLERS_PER_SYMBOL);
  });
});
