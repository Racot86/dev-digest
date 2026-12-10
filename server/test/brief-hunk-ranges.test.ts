import { describe, expect, it } from 'vitest';
import { MAX_RANGES_PER_FILE, parseHunkRanges } from '../src/modules/brief/hunk-ranges.js';

describe('parseHunkRanges', () => {
  it('maps +c,d to c..c+d-1 and merges overlapping/adjacent ranges', () => {
    const patch = [
      '@@ -1,3 +10,5 @@ fn()',
      ' ctx',
      '+added',
      '@@ -20,2 +30,3 @@',
      '+x',
      '@@ -40,1 +33,2 @@',
      '+y',
    ].join('\n');
    expect(parseHunkRanges(patch)).toEqual([
      [10, 14],
      [30, 34],
    ]);
  });

  it('treats a missing count as 1', () => {
    expect(parseHunkRanges('@@ -5 +7 @@\n+a')).toEqual([[7, 7]]);
  });

  it('yields no range for pure deletions (+c,0)', () => {
    expect(parseHunkRanges('@@ -5,2 +4,0 @@\n-a\n-b')).toEqual([]);
  });

  it('ignores malformed input and body lines that merely look like headers', () => {
    expect(parseHunkRanges(null)).toEqual([]);
    expect(parseHunkRanges('')).toEqual([]);
    expect(parseHunkRanges('@@ nonsense @@\n@@ -1,2 +x,y @@\n+@@ -1 +99 @@')).toEqual([]);
    expect(parseHunkRanges('@@ -1 +0,2 @@')).toEqual([]);
  });

  it('caps the number of ranges', () => {
    const patch = Array.from({ length: 20 }, (_, i) => `@@ -1 +${i * 10 + 1},2 @@`).join('\n');
    const out = parseHunkRanges(patch);
    expect(out).toHaveLength(MAX_RANGES_PER_FILE);
    expect(out[0]).toEqual([1, 2]);
    expect(parseHunkRanges(patch, 3)).toHaveLength(3);
  });
});
