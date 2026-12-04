import { describe, expect, it } from 'vitest';
import { staleLabel } from '../src/modules/pulls/index.js';

describe('staleLabel', () => {
  it('starts with the stale prefix', () => {
    const now = new Date('2026-12-01T00:00:00Z');
    const pull = { number: 1, title: 'x', updatedAt: new Date('2026-11-01T00:00:00Z') };
    expect(staleLabel(pull, now)).toMatch(/^stale · /);
  });
});
