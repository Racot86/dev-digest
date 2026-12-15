import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';

/**
 * AC-60d / AC-60g — the vendored `@devdigest/shared` eval contracts must be
 * byte-identical in server and client. Files are auto-discovered: any server
 * contract that declares `export const Eval…` joins the fixed set.
 */
const root = resolve(__dirname, '../..');
const serverShared = join(root, 'server/src/vendor/shared');
const clientShared = join(root, 'client/src/vendor/shared');

const FIXED = ['contracts/eval.ts', 'contracts/knowledge.ts', 'contracts/eval-ci.ts', 'index.ts'];

function discover(): string[] {
  const found = readdirSync(join(serverShared, 'contracts'))
    .filter((f) => f.endsWith('.ts'))
    .filter((f) => /export const Eval/.test(readFileSync(join(serverShared, 'contracts', f), 'utf8')))
    .map((f) => `contracts/${f}`);
  return [...new Set([...FIXED, ...found])].sort();
}

describe('eval contract parity (server vs client vendored copies)', () => {
  it.each(discover())('%s is byte-identical in both copies', (rel) => {
    // Contract: the two vendored copies never drift.
    const a = readFileSync(join(serverShared, rel));
    const b = readFileSync(join(clientShared, rel));
    expect(a.equals(b)).toBe(true);
  });

  it('the spec file exists', () => {
    // Contract (AC-60g): the contracts reference specs/eval-pipeline.md.
    expect(existsSync(join(root, 'specs/eval-pipeline.md'))).toBe(true);
  });
});
