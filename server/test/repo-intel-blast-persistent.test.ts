import { describe, it, expect } from 'vitest';
import { RepoIntelService } from '../src/modules/repo-intel/service.js';
import { MAX_CALLERS_PER_SYMBOL } from '../src/modules/repo-intel/constants.js';

/**
 * Persistent blast path (`tryPersistentBlast`): self-file exclusion and the
 * PER-SYMBOL caller cap. No Postgres — the service's repository is patched.
 */

interface CallerRow {
  fromPath: string;
  toSymbol: string;
  declFile?: string | null;
  line: number;
  rank: number;
}

function build(callerRows: CallerRow[], extraDecl: { path: string; name: string; kind: string }[] = []) {
  const svc = new RepoIntelService({
    config: { repoIntelEnabled: true },
    db: {} as never,
  } as never);
  const declRows = [
    { path: 'src/a.ts', name: 'foo', kind: 'function' },
    { path: 'src/a.ts', name: 'bar', kind: 'function' },
    ...extraDecl,
  ];
  (svc as unknown as { repo: Record<string, unknown> }).repo = {
    tryGetIndexState: async () => ({ status: 'full' }),
    getSymbolRows: async (_r: string, files: string[]) =>
      declRows.filter((d) => files.includes(d.path)),
    getResolvedCallers: async () => callerRows,
    getFileFacts: async (_r: string, files: string[]) =>
      files.map((f) => ({ filePath: f, endpoints: [`GET /${f}`], crons: [] })),
  };
  return svc;
}

describe('getBlastRadius — persistent path', () => {
  const many = (sym: string, n: number, prefix: string): CallerRow[] =>
    Array.from({ length: n }, (_, i) => ({
      fromPath: `src/${prefix}${i}.ts`,
      toSymbol: sym,
      line: i + 1,
      rank: 100 - i,
    }));

  it('caps callers per symbol, not globally', async () => {
    const svc = build([...many('foo', MAX_CALLERS_PER_SYMBOL + 5, 'f'), ...many('bar', 3, 'b')]);
    const res = await svc.getBlastRadius('r1', ['src/a.ts']);
    const count = (s: string) => res.callers.filter((c) => c.viaSymbol === s).length;
    expect(count('foo')).toBe(MAX_CALLERS_PER_SYMBOL);
    expect(count('bar')).toBe(3);
    expect(res.degraded).toBe(false);
  });

  it('drops a reference from the declaring file; factsByFile has no key for it', async () => {
    const svc = build([
      { fromPath: 'src/a.ts', toSymbol: 'foo', line: 9, rank: 99 },
      { fromPath: 'src/x.ts', toSymbol: 'foo', line: 3, rank: 5 },
    ]);
    const res = await svc.getBlastRadius('r1', ['src/a.ts']);
    expect(res.callers.map((c) => c.file)).toEqual(['src/x.ts']);
    expect(Object.keys(res.factsByFile ?? {})).toEqual(['src/x.ts']);
    expect(res.impactedEndpoints).toEqual(['GET /src/x.ts']);
  });

  it('keeps the SAME callers on every call regardless of row order (full tie-break before cap)', async () => {
    // Equal rank for every row: only the file/line tie-break decides who survives.
    const rows: CallerRow[] = Array.from({ length: MAX_CALLERS_PER_SYMBOL + 6 }, (_, i) => ({
      fromPath: `src/c${String(i).padStart(2, '0')}.ts`,
      toSymbol: 'foo',
      line: 5,
      rank: 7,
    }));
    const a = await build(rows).getBlastRadius('r1', ['src/a.ts']);
    const b = await build([...rows].reverse()).getBlastRadius('r1', ['src/a.ts']);
    const files = (r: typeof a) => r.callers.map((c) => c.file);
    expect(files(a)).toEqual(files(b));
    expect(files(a)).toEqual(rows.slice(0, MAX_CALLERS_PER_SYMBOL).map((r) => r.fromPath));
  });

  it('attributes callers to the declaring file: same name declared in two changed files', async () => {
    // `foo` is declared in src/a.ts AND src/b.ts. src/b.ts calls a.ts's foo (kept);
    // src/a.ts calling its own foo is dropped; each declaration is capped on its own.
    const svc = build(
      [
        { fromPath: 'src/b.ts', toSymbol: 'foo', declFile: 'src/a.ts', line: 4, rank: 3 },
        { fromPath: 'src/a.ts', toSymbol: 'foo', declFile: 'src/a.ts', line: 8, rank: 9 },
        { fromPath: 'src/a.ts', toSymbol: 'foo', declFile: 'src/b.ts', line: 2, rank: 3 },
        { fromPath: 'src/b.ts', toSymbol: 'foo', declFile: 'src/b.ts', line: 6, rank: 9 },
      ],
      [{ path: 'src/b.ts', name: 'foo', kind: 'function' }],
    );
    const res = await svc.getBlastRadius('r1', ['src/a.ts', 'src/b.ts']);
    expect(res.callers.map((c) => [c.viaSymbol, c.viaFile, c.file])).toEqual([
      ['foo', 'src/b.ts', 'src/a.ts'], // equal rank: file asc
      ['foo', 'src/a.ts', 'src/b.ts'],
    ]);
  });

  it('exposes the limits through the facade', () => {
    expect(build([]).getBlastLimits()).toEqual({ maxCallersPerSymbol: MAX_CALLERS_PER_SYMBOL, bfsDepth: 2 });
  });
});
