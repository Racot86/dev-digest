# server (@devdigest/api)

## Before answering
Search `server/docs/`, `server/specs/`, `server/INSIGHTS.md` first, then code.

## Conventions (not obvious from code)
- New feature = new module in `src/modules/<name>/routes.ts` + one line in `src/modules/index.ts`.
- Dependencies come from the container in `src/platform/container.ts`; tests inject fakes through `ContainerOverrides` rather than mocking modules.
- `repo-intel` (indexer) lives in `src/modules/repo-intel` and is consumed through the facade `container.repoIntel`, never by reaching into `pipeline/`.
- Request/response shapes are the Zod contracts in `src/vendor/shared/contracts` — the client has its own vendored copy that must stay in step.
- Multi-tenancy: every domain table has `workspace_id`; queries are scoped by the base-repository guard.
- Context enrichment is best-effort: on error/unindexed, omit the section, don't throw.
- Tests split by filename: `*.it.test.ts` need Postgres (testcontainers); everything else is hermetic.

## Do not touch
- `src/db/migrations/**` — generated only (`pnpm db:generate`); add a new migration instead of editing one.

## Commands
`pnpm dev` · `pnpm test` · `pnpm typecheck` · `pnpm db:generate` / `db:migrate` / `db:seed`

## Use when
- Overview, commands, API map → `server/README.md`
- Indexer internals → `server/src/modules/repo-intel/README.md`
- Deep-dives → `server/docs/` · feature specs → `server/specs/` · gotchas/findings → `server/INSIGHTS.md`
