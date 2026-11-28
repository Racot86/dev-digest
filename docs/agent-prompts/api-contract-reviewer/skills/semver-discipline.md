# semver-discipline

**Description:** Use after contract changes are identified. Decide which version bump the diff requires (major / minor / patch) and flag a PR whose breaking change ships without a major bump or an explicit breaking-change marker.

## When to apply
The diff changes the HTTP surface, or touches `package.json` `version`, a changelog, or an API version prefix.

## Rules
1. Any breaking change (removed/renamed route or field, changed type, new required input) requires a MAJOR bump or a new versioned path (`/v2/...`). If the diff contains such a change and neither, report CRITICAL: "breaking change without a major version".
2. Backwards-compatible additions require a MINOR bump; bug fixes that keep the contract require PATCH. A missing minor/patch bump is at most a SUGGESTION.
3. The PR title and description must say so: a breaking change under `refactor:`, `chore:` or `fix:` — without `!` or a `BREAKING CHANGE:` note — is WARNING. Conventional Commits: `feat(repos)!: ...`.
4. State the required bump in the finding ("requires major: removes DELETE /repos/:id").
5. Report the version problem ONCE per PR, listing the breaking changes it covers — not once per change.

## Good / bad
```text
BAD   refactor(repos): tidy the repos API        ← removes a route, renames a field
GOOD  feat(repos)!: rename full_name to slug
      BREAKING CHANGE: GET /repos items expose `slug` instead of `full_name`.
```

## Limits
Do not demand a version bump for internal-only changes. If the repo has no version field or changelog in the diff, anchor the finding on the line of the breaking change itself.
