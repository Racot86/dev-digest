# Conventions page — client spec (L02 homework)

Route `/repos/:repoId/conventions` (nav: Skills Lab → Conventions). Server side:
`server/specs/conventions-extractor.md`.

## States
| State | What the user sees |
|---|---|
| Never scanned | `EmptyState` with **Run extraction** |
| Scanning | button shows **Scanning…** (one request, ~1 min on a cheap model) |
| Scan failed | red banner **Extraction failed** + the server message; list untouched |
| Candidates | cards sorted by confidence, counters `N accepted · M rejected`, **Re-scan** |
| Skill created | green banner with a link to the skill in Skills |

## Candidate card
Rule (inline **Edit** → Save / Cancel) · evidence `path:start-end` linking to the file
on GitHub at the default branch · the snippet · confidence · **Accept** / **Reject**
(pressing the active decision again undoes it) · `Accepted` / `Rejected` badge.

## Create-skill modal
Opens only when at least one convention is accepted and lists accepted ones only.
Checkboxes narrow the set (several skills from one scan). Name, description and
Markdown body come from `POST …/skill-draft` and are editable; a hand-edited body is
never overwritten by a selection change — **Rebuild draft from selection** is explicit.
**Create skill** saves through `POST …/skill` (type `convention`, source `extracted`).

## Rules followed
- Strings come from `messages/en/conventions.json` (`useTranslations("conventions")`).
- `@devdigest/shared` is imported with `import type` only.
- Route-local components live in `_components/<Name>/`; data access in `lib/hooks/conventions.ts`.
