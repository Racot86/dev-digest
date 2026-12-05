import type { SmartDiffRole } from '@devdigest/shared';

/**
 * Smart Diff — the single source of truth for group ORDER and the path PATTERNS
 * that decide a file's role. Pure data: no I/O, no framework imports.
 *
 * Glob semantics (read literally):
 *  - a pattern written with a leading `**\/` matches at any depth;
 *  - a pattern written without it (`dist/**`, `e2e/**`, `docs/**`, `.github/**`,
 *    `.claude/**`, `build/**`) is anchored at the repository root;
 *  - a basename pattern (`*.lock`, `index.ts`, `README*`, ...) matches the last
 *    path segment at any depth;
 *  - matching is case-sensitive.
 * Rules are evaluated top to bottom; the FIRST role with a matching pattern wins,
 * so order matters (e.g. `e2e/**` beats `*.md`, `.claude/**` beats `*.md`).
 */

export const SMART_DIFF_ROLE_ORDER = [
  'core',
  'tests',
  'wiring',
  'docs',
  'boilerplate',
] as const satisfies readonly SmartDiffRole[];

// Compile-time exhaustiveness: fails if the contract gains a role missing above.
type _MissingRoles = Exclude<SmartDiffRole, (typeof SMART_DIFF_ROLE_ORDER)[number]>;
export const _allRolesListed: [_MissingRoles] extends [never] ? true : never = true;

export interface RolePattern {
  /** The glob this regex implements (documentation + spec table). */
  glob: string;
  re: RegExp;
}

export interface RoleRule {
  role: SmartDiffRole;
  patterns: readonly RolePattern[];
}

/** Role assigned when no rule matches. */
export const FALLBACK_ROLE = 'core' as const satisfies SmartDiffRole;

export const ROLE_RULES: readonly RoleRule[] = [
  {
    role: 'boilerplate',
    patterns: [
      { glob: '*.lock', re: /(^|\/)[^/]*\.lock$/ },
      { glob: 'pnpm-lock.yaml', re: /(^|\/)pnpm-lock\.yaml$/ },
      { glob: 'package-lock.json', re: /(^|\/)package-lock\.json$/ },
      { glob: 'yarn.lock', re: /(^|\/)yarn\.lock$/ },
      { glob: 'dist/**', re: /^dist\// },
      { glob: 'build/**', re: /^build\// },
      { glob: '**/__snapshots__/**', re: /(^|\/)__snapshots__\// },
      { glob: '*.snap', re: /\.snap$/ },
      { glob: '*.generated.*', re: /(^|\/)[^/]*\.generated\.[^/]*$/ },
      { glob: '*.min.js', re: /\.min\.js$/ },
    ],
  },
  {
    role: 'tests',
    patterns: [
      { glob: '**/*.test.ts(x)', re: /\.test\.tsx?$/ },
      { glob: '**/*.it.test.ts', re: /\.it\.test\.ts$/ },
      { glob: '**/*.spec.ts', re: /\.spec\.ts$/ },
      { glob: '**/test/**', re: /(^|\/)test\// },
      { glob: '**/tests/**', re: /(^|\/)tests\// },
      { glob: '**/__tests__/**', re: /(^|\/)__tests__\// },
      { glob: 'e2e/**', re: /^e2e\// },
    ],
  },
  {
    role: 'wiring',
    patterns: [
      { glob: 'index.ts', re: /(^|\/)index\.ts$/ },
      { glob: 'index.js', re: /(^|\/)index\.js$/ },
      { glob: '*.config.*', re: /(^|\/)[^/]*\.config\.[^/]*$/ },
      // Own decision (not in the starter list): the manifest declares dependencies
      // and scripts, it holds no behaviour, so it reads as wiring rather than core.
      { glob: 'package.json', re: /(^|\/)package\.json$/ },
      { glob: 'tsconfig*.json', re: /(^|\/)tsconfig[^/]*\.json$/ },
      { glob: '.eslintrc*', re: /(^|\/)\.eslintrc[^/]*$/ },
      { glob: '.env*', re: /(^|\/)\.env[^/]*$/ },
      { glob: 'docker-compose*.yml', re: /(^|\/)docker-compose[^/]*\.yml$/ },
      { glob: '.github/**', re: /^\.github\// },
      { glob: '.claude/**', re: /^\.claude\// },
    ],
  },
  {
    role: 'docs',
    patterns: [
      { glob: '**/*.md', re: /\.md$/ },
      { glob: 'docs/**', re: /^docs\// },
      { glob: 'README*', re: /(^|\/)README[^/]*$/ },
      { glob: 'CHANGELOG*', re: /(^|\/)CHANGELOG[^/]*$/ },
      { glob: 'LICENSE', re: /(^|\/)LICENSE$/ },
    ],
  },
];
