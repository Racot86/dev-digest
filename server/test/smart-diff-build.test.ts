import { describe, it, expect } from 'vitest';
import { SmartDiff } from '@devdigest/shared';
import { buildSmartDiff } from '../src/modules/smart-diff/build.js';

const f = (path: string, additions = 1, deletions = 0) => ({ path, additions, deletions });
const ORDER = ['core', 'tests', 'wiring', 'docs', 'boilerplate'];

describe('buildSmartDiff', () => {
  it('returns groups in fixed order regardless of input order', () => {
    const r = buildSmartDiff([f('pnpm-lock.yaml'), f('README.md'), f('a.test.ts'), f('src/a.ts')], []);
    expect(r.groups.map((g) => g.role)).toEqual(ORDER);
    expect(r.groups.map((g) => g.files.map((x) => x.path))).toEqual([
      ['src/a.ts'],
      ['a.test.ts'],
      [],
      ['README.md'],
      ['pnpm-lock.yaml'],
    ]);
    SmartDiff.parse(r);
  });

  it('no findings -> every finding_lines is empty', () => {
    const r = buildSmartDiff([f('a.ts'), f('b.ts')], []);
    expect(r.groups.flatMap((g) => g.files).every((x) => x.finding_lines.length === 0)).toBe(true);
    SmartDiff.parse(r);
  });

  it('sorts and de-duplicates finding lines', () => {
    const r = buildSmartDiff(
      [f('a.ts')],
      [
        { file: 'a.ts', start_line: 9 },
        { file: 'a.ts', start_line: 3 },
        { file: 'a.ts', start_line: 9 },
      ],
    );
    expect(r.groups[0]!.files[0]!.finding_lines).toEqual([3, 9]);
  });

  it('ignores findings for files that are not in the PR', () => {
    const r = buildSmartDiff([f('a.ts')], [{ file: 'other.ts', start_line: 1 }]);
    expect(r.groups.flatMap((g) => g.files)).toHaveLength(1);
    expect(r.groups[0]!.files[0]!.finding_lines).toEqual([]);
  });

  it('sums total_lines', () => {
    const r = buildSmartDiff([f('a.ts', 10, 2), f('b.ts', 3, 5)], []);
    expect(r.split_suggestion).toEqual({ too_big: false, total_lines: 20, proposed_splits: [] });
  });

  it('puts a lock file in boilerplate', () => {
    const r = buildSmartDiff([f('pnpm-lock.yaml')], []);
    expect(r.groups.find((g) => g.role === 'boilerplate')!.files[0]!.path).toBe('pnpm-lock.yaml');
  });

  it('empty files -> five empty groups, total_lines 0', () => {
    const r = buildSmartDiff([], []);
    expect(r.groups.map((g) => g.role)).toEqual(ORDER);
    expect(r.groups.every((g) => g.files.length === 0)).toBe(true);
    expect(r.split_suggestion.total_lines).toBe(0);
  });

  it('keeps input order inside a group and always passes SmartDiff.parse', () => {
    const r = buildSmartDiff([f('z.ts'), f('a.ts')], [{ file: 'a.ts', start_line: 2 }]);
    expect(r.groups[0]!.files.map((x) => x.path)).toEqual(['z.ts', 'a.ts']);
    expect(() => SmartDiff.parse(r)).not.toThrow();
  });
});
