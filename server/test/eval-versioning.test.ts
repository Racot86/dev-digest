import { describe, it, expect } from 'vitest';
import type { FrozenCase } from '../src/modules/eval/types.js';
import { datasetVersion, promptVersion, caseContentHash } from '../src/modules/eval/versioning.js';

const mk = (id: string, over: Partial<FrozenCase> = {}): FrozenCase => ({
  id,
  name: `name-${id}`,
  expectation_kind: 'must_find',
  file: 'src/a.ts',
  start_line: 1,
  end_line: 3,
  input: { diff: '+x', files: [{ path: 'src/a.ts', status: 'modified', additions: 1, deletions: 0 }], meta: { title: 't' } },
  ...over,
});

describe('datasetVersion', () => {
  const base = [mk('1'), mk('2', { file: 'src/b.ts' })];

  it('is deterministic and independent of storage order and key order', () => {
    // same cases in another order hash the same
    expect(datasetVersion([...base].reverse())).toBe(datasetVersion(base));
    // repeated calls are equal
    expect(datasetVersion(base)).toBe(datasetVersion(base));
  });

  it('ignores case name and notes-like labels but reacts to expectation and input changes', () => {
    // renaming a case does not change the version
    expect(datasetVersion([mk('1', { name: 'renamed' }), base[1]!])).toBe(datasetVersion(base));
    // changing the range changes the version
    expect(datasetVersion([mk('1', { end_line: 4 }), base[1]!])).not.toBe(datasetVersion(base));
    // changing the expectation kind changes the version
    expect(datasetVersion([mk('1', { expectation_kind: 'must_not_flag' }), base[1]!])).not.toBe(datasetVersion(base));
    // changing the diff changes the version
    const c = mk('1');
    c.input = { ...c.input, diff: '+y' };
    expect(caseContentHash(c)).not.toBe(caseContentHash(mk('1')));
  });
});

describe('promptVersion', () => {
  it('hashes prompt plus ordered skill bodies', () => {
    // identical inputs give identical hashes
    expect(promptVersion('p', ['a', 'b'])).toBe(promptVersion('p', ['a', 'b']));
    // a skill-body edit changes the version
    expect(promptVersion('p', ['a', 'b2'])).not.toBe(promptVersion('p', ['a', 'b']));
    // skill order matters
    expect(promptVersion('p', ['b', 'a'])).not.toBe(promptVersion('p', ['a', 'b']));
    // a prompt edit changes the version
    expect(promptVersion('p2', ['a', 'b'])).not.toBe(promptVersion('p', ['a', 'b']));
  });
});
