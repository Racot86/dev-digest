# deprecation-policy

**Description:** Use when a diff removes or renames anything public. Require a deprecation step instead of silent removal: keep the old route/field working, mark it deprecated, point to the replacement.

## When to apply
A route, response field or accepted request field is deleted or renamed in the diff.

## Rules
1. Removing a public route or field with no prior deprecation in the same diff is CRITICAL: "removed without deprecation". Name what was removed.
2. The compatible path for a rename is: add the new name, keep the old one as an alias, mark the old one deprecated. Suggest exactly that in `suggestion`.
3. A deprecated route must still respond and should announce it: a `Deprecation: true` header (and `Sunset: <date>` when a removal date exists) plus a `@deprecated` JSDoc note naming the replacement.
4. A deprecated field stays in the response with its old type until the announced removal; in the Zod contract mark it `.optional()` only after clients migrated.
5. If the diff does deprecate correctly (old kept, marked, replacement named), do not report it — optionally add a SUGGESTION when the removal date is missing.

## Good / bad
```ts
// BAD — silent removal
- app.delete('/repos/:id', removeRepo);

// GOOD — old route stays, is marked, and points to the replacement
  /** @deprecated use POST /repos/:id/archive — removal after 2027-03-01 */
  app.delete('/repos/:id', async (req, reply) => {
    reply.header('Deprecation', 'true').header('Sunset', 'Mon, 01 Mar 2027 00:00:00 GMT');
    return removeRepo(req);
  });
+ app.post('/repos/:id/archive', archiveRepo);
```

## Limits
Experimental or unreleased endpoints added in the same PR need no deprecation. Do not ask for deprecation of private helpers.
