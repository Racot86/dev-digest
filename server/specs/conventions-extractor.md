# Conventions Extractor — server spec (L02 homework)

## Task
Propose a `repo-conventions` skill instead of writing it by hand: analyse a cloned
repository, surface candidate conventions with evidence from real code, let the user
accept / reject / edit them, and assemble the accepted ones into a Skill that can be
linked to a review agent.

## Acceptance criteria
| # | Criterion | Priority |
|---|---|---|
| 1 | `POST /repos/:id/conventions/extract` returns the list of candidates | P1 |
| 2 | Each candidate can be accepted or rejected (`PATCH /conventions/:id`) | P1 |
| 3 | A skill is created from accepted candidates; rejected never get in | P1 |
| 4 | The skill links to an agent through the existing `/agents/:id/skills` | P1 |
| 5 | Evidence = file + snippet from real code, with a line range | P2 |
| 6 | Ungrounded candidates are dropped by code, with no model call | P2 |
| 7 | Files are picked by `repoIntel.getConventionSamples()`; one model call per run | P2 |
| 8 | Rule text and the skill draft are editable before saving | P2 |
| 9 | Skill is saved with `type = convention`, `source = extracted` | P2 |
| 10 | Covered by a test with the mock LLM (`structuredBySchema`) | P2 |
| 11 | Several skills can be built from the accepted set (`convention_ids`) | P3 |
| 12 | Re-scan does not duplicate decided (accepted / rejected) conventions | P3 |
| 13 | A failed run is a structured error the UI can show | P3 |

## Design

Module `src/modules/conventions/` — `routes.ts → service.ts → repository.ts`, pure
logic in `helpers.ts`, tunables in `constants.ts`. Registered in `modules/index.ts`.

### Routes
| Route | Body | Returns |
|---|---|---|
| `GET /repos/:id/conventions` | — | `ConventionCandidate[]` |
| `POST /repos/:id/conventions/extract` | — | `ConventionExtractResult` |
| `PATCH /conventions/:id` | `{ status?, rule? }` | `ConventionCandidate` |
| `POST /repos/:id/conventions/skill-draft` | `{ convention_ids? }` | `ConventionSkillDraft` |
| `POST /repos/:id/conventions/skill` | `{ name, description, body, convention_ids }` | `Skill` (201) |

### Extraction pipeline (one run)
1. **Sample by code.** `repoIntel.getConventionSamples(repoId, 12)` + the config files
   that exist (`CONFIG_FILES`: eslint / tsconfig / prettier / editorconfig / package.json),
   looked up at the repo root and in the package folders of the sampled files.
   Files are read through the `GitClient` port (containment-checked in the adapter).
   No model is involved in choosing files: ranking is deterministic, free and cannot
   be steered by text inside the repository.
2. **One structured model call.** Schema `ConventionExtraction`, model from the
   `conventions` feature-model setting. File contents are wrapped in
   `<file path="…">` delimiters and declared to be data, not instructions.
3. **Ground by code.** For every candidate: the path must be one of the files that were
   sent, and the snippet must be found in that file (whitespace-insensitive, line by
   line). The match gives the real line range. No match → dropped, no second model call.
4. **Dedupe by code.** Same normalised rule twice in one answer, or equal to a rule the
   user already accepted or rejected for this repo → dropped.
5. **Persist.** Undecided (`pending`) rows of the repo are replaced; accepted and
   rejected rows are kept.

### Data
`conventions` table (already in the starter) + one generated migration adding
`status` (`pending | accepted | rejected`), `evidence_start_line`, `evidence_end_line`.
`accepted` stays in step with `status`. A third state is needed because "rejected"
must survive a Re-scan, and a boolean cannot tell it from "not decided yet".

### Skill from accepted
`skill-draft` builds markdown from accepted candidates only (optionally narrowed by
`convention_ids`, which is what makes several skills possible). `skill` re-checks on
the server that every id is an accepted candidate of this repo, then saves through the
shared `SkillsRepository` with `type: 'convention'`, `source: 'extracted'` and
`evidence_files` = the evidence paths.

## Out of scope
Embedding-based dedupe, multi-call "ask the model which files to read", scheduling.
