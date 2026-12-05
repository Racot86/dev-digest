# client (@devdigest/web)

## Before answering
Search `client/docs/`, `client/specs/`, `client/INSIGHTS.md` first, then code.

## Conventions (not obvious from code)
- Types/contracts come from `@devdigest/shared` (Zod, vendored in `src/vendor/shared`) — never hand-duplicate them. Import it with `import type` only: a runtime import breaks the Next build (see `INSIGHTS.md`).
- UI primitives and tokens (`SEV`, `SeverityBadge`, `Badge`, `Toggle`, `EmptyState`, icons) come from `@devdigest/ui` (`src/vendor/ui`) — no ad-hoc palettes.
- All API access goes through `src/lib/api.ts`; server state lives in React Query hooks under `src/lib/hooks/`.
- UI strings live in `messages/en/<namespace>.json`, read with `useTranslations("<namespace>")` — not hard-coded in components.
- Route-local components sit in `_components/<Name>/` with co-located `styles.ts`, `helpers.ts`, `constants.ts`, `index.ts` and `<Name>.test.tsx`.

## Commands
`pnpm dev` · `pnpm test` (vitest + jsdom) · `pnpm typecheck`

## Use when
- Page/route map, commands → `client/README.md`
- Deep-dives → `client/docs/` · UI/flow specs → `client/specs/` · gotchas/findings → `client/INSIGHTS.md`
