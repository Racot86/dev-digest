---
name: engineering-insights
description: Records non-obvious engineering findings into the INSIGHTS.md of the package the work touched (client, server, reviewer-core, e2e). Use it during any coding session the moment something surprising turns up — a gotcha, an approach that worked, a dead end, a codebase convention, a tool/library quirk, a recurring error and its fix, a measured fact, an open question — and always at the end of a coding task, on "wrap up" / "retro", or when /engineering-insights is invoked. Reads the existing file first, never duplicates, writes only substantial entries backed by file:line evidence, and is strictly append-only.
---

# Engineering Insights

Leave the next session something it would otherwise have to relearn: one durable,
evidence-backed note in the **INSIGHTS.md of the package the work touched**.

Two halves of one loop:

1. **Read** — at the start of a task, read the `INSIGHTS.md` of every package you are
   about to work in and state which entries apply. (Root `AGENTS.md` requires this.)
2. **Write** — when something worth keeping turns up, and again at the end of the task,
   run the workflow below.

## Where to write

| Work touched | File |
|---|---|
| `client/` (`@devdigest/web`) | `client/INSIGHTS.md` |
| `server/` (`@devdigest/api`, incl. repo-intel) | `server/INSIGHTS.md` |
| `reviewer-core/` | `reviewer-core/INSIGHTS.md` |
| `e2e/` | `e2e/INSIGHTS.md` |
| several packages | each package gets only its own part |
| root config / CI / docs only | usually not a package insight — skip |

Never write insights into this `SKILL.md` or into an `AGENTS.md` / `CLAUDE.md`.

## Sections (fixed)

Every `INSIGHTS.md` has the same headings; put each entry under the one that fits:

- **What Works** — an approach that solved a real problem here.
- **What Doesn't Work** — dead ends and antipatterns. The most valuable section and the
  one most often skipped: if you tried something and backed out, record it.
- **Codebase Patterns** — conventions and architectural decisions you had to discover.
- **Tool & Library Notes** — dependency / tooling quirks.
- **Recurring Errors & Fixes** — an error someone will hit again, with the fix.
- **Session Notes** — short dated summary of what a session decided or shipped.
- **Open Questions** — what is still unresolved.

## What is worth writing

Bar: *would a competent engineer reading the code for ten minutes already know this?*
If yes, skip it.

| Noise — skip | Signal — write |
|---|---|
| "The panel filters findings" | "UI `Severity` has 4 levels (`INFO` too) but the API contract has 3 — never build severity UI from the `SEV` keys. Evidence: `client/src/vendor/ui/primitives/tokens.ts:3`" |
| "Blockers are important" | "`blockers` in the run header = CRITICAL findings not yet dismissed, so it can be lower than the CRITICAL count. Evidence: `client/src/app/repos/[repoId]/pulls/[number]/_components/ReviewRunAccordion/ReviewRunAccordion.tsx:56`" |

Prefer, in this order: user corrections → gotchas that cost time → measured facts
(timings, token counts, sizes) → decisions with their reason → conventions.

## Entry format

```
- **YYYY-MM-DD** — <concrete, actionable statement>. Evidence: `path/to/file.ts:NN`.
```

Session Notes are grouped under a dated subheading:

```
### YYYY-MM-DD — <task>
- <decision / outcome, one line each>
```

Every non-session entry needs `file:line` evidence that you actually opened in this
session. No evidence → it is a guess → do not write it.

## Workflow

1. **Gate.** Did the session produce anything substantial (a problem solved, a decision,
   a non-obvious discovery)? If not, write nothing and say so. Skipping the write is
   fine; skipping the check is not.
2. **Read first.** Open the target `INSIGHTS.md` now, even if you read it earlier.
3. **Draft at most 5 candidates**, each with its section and evidence.
4. **Dedup.** Drop anything an existing entry already covers. If the code now
   contradicts an old entry, add a new dated entry that says it supersedes the old
   one — do not edit or delete the old entry.
5. **Append** the survivors without asking for approval.
6. **Report** in one line: what went where, what was dropped and why.

## Write contract — append-only (hard rule)

- Re-read the file immediately before writing.
- Add entries with an anchored `Edit` under the right `##` heading. **Never use `Write`
  on an existing `INSIGHTS.md`** — it replaces the whole file.
- Keep the title, preamble, every heading and every existing entry byte-for-byte.
- If the file does not exist yet, create it with the title, a two-line preamble and the
  seven headings above, then append.
- Running the skill twice must not produce duplicates.

## Housekeeping (human-driven, not per session)

Append-only files grow. Prune by hand now and then: drop entries for fixed bugs and
things nobody needed, and split by domain once a file passes roughly 30 entries.
Treat entries as reviewed drafts — a wrong one misleads every later session.
