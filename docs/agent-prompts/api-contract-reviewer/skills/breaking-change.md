# breaking-change

<!-- 1.1.0 — rule 6: anchor removals on a surviving line (a removed-route finding was dropped by grounding). -->

**Description:** Use on every diff that touches a route, a request/response schema or a shared contract type. Flag as CRITICAL any change or removal of a public contract that an existing client relies on.

## When to apply
The diff edits `routes.ts`, a Zod contract under `vendor/shared/contracts`, or a DTO mapper (`to*Dto`).

## Rules
1. A removed route, HTTP method or path segment is CRITICAL — report it even when the PR calls it "cleanup" or "refactor". Deleted lines are evidence: name the method and path that disappeared.
2. A renamed route path is a removal plus an addition: the old path now returns 404. CRITICAL unless the old path still responds.
3. A renamed or removed response field is CRITICAL: clients read the old name and get `undefined`.
4. A new REQUIRED request field, or a narrowed accepted value set, is CRITICAL: previously valid requests start failing validation.
5. A changed success status code (200 → 201/204) is WARNING at minimum.
6. Cite a line that EXISTS in the new version of the file. For a removed route or field, anchor the finding on the nearest surviving line of the same hunk (the line right before or after the deletion) — a finding that cites only deleted line numbers is discarded by the grounding gate.
7. Purely additive changes — a new route, a new OPTIONAL request field, a new response field — are compatible. Do not report them.

## Good / bad
```ts
// BAD — the old path silently disappears
- app.post('/repos/:id/refresh', handler);
+ app.post('/repos/:id/sync', handler);

// GOOD — new path added, old one keeps working
  app.post('/repos/:id/refresh', handler);
+ app.post('/repos/:id/sync', handler);
```

## Limits
Do not flag internal function renames, private helpers or test-only code. If you cannot tell whether a symbol is part of the HTTP surface, say so as a SUGGESTION instead of guessing.
