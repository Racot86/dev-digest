# Smart Diff — server spec (L03 homework)
<!-- generated from: server/src/modules/smart-diff/{constants,classify,build,repository,routes}.ts, docs/plans/smart-diff.md -->

## What it does
`GET /pulls/:id/smart-diff` groups the files of a pull request by role and reports, per file,
the line numbers of the latest review's findings. It is pure path classification plus one
read-only query: **no model call**, no migration, no new dependency. Grouping works before any
review exists (`finding_lines` is `[]` everywhere).

## Route and contract
- Module `server/src/modules/smart-diff/` (`constants.ts`, `classify.ts`, `build.ts`, `repository.ts`, `routes.ts`), registered statically in `modules/index.ts`.
- Request: `params: IdParams` (uuid). Response `200`: the existing `SmartDiff` contract; `SmartDiffRole` = `core | tests | wiring | docs | boilerplate` (additive edit, identical in both vendored `brief.ts` copies).
- Unknown PR (or other workspace) → `NotFoundError('Pull request not found')` → 404.
- `split_suggestion` is fixed: `{ too_big: false, total_lines: Σ(additions + deletions), proposed_splits: [] }`; `pseudocode_summary` is omitted.
- `pr_files` rows exist only after `GET /pulls/:id` ran for that PR. An empty file list is a valid 200 with five empty groups.

## Decisions
- **Always five groups**, in fixed order `core → tests → wiring → docs → boilerplate` (`SMART_DIFF_ROLE_ORDER`), `files: []` when empty. The client hides empty ones.
- **"Latest review" = the latest review of each agent** (`kind = 'review'`), via `pickLatestReviews` — the same rule as the PR list. Accepted/dismissed findings still count. Target location of that function: `server/src/modules/_shared/latest-reviews.ts` (moved out of `pulls/aggregates.ts` so `smart-diff` does not import a sibling module's file).
- A finding is anchored by `start_line` only; a finding whose `file` is not among the PR files is ignored. `finding_lines` = sorted unique lines.
- Files keep input order inside a group (the repository orders `pr_files` by `path`).
- **Layering:** `classifyFile` and `buildSmartDiff` are pure (no Fastify/Drizzle); `loadSmartDiffInputs(db, workspaceId, prId)` is the only DB access and is workspace-scoped.

## Classification
`classifyFile(path)` normalises `\` → `/` and a leading `./`, then walks `ROLE_RULES` top to bottom; **the first role with a matching pattern wins**, fallback `core`. Case-sensitive. No glob library: each pattern is a hand-written regex next to its glob.

Glob reading: `**/x` matches at any depth; a glob **without** `**/` (`dist/**`, `build/**`, `e2e/**`, `docs/**`, `.github/**`, `.claude/**`) is **root-anchored**; basename globs (`*.lock`, `index.ts`, `README*`, …) match the last path segment at any depth. So `server/dist/app.js` and `src/build/compile.ts` are `core`.

| # | Role | Patterns |
|---|---|---|
| 1 | boilerplate | `*.lock`, `pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `dist/**`, `build/**`, `**/__snapshots__/**`, `*.snap`, `*.generated.*`, `*.min.js` |
| 2 | tests | `**/*.test.ts(x)`, `**/*.it.test.ts`, `**/*.spec.ts`, `**/test/**`, `**/tests/**`, `**/__tests__/**`, `e2e/**` |
| 3 | wiring | `index.ts`, `index.js`, `*.config.*`, `package.json`, `tsconfig*.json`, `.eslintrc*`, `.env*`, `docker-compose*.yml`, `.github/**`, `.claude/**` |
| 4 | docs | `**/*.md`, `docs/**`, `README*`, `CHANGELOG*`, `LICENSE` |
| 5 | core | fallback |

Contested cases, settled by rule order (and pinned in tests):
- `__tests__/__snapshots__/x.snap` → **boilerplate** (rule 1 beats `__tests__` in rule 2).
- `.claude/skills/security/SKILL.md` → **wiring** (`.claude/**` in rule 3 beats `*.md` in rule 4).
- `package.json` → **wiring** — own addition to the starter patterns: the manifest declares dependencies and scripts and holds no behaviour, so it should not sit next to business logic in core.
- `e2e/README.md` → **tests** (`e2e/**` in rule 2 beats `*.md`; a conscious default).

Changing "root-anchored" to "any depth" is a one-line edit in `constants.ts` plus the affected test rows.

## Tests (`server/test/`)
- `smart-diff-classify.test.ts` — `it.each` path → role table including the three contested rows and the root-anchoring rows.
- `smart-diff-build.test.ts` — fixed group order, no findings, sorted unique lines, unknown file ignored, `total_lines`, empty input, `SmartDiff.parse`.
- `smart-diff-route.test.ts` — hermetic: bare `Fastify()` with `createSmartDiffRoutes({ loadInputs })`. The factory's `loadInputs` seam replaces the DB loader; the default export is `createSmartDiffRoutes()`.
- `smart-diff.it.test.ts` — Docker-gated: latest-per-agent rule, workspace scoping (other workspace → 404).
- `contracts.test.ts` — five-group payload parses, unknown role is rejected.
