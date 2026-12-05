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
  line: number;
  rank: number;
}

function build(callerRows: CallerRow[]) {
  const svc = new RepoIntelService({
    config: { repoIntelEnabled: true },
    db: {} as never,
  } as never);
  const declRows = [
    { path: 'src/a.ts', name: 'foo', kind: 'function' },
    { path: 'src/a.ts', name: 'bar', kind: 'function' },
  ];
  (svc as unknown as { repo: Record<string, unknown> }).repo = {
    tryGetIndexState: async () => ({ status: 'full' }),
    getSymbolRows: async (_r: string, files: string[]) =>
      files.includes('src/a.ts') ? declRows : [],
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
});
