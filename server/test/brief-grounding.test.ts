import { describe, it, expect } from 'vitest';
import type { BlastRadius } from '@devdigest/shared';
import {
  buildValidPaths,
  groundModelOutput,
  normalisePath,
} from '../src/modules/brief/grounding.js';
import type { BriefModelOutput } from '../src/modules/brief/schemas.js';

const valid = new Set(['src/real.ts', 'src/a.ts', 'src/b.ts']);

const risk = (file_refs: string[], over: Partial<BriefModelOutput['risks'][number]> = {}) => ({
  kind: 'logic',
  title: 'T',
  explanation: 'E',
  severity: 'high' as const,
  file_refs,
  ...over,
});
const focus = (file: string, line: number | string, reason = 'why') => ({ file, line, reason });
const out = (o: Partial<BriefModelOutput>): BriefModelOutput => ({
  summary: 's',
  risks: [],
  review_focus: [],
  ...o,
});

describe('normalisePath / buildValidPaths', () => {
  it('maps ./ and backslashes, leaves absolute paths alone', () => {
    expect(normalisePath('./src/real.ts')).toBe('src/real.ts');
    expect(normalisePath('././src/real.ts')).toBe('src/real.ts');
    expect(normalisePath('src\\real.ts')).toBe('src/real.ts');
    expect(normalisePath('/etc/passwd')).toBe('/etc/passwd');
  });

  it('unions PR files with blast symbol, downstream and caller files', () => {
    const blast = {
      changed_symbols: [{ name: 'f', file: 'src/sym.ts', kind: 'function' }],
      downstream: [
        {
          symbol: 'f',
          file: 'src/decl.ts',
          callers: [{ name: 'c', file: './src/caller.ts', line: 3 }],
          endpoints_affected: [],
          crons_affected: [],
        },
      ],
      summary: '',
    } as BlastRadius;
    const set = buildValidPaths([{ path: 'src/pr.ts' }], blast);
    expect([...set].sort()).toEqual(['src/caller.ts', 'src/decl.ts', 'src/pr.ts', 'src/sym.ts']);
    expect(buildValidPaths([{ path: 'x.ts' }], null).has('x.ts')).toBe(true);
  });
});

