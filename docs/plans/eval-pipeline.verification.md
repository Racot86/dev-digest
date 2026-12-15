# Eval Pipeline — plan verification (plan-verifier, T1–T11)

Verifier: `plan-verifier` (read-only, Sonnet) over `docs/plans/eval-pipeline.md` + `specs/eval-pipeline.md`
(cross-review decisions override older wording). Persisted by the orchestrator (the verifier has no write tool).

**Initial verdict: REVIEW** — no missing requirement; T11 tests partial; Docker suite / client build / T13 not run by the verifier.
**After fix loop (iteration 1): PASS** — see "Resolution" below.

## Commands
- `cd server && pnpm verify:l06` → GREEN: 10 files, 86 tests, < 1 s, no keys / network / Docker.
- `pnpm typecheck` server + client → clean.
- Client vitest (eval, FindingCard, FindingsPanel, DiffTab, AgentEditor) → 17 files, 59 tests pass.

## Task matrix
| Task | Status | Evidence |
|---|---|---|
| T1 contracts + parity | verified | server/client `eval.ts`, `knowledge.ts`, `eval-ci.ts`, `index.ts` byte-identical; `eval-contract-parity.test.ts` |
| T2 additive migration | verified | only `0015_*` added; no DROP/RENAME; `eval_case_results.frozen_case_id` has no FK; `(run_id, frozen_case_id)` unique; partial unique active-run index |
| T3 pure scoring/versioning/compare | verified | no db/adapter/LLM imports; no-LLM spy test; import allowlist test; perf test |
| T4 repository + case-input | verified (structure note) | repository split into `repository.ts` facade + `repository/*.repo.ts` (all repository layer); REPEATABLE READ snapshot; atomic result + progress |
| T5 curated seed | verified | 11 cases (7 must_find, 4 must_not_flag), idempotent |
| T6 hooks + nav | verified | status polling 3 s while active; sidebar `/eval` |
| T7 service/executor/routes | verified | compare before `/:id`; 5/min start limit; interrupted-run sweep; fixed task text, no case name to model; fail-fast without key |
| T8 card action + case modal | verified | both card surfaces; head-SHA warning; range snippet; no `input` in create body |
| T9 shared components | verified | precision proxy tooltip; recharts trend with dataset markers; compare/drawer tests |
| T10 verification suite | verified | `verify:l06` hermetic; `verify:l06:it` separate (testcontainers); sensitivity script uses PUT, restores prompt |
| T11 pages | partial → fixed | Evals tab, `/eval`, `/eval/[agentId]`; missing `RecentRunsTable` / `EmptyEvalState` tests (added in fix loop) |
| T12 Case Editor | deferred | optional, intentionally skipped |
| T13 real sensitivity runs | done after gate | results in `docs/evals/sensitivity.md` |

## HW acceptance
| Criterion | Status |
|---|---|
| ≥ 8 curated cases | met — 11 |
| must_find and must_not_flag both work | met — scoring tests + precision-proxy test |
| case from finding previewable before save | met — `GET /findings/:id/eval-case-preview`, modal sends nothing before Save |
| run stores dataset version, agent config, model | met — snapshot on start (`EvalAgentConfigSnapshot`, `dataset_version`, `prompt_version`, model) |
| mechanical scoring makes no LLM calls | met |
| `pnpm verify:l06` green | met — 86/86 |
| Evals tab / Eval Dashboard / compare two runs | met |

## Resolution
- Docker suite: `pnpm verify:l06:it` run by the implementers — 1 file, 9 tests pass on real Postgres (AC-4, 1/2/3, 19, 23a, 28, 56, 66, 68, 69, 70).
- Client `pnpm build`: passes (run by T11 and by the review-fix pass).
- T11 partial: `RecentRunsTable.test.tsx` and `EmptyEvalState.test.tsx` added.
