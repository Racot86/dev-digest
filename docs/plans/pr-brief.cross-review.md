# Cross-model review of docs/plans/pr-brief.md

Reviewer: OpenAI `gpt-6.2-sol` via Codex CLI (read-only), on the plan as committed in 6de45a4. Raw output below; how each finding was handled is recorded at the end.

Reviewed `docs/plans/pr-brief.md` at `6de45a4` against the spec and the existing code at that commit. No files were modified.

1. **High · T3/T4/T6/T9 · AC-20, AC-21 — The brief can be cached against the wrong head.** PR detail sync replaces `pr_files` without updating the stored head SHA. The list sync updates the SHA independently, and `useBrief` has no refresh trigger when the observed head changes. Persist and read a consistent head-and-files snapshot, then refetch the brief when the synced head changes. Test a new commit through the existing sync path while Overview stays open. [PR detail sync](server/src/modules/pulls/routes.ts:224)

2. **High · T4/T10 · AC-24, AC-25 and the 60-second abort — The timeout and retry count stop at the adapter boundary.** `withTimeout` races the promise without cancelling the request, and `StructuredResult.attempts` counts schema attempts. Make provider cancellation and transport-attempt reporting prerequisites for T4. Test that the request aborts at the deadline, retries stop, and one sanitized log records the actual attempt count on success and failure. [Timeout helper](server/src/platform/resilience.ts:13) · [OpenRouter adapter](reviewer-core/src/llm/openrouter.ts:59)

3. **High · T2/T10 · AC-28–30 — The trim algorithm cannot guarantee the input cap.** It can retain 50 arbitrarily long symbol entries and unbounded missing-context text after exhausting the planned trims. It also uses `DownstreamImpact.rank`, which is the maximum rank of a group’s callers, to decide which individual callers to remove. Carry caller ranks into the internal input, define a bounded fallback that preserves the title and intent sections, and assert the size of the final serialized messages with adversarial fixtures. [Blast mapping](server/src/modules/blast/map.ts:42)

4. **High · T8/T10/T12 · AC-1, AC-19 — Opening Overview can still invoke the Intent model.** T8 keeps mounting `IntentCard`, whose GET computes intent when it is absent. The planned brief-route test misses that page-level call. Give Overview a stored-only intent read, preserve explicit recompute, and test opening Overview with neither intent nor a brief before any user action. If the intended guarantee covers only the brief model, resolve that wording in the spec. [Intent route](server/src/modules/intent/routes.ts:19)

5. **Medium · T7/T12/T13 · AC-12–14 — The grouped viewer needs the full target, and the browser checks miss scrolling.** `SmartDiffGroup` owns its own `DiffViewer`. Passing it only `targetPath` can open the group while leaving a large target file collapsed. Pass the full target through both rendering branches. Test the transition when Smart Diff loads, and assert the exact `line` query parameter and target-row viewport position in both browser flows. [SmartDiffGroup](client/src/app/repos/[repoId]/pulls/[number]/_components/SmartDiffGroup/SmartDiffGroup.tsx:55)

6. **Medium · T3/T10 · AC-27 — The reference parser can select the wrong issue.** `parseReferences` groups matches by syntax, caps GitHub references at five, and combines issue and PR links. Iterating its output and falling back to `getPullRequest` can select a PR or miss the first resolvable issue in the description. Preserve source order and reference type for brief lookups, and test mixed syntax, an earlier PR link, and a resolvable issue after five misses. [Reference parser](server/src/modules/intent/references.ts:100)

7. **Medium · T3/T10 · AC-6, AC-31 — The proposed document error mapping misclassifies missing files.** The path guard wraps `realpath` failures, including `ENOENT`, in `ValidationError`. Use a typed cause or reason to distinguish a missing clone, a missing document, an unreadable document, and a guard refusal. Exercise those cases through the real guard. [Path guard](server/src/modules/project-context/path-guard.ts:118)

8. **Medium · T8/T12 · AC-37, AC-41 — A verdict row does not establish that its run completed.** The executor inserts the review before marking the run `done`. Select the newest completed run across agents, define how legacy reviews without run IDs are handled, and test a newer unfinished run above an older completed run. Give the reused banner a `brief` translation option, since it currently reads `prReview`. [Run executor](server/src/modules/reviews/run-executor.ts:327) · [VerdictBanner](client/src/app/repos/[repoId]/pulls/[number]/_components/VerdictBanner/VerdictBanner.tsx:27)

9. **Medium · T11–T13 · AC-19, AC-22 — The planned tests skip the cache lifecycle.** A seeded first render and a mocked mutation call do not prove that Refresh persists a replacement, updates the displayed timestamp, or survives reload without another POST. Use a deterministic provider fixture to exercise Refresh through the real hook and route, then assert the new timestamp and zero generation requests on reload.

10. **Low · T4/T5/T9/T10 · Execution DAG — Seeded acceptance checks can run before the fixture exists.** T4’s curl check and T9’s manual deep-link check both require T5, but neither task depends on it. T10 also collects T5’s report without that dependency. Add the missing edges or move the seeded checks and report collection to the final join so the implementation tasks can still run in parallel.

**Verdict** — rework
## How the findings were handled

| # | Handling |
|---|---|
| 1 | Accepted limit. `stale` is computed on every read from the stored `pull_requests.head_sha`; re-syncing the PR updates it and the card shows the stale note. A live head watcher is out of scope. |
| 2 | Accepted limit. One call, `maxRetries: 0`, 60 s `withTimeout` → 504. Provider-side cancellation needs an adapter change in reviewer-core; `attempts` is logged as reported by the adapter. |
| 3 | Fixed. Trim order issue_cap → specs → callers → symbols → ranges → files, then a bounded text fallback (`shrinkLargestText`); binary search (`fewestRemovals`) keeps it fast. Adversarial fixtures assert the final serialized size. |
| 4 | Accepted limit. `IntentCard` is the existing L03 behaviour; the brief itself never calls a model on read (AC-1/AC-19, tested). |
| 5 | Already handled. The full `DiffTarget` is passed through both DiffTab branches and `SmartDiffGroup`; the deep-link test asserts the line scroll. |
| 6 | Fixed. `parseIssueRefsInOrder` keeps source order, issues only, and only the PR's own repo. |
| 7 | Accepted limit. Unreadable docs are reported as one `missing_context` reason; finer cause mapping is not needed by the spec. |
| 8 | Accepted limit. The banner uses the latest completed review as the existing VerdictBanner does. |
| 9 | Fixed. `brief.it.test.ts` covers generate → read (no call), refresh replacing the row, stale on head change, failed generation keeping the old brief. |
| 10 | Already handled. run-plan executed T5 before the seeded checks. |