describe('groundModelOutput', () => {
  it('AC-15: normalises real paths and drops invented/absolute ones, recording them', () => {
    const g = groundModelOutput(
      out({
        risks: [
          risk(['src/real.ts']),
          risk(['./src/real.ts']),
          risk(['src\\real.ts']),
          risk(['src/invented.ts']),
          risk(['/etc/passwd']),
        ],
        review_focus: [focus('src/invented.ts', 3), focus('/etc/passwd', 1), focus('./src/real.ts', 2)],
      }),
      valid,
    );
    expect(g.risks.map((r) => r.file_refs)).toEqual([['src/real.ts'], ['src/real.ts'], ['src/real.ts']]);
    expect(g.review_focus).toEqual([{ file: 'src/real.ts', line: 2, reason: 'why' }]);
    expect(g.droppedPaths.sort()).toEqual(['/etc/passwd', 'src/invented.ts']);
  });

  it('AC-16: risk with only invented refs is dropped; mixed risk keeps valid refs deduped', () => {
    const g = groundModelOutput(
      out({
        risks: [
          risk(['src/invented.ts']),
          risk(['src/invented.ts', 'src/a.ts', './src/a.ts']),
          risk([]),
        ],
      }),
      valid,
    );
    expect(g.risks).toHaveLength(1);
    expect(g.risks[0]!.file_refs).toEqual(['src/a.ts']);
    expect(g.dropped.risks).toBe(2);
  });

  it('AC-16: drops empty title / explanation and defaults an empty kind', () => {
    const g = groundModelOutput(
      out({
        risks: [risk(['src/a.ts'], { title: '  ' }), risk(['src/a.ts'], { explanation: '' }), risk(['src/a.ts'], { kind: ' ' })],
      }),
      valid,
    );
    expect(g.risks).toHaveLength(1);
    expect(g.risks[0]!.kind).toBe('other');
    expect(g.dropped.risks).toBe(2);
  });

  it('AC-16: drops focus items with line 0, -1, 1.5, "10", NaN, and an empty reason', () => {
    const g = groundModelOutput(
      out({
        review_focus: [
          focus('src/a.ts', 0),
          focus('src/a.ts', -1),
          focus('src/a.ts', 1.5),
          focus('src/a.ts', '10'),
          focus('src/a.ts', Number.NaN),
          focus('src/a.ts', 5, '  '),
          focus('src/a.ts', 7),
        ],
      }),
      valid,
    );
    expect(g.review_focus).toEqual([{ file: 'src/a.ts', line: 7, reason: 'why' }]);
    expect(g.dropped.review_focus).toBe(6);
  });

  it('AC-16: duplicate file:line collapses to the first occurrence', () => {
    const g = groundModelOutput(
      out({
        review_focus: [focus('src/a.ts', 10, 'first'), focus('./src/a.ts', 10, 'second'), focus('src/a.ts', 11, 'other')],
      }),
      valid,
    );
    expect(g.review_focus).toEqual([
      { file: 'src/a.ts', line: 10, reason: 'first' },
      { file: 'src/a.ts', line: 11, reason: 'other' },
    ]);
    expect(g.dropped.review_focus).toBe(1);
  });

  it('AC-17: dropped counts cover invalid items only; cap overflow is reported separately', () => {
    const g = groundModelOutput(
      out({
        risks: [risk(['src/invented.ts']), ...Array.from({ length: 3 }, () => risk(['src/a.ts']))],
        review_focus: [focus('src/invented.ts', 1), focus('src/a.ts', 0)],
      }),
      valid,
    );
    expect(g.dropped).toEqual({ risks: 1, review_focus: 2 });
    expect(g.capped).toEqual({ risks: 0, review_focus: 0 });
  });

  it('AC-18: 12 valid risks and 12 valid focus items are capped to 8 in input order', () => {
    const g = groundModelOutput(
      out({
        risks: Array.from({ length: 12 }, (_, i) => risk(['src/a.ts'], { title: `r${i}` })),
        review_focus: Array.from({ length: 12 }, (_, i) => focus('src/b.ts', i + 1)),
      }),
      valid,
    );
    expect(g.risks).toHaveLength(8);
    expect(g.risks.map((r) => r.title)).toEqual(Array.from({ length: 8 }, (_, i) => `r${i}`));
    expect(g.review_focus).toHaveLength(8);
    expect(g.review_focus[7]!.line).toBe(8);
    expect(g.capped).toEqual({ risks: 4, review_focus: 4 });
    expect(g.dropped).toEqual({ risks: 0, review_focus: 0 });
  });

  it('AC-4: a 700-char summary is cut to 600; short ones are only trimmed', () => {
    expect(groundModelOutput(out({ summary: 'x'.repeat(700) }), valid).summary).toHaveLength(600);
    expect(groundModelOutput(out({ summary: '  hi  ' }), valid).summary).toBe('hi');
  });

  it('AC-4: the cut never leaves half a surrogate pair', () => {
    const s = 'x'.repeat(599) + '😀' + 'tail'; // the emoji straddles index 599/600
    const g = groundModelOutput(out({ summary: s }), valid);
    expect(g.summary).toHaveLength(599);
    expect(g.summary.endsWith('x')).toBe(true);
  });
});

describe('model text field caps', () => {
  it('cuts (not drops) over-long title, kind, explanation and focus reason', () => {
    const g = groundModelOutput(
      out({
        risks: [risk(['src/a.ts'], { title: 't'.repeat(500), kind: 'k'.repeat(90), explanation: 'e'.repeat(5000) })],
        review_focus: [focus('src/a.ts', 1, 'r'.repeat(900))],
      }),
      valid,
    );
    expect(g.risks).toHaveLength(1);
    expect(g.risks[0]!.title).toHaveLength(200);
    expect(g.risks[0]!.kind).toHaveLength(50);
    expect(g.risks[0]!.explanation).toHaveLength(2000);
    expect(g.review_focus[0]!.reason).toHaveLength(500);
    expect(g.dropped).toEqual({ risks: 0, review_focus: 0 });
  });
});
