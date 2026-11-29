import { describe, it, expect } from 'vitest';
import { prSizeLabel } from '../src/modules/pulls/size-label.js';

describe('prSizeLabel', () => {
  it('labels a medium pull request', () => {
    expect(prSizeLabel({ additions: 80, deletions: 20, filesCount: 4 })).toBe('M');
  });
});
