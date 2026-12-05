import { describe, it, expect } from 'vitest';
import { classifyFile } from '../src/modules/smart-diff/classify.js';
import type { SmartDiffRole } from '@devdigest/shared';

const rows: Array<[string, SmartDiffRole]> = [
  // boilerplate
  ['pnpm-lock.yaml', 'boilerplate'],
  ['client/package-lock.json', 'boilerplate'],
  ['yarn.lock', 'boilerplate'],
  ['Cargo.lock', 'boilerplate'],
  ['dist/app.js', 'boilerplate'],
  ['build/x.js', 'boilerplate'],
  ['a/b.generated.ts', 'boilerplate'],
  ['vendor/lib.min.js', 'boilerplate'],
  // contested 1: snapshot inside a tests dir -> boilerplate (boilerplate rule is first)
  ['__tests__/__snapshots__/x.snap', 'boilerplate'],
  // tests
  ['server/test/routes-smoke.test.ts', 'tests'],
  ['client/src/a/B.test.tsx', 'tests'],
  ['server/test/x.it.test.ts', 'tests'],
  ['src/a.spec.ts', 'tests'],
  ['server/test/helpers/index.ts', 'tests'],
  ['src/__tests__/a.ts', 'tests'],
  ['e2e/specs/05-pr-diff.flow.json', 'tests'],
  // contested 3: conscious default - `e2e/**` wins over `*.md` by rule order
  ['e2e/README.md', 'tests'],
  // wiring
  ['server/src/modules/index.ts', 'wiring'],
  ['vitest.config.ts', 'wiring'],
  ['client/tsconfig.json', 'wiring'],
  // own decision: the manifest is configuration, not behaviour
  ['server/package.json', 'wiring'],
  ['package.json', 'wiring'],
  ['.eslintrc.cjs', 'wiring'],
  ['server/.env.example', 'wiring'],
  ['docker-compose.yml', 'wiring'],
  ['.github/workflows/ci.yml', 'wiring'],
  // contested 2: `.claude/**` wins over `*.md` by rule order
  ['.claude/skills/security/SKILL.md', 'wiring'],
  // docs
  ['README.md', 'docs'],
  ['server/docs/x.md', 'docs'],
  ['docs/plans/smart-diff.md', 'docs'],
  ['CHANGELOG.md', 'docs'],
  ['LICENSE', 'docs'],
  // core
  ['server/src/modules/pulls/routes.ts', 'core'],
  ['client/src/components/diff-viewer/FileCard/FileCard.tsx', 'core'],
  ['client/src/app/page/index.tsx', 'core'],
  ['client/messages/en/prReview.json', 'core'],
  // D3: `build/` and `dist/` are root-anchored
  ['src/build/compile.ts', 'core'],
  ['server/dist/app.js', 'core'],
  // normalisation
  ['.\\src\\a.ts', 'core'],
  ['./dist/app.js', 'boilerplate'],
];

describe('classifyFile', () => {
  it.each(rows)('%s -> %s', (path, role) => {
    expect(classifyFile(path)).toBe(role);
  });

  it('has at least 35 rows', () => {
    expect(rows.length).toBeGreaterThanOrEqual(35);
  });
});
