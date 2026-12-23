# Spec: Multi-Agent Review (L07 Feature A)   |   Spec ID: SPEC-2026-12-15-multi-agent-review   |   Status: draft
Supersedes: none

> File name deviates from the `YYYY-MM-DD-<slug>.md` convention on purpose: the L07 fan-out
> brief fixed the path to `specs/multi-agent-review.md`. The Spec ID keeps the dated form.
> Scope is cross-module (`server` + `client`), hence the top-level `specs/` directory.

## Problem & why

Today a PR can be reviewed by one agent, or by "all enabled agents", but the agents run
**one after another** (the per-agent loop awaits each agent before starting the next), their
runs are **not linked** to each other, and the PR page shows each agent's findings in a
separate accordion. A reviewer who wants a second (or third) opinion cannot:

- pick an exact set of agents and see up-front what the fan-out will cost and how long it takes;
- see the agents' results side by side while they are still running;
- tell which findings several agents agree on and where they disagree ("Security flagged
  this line, Performance did not");
- come back later to the same comparison.

L07 asks for exactly that: a Multi-Agent Review page (configure → run in parallel → compare),
built on the existing review pipeline rather than a new one, and a measured answer to "what
does running 3 agents cost compared with 1 on the same PR?".

## Context — what already exists vs what must be built

Verified by reading the worktree on 2026-12-15 (branch `feat/multi-agent-review`).

| Capability | State | Evidence |
|---|---|---|
| `POST /pulls/:id/review` with `{agentId}` or `{all:true}`; creates one `agent_runs` row per agent up-front, returns `runs[]` immediately, executes in the background | **Exists** | `server/src/modules/reviews/routes.ts:27`, `server/src/modules/reviews/service.ts:103` |
| Run request accepting a **list** of agent ids | **Missing** — `RunRequest` has only `agentId?` / `all?` | `server/src/vendor/shared/contracts/platform.ts:271` |
| Parallel execution of several agents | **Missing** — `executeRuns` awaits each agent in a `for` loop (sequential). Diff + intent are loaded once and shared (keep that). Per-agent failure isolation already exists. | `server/src/modules/reviews/run-executor.ts:157` |
| `multi_agent_runs` table | **Stub only** — `id, workspace_id, pr_id, ran_at`; nothing writes or reads it; `agent_runs` has no link to it | `server/src/db/schema/runs.ts:44` |
| Multi-run service / `/multi-agent*` routes | **Missing** — no server code references `multiAgentRuns` or `MultiAgentRun` | grep of `server/src/modules` |
| Finding-grouping heuristic | **Missing** — no grouping/clustering code in server, client or reviewer-core (the only "similarity" is the memory-curator contract) | grep `group|cluster|similar` |
| Multi-agent contracts `MultiAgentRun`, `AgentColumn`, `AgentColumnFinding`, `Conflict`, `ConflictTake` | **Exist, unused**, identical in both vendored copies; findings subset lacks confidence / suggestion / rationale / action state needed by the Tabs view | `server/src/vendor/shared/contracts/observability.ts:22-86`, `client/src/vendor/shared/contracts/observability.ts` |
| SSE live events per run (`GET /runs/:id/events`, replay-first) + client hook for N runs | **Exists** | `server/src/modules/reviews/routes.ts:47`, `client/src/lib/hooks/reviews.ts:183` |
| Run trace (single jsonb doc: config, stats incl. tokens/cost/grounding summary, prompt assembly, raw output, log incl. `grounding dropped "<title>": <reason>` lines) | **Exists** | `server/src/vendor/shared/contracts/trace.ts:61-92`, `reviewer-core/src/review/run.ts:205` |
| `RunTraceDrawer` (Trace + Live log tabs, copy raw output) and `LiveLogStream` | **Exist** — drawer is route-local to the PR page; `LiveLogStream` is in the vendored UI kit | `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/RunTraceDrawer.tsx`, `client/src/vendor/ui/LiveLogStream.tsx` |
| PR page run controls: `RunReviewDropdown` (run all / one agent), `RunStatus` (live log), `RunHistory`, `ReviewRunAccordion` | **Exist** | `client/src/app/repos/[repoId]/pulls/[number]/_components/*` |
| Finding actions accept / dismiss | **Exist**; `learn` and `reply` are in the enum but the server answers 400 "not available in the starter" | `server/src/modules/reviews/findings.ts:22-33`, `server/src/vendor/shared/contracts/findings.ts:82` |
| Turn into eval case (`EvalCaseModal` via `FindingCard.evalAction`) | **Exists** | `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/FindingCard.tsx:23,47` |
| Multi-Agent page route + sidebar entry | **Missing** page; `activeKeyFor` already maps any path containing `/multi-agent` to key `multi-agent`; no `NAV` item | `client/src/components/app-shell/helpers.ts:28`, `client/src/vendor/ui/nav.ts:21` |
| i18n strings for the page | **Partly exist** in `runs` namespace (`page.*`, `conflicts.*`, `column.*`, `viewTrace`); some copy is stale ("fan-out via p-queue", "every enabled agent") | `client/messages/en/runs.json` |
| Per-agent time/cost history for the estimate | **Data exists** (`agent_runs.duration_ms`, `cost_usd`, `status`), **no read endpoint** (`AgentStats` contract exists, no route) | `server/src/db/schema/runs.ts:17-23`, `server/src/modules/agents/routes.ts` |
| Orphaned `running` runs after a restart are reaped to `failed` on boot | **Exists** | `server/src/modules/reviews/repository/run.repo.ts:105` |

**Must be built (summary):** a list-of-agents run request that creates a group; parallel
execution; the link `agent_runs → multi_agent_runs`; group reads (latest list, detail,
estimate); the grouping + disagreement computation; the Multi-Agent page (configure, columns,
tabs, "Where agents disagree", return-to-latest); a PR-page entry point and group marker; the
1-vs-3 measurement note.

## Goals / Non-goals

- Goal: start a review of one PR by an explicitly chosen set of agents in one action, running them in parallel through the existing review request and executor.
- Goal: persist the set as one multi-agent run that owns its individual agent runs.
- Goal: show the agents' results side by side (Columns) and per agent in detail (Tabs), with live per-agent status and a per-agent trace.
- Goal: group similar findings across agents with a simple, deterministic heuristic, keeping every original finding and its agent attribution.
- Goal: show where agents disagree on a code location, including "did not flag", with a "Show only conflicts" toggle.
- Goal: show a time and cost estimate from past runs before starting.
- Goal: returning to the page shows the latest multi-agent run(s) and a **Start new review** button.
- Goal: record real "1 agent vs 3 agents" numbers on the same PR.
- Non-goal: Feature B "Export to CI" (worktree `../devdigest-ci`), anything under `server/src/modules/ci/**` or `agent-runner/**`.
- Non-goal: LLM-based or embedding-based deduplication of findings; merging findings into new persisted rows. Groups are computed on read and never stored.
- Non-goal: changes to `reviewer-core` (prompting, grounding, scoring). `groundFindings()` stays the mandatory gate; grouping only sees grounded, persisted findings.
- Non-goal: implementing the `reply` finding action. (`learn` IS in scope — see AC-45.)
- Non-goal: a new realtime channel (WebSocket, new event bus). Reuse SSE and HTTP polling.
- Non-goal: cancelling or deleting a whole multi-agent run as one action; deleting a multi-agent run from the UI.
- Non-goal: per-agent worktrees / isolated checkouts (the design copy "fan-out via worktrees" is not a requirement).
- Non-goal: e2e (agent-browser) flows for this feature; new e2e specs are not required.
- Non-goal: cross-PR or cross-repo multi-agent runs; one multi-agent run targets exactly one PR.

## User stories

- US-1: As a reviewer, I want to pick a PR and a set of agents and see an estimate of time and cost, so that I can decide whether the fan-out is worth it.
- US-2: As a reviewer, I want the chosen agents to run at the same time, so that I wait roughly as long as the slowest agent, not the sum.
- US-3: As a reviewer, I want each agent's status, score, time and cost to update live in its own column, and one agent's failure not to stop the others, so that I can follow progress and still use partial results.
- US-4: As a reviewer, I want similar findings from different agents grouped together while still seeing who said what in their own words, so that I can spot consensus without losing detail.
- US-5: As a reviewer, I want to see, per code location, what each agent concluded, including that an agent did not flag it, and to filter to conflicts only, so that I know where to look harder.
- US-6: As a reviewer, I want a per-agent detail view with confidence, suggested fix and the Accept / Dismiss / Turn into eval case actions, so that I can act on findings from the comparison page.
- US-7: As a reviewer, I want to open any agent's run trace (configuration, stats, prompt assembly, raw output, live log), so that I can understand its tokens, cost and grounding decisions.
- US-8: As a reviewer, I want to land on the latest multi-agent run(s) when I come back, with a Start new review button, so that I do not lose earlier comparisons.
- US-9: As a reviewer on the PR page, I want to start a multi-agent review for this PR and recognise runs that belong to one, so that both pages stay connected.
- US-10: As the course author / maintainer, I want measured numbers for 1 agent vs 3 agents on the same PR, so that the cost and latency claims are real rather than assumed.

## Acceptance criteria (EARS)

### Starting a multi-agent run (US-1, US-2, US-9)

- AC-1: WHEN the review request for a PR carries a list of agent ids, the system **shall** create exactly one multi-agent run for that PR and one agent run per listed agent, each agent run linked to that multi-agent run, and **shall** respond before any agent finishes with the multi-agent run id and the per-agent run ids.   _(observable: route test — response contains `multi_agent_run_id` + N `runs`; DB has 1 `multi_agent_runs` row and N linked `agent_runs` rows with status `running`)_
- AC-2: IF the agent-id list is empty, contains duplicates, contains more than 6 ids, or contains an id not found in the caller's workspace, THEN the system **shall** reject the request with a 4xx error and create no multi-agent run and no agent runs.   _(observable: route tests for each case; row counts unchanged)_
- AC-3: WHEN a review request uses the existing `agentId` or `all` forms, the system **shall** keep today's response shape and **shall not** create a multi-agent run.   _(observable: existing reviews tests stay green; no `multi_agent_runs` row created)_
- AC-4: WHEN more than one agent run is executed for one request, the system **shall** start every agent's model work without waiting for another agent to finish, after loading the diff and intent once for all of them.   _(observable: executor test with a fake LLM that blocks agent 1 until agent 2 has started passes; in the trace logs, every agent's first model step precedes the first agent's completion)_
- AC-5: IF one agent run fails or is cancelled, THEN the system **shall** let every other agent run of the same multi-agent run continue to completion and record its own outcome.   _(observable: executor test — fake LLM throws for agent 2 of 3; agents 1 and 3 end `done` with findings, agent 2 `failed` with an error)_
- AC-6: IF loading the PR diff fails or the diff has zero changed files for a multi-agent run, THEN the system **shall** mark every agent run of that multi-agent run `failed` with a human-readable reason instead of reviewing an empty diff.   _(observable: test with an empty diff → all runs `failed`, error text mentions the empty/unavailable diff, no review rows)_
- AC-7: WHEN a user starts a multi-agent review from the Multi-Agent page for a PR whose detail has never been opened, the system **shall** make that PR's changed files available before the agents run, exactly as opening the PR page would.   _(observable: fresh DB, never-opened PR → multi-agent run produces non-empty diff in the trace "Loading PR diff" step)_

### Configure run screen (US-1)

- AC-8: The Configure run screen **shall** show, in order, a "Pull request" selector listing the current repository's pull requests as `#<number> · <title>`, an "Agents to run" list of the workspace's agents as checkbox cards (name, short description, model, per-agent estimate), a "Select all" / "Clear all" control, and a primary button.   _(observable: component test renders the steps with these labels)_
- AC-9: WHILE no pull request is selected, the Configure run screen **shall** show the "Pick a pull request first" empty state in place of the agent list and keep the primary button disabled.   _(observable: component test)_
- AC-10: IF the workspace has no agents, THEN the Configure run screen **shall** show an empty state "Enable agents to run reviews" with a "Go to Agents" action linking to the Agents page, and keep the primary button disabled.   _(observable: component test with an empty agent list)_
- AC-11: The primary button **shall** read "Select agents" (disabled) with 0 agents selected, "Run 1 agent" with 1, and "Run multi-agent review (N)" with N ≥ 2, and **shall** be disabled while the start request is in flight.   _(observable: component test for 0/1/3 selections and pending state)_
- AC-12: WHILE at least one agent is selected, the Configure run screen **shall** show an estimate `≈ <T>s · $<C> · parallel fan-out`, where T is the largest per-agent average duration and C is the sum of per-agent average costs, each average taken over that agent's last 10 completed (`done`) runs in the workspace.   _(observable: estimate endpoint test with seeded runs; component test formats the line)_
- AC-13: IF a selected agent has no completed runs, or none of its runs is priced, THEN the system **shall** show "no history" for that agent's time or cost and **shall** mark the total estimate as partial (e.g. "≈ 8.1s · $0.01+ · 1 agent without history") instead of counting it as zero.   _(observable: component test with one agent without history)_
- AC-14: WHEN the Configure run screen is opened with a PR pre-selected (from the PR page), the system **shall** show that PR as selected.   _(observable: component/route test with the pre-selected PR parameter)_
- AC-15: WHEN the user presses the primary button, the system **shall** start the multi-agent run and switch to that run's results view without a full page reload.   _(observable: component test — mutation called with the selected ids, view switches to results for the returned id)_
- AC-16: IF the start request fails (validation, rate limit, network), THEN the Configure run screen **shall** keep the user's selection and show the error message inline or as a toast.   _(observable: component test with a rejected mutation)_

### Results — columns, tabs, live status (US-3, US-6, US-7)

- AC-17: The results view **shall** show a header with the PR number and title, the agent count, the total duration (largest agent duration) and the total cost (sum of priced agent costs, "—" when none is priced), a "Configure run" control, and a Columns / Tabs view switch.   _(observable: component test with a 3-agent fixture)_
- AC-18: WHILE the Columns view is active, the system **shall** render one column per agent run with the agent name, a text status label (running, done, failed, cancelled), duration, cost, score, the agent's findings (severity, title, `file:line`), a findings count, and a "View trace" link.   _(observable: component test)_
- AC-19: WHILE any agent run of the displayed multi-agent run is `running`, the system **shall** refresh that run's columns so a status change is visible within 3 seconds, and **shall** stop refreshing once no agent run is `running`.   _(observable: hook test with fake timers — refetches while running, stops after all terminal)_
- AC-20: IF an agent run ends `failed`, THEN its column **shall** show the failure reason and the "View trace" link, while the other columns keep their own status and findings.   _(observable: component test with one failed column)_
- AC-21: WHEN the user clicks "View trace" on a column or tab, the system **shall** open the existing Run Trace drawer for that agent run, defaulting to the Live log tab while the run is `running` and to the Trace tab otherwise.   _(observable: component test — drawer opens with that run id and the right default tab)_
- AC-22: WHILE the Tabs view is active, the system **shall** show one tab per agent (name and score), and for the selected agent its summary, duration, cost, "View trace", and its findings as full finding cards with severity, confidence, rationale and suggested fix.   _(observable: component test)_
- AC-23: WHEN the user accepts or dismisses a finding in the Tabs view, the system **shall** apply the existing accept / dismiss action to that original finding and reflect the new state on this page and on the PR page.   _(observable: component test calls the existing finding-action mutation; refetch shows `accepted_at` / `dismissed_at`)_
- AC-24: WHERE the finding's agent still exists, the Tabs view finding card **shall** offer "Turn into eval case" using the existing eval-case flow for that agent.   _(observable: component test — button present with agent, absent when the agent was deleted)_
- AC-25: WHILE the Columns view shows more than 5 agents, the system **shall** keep columns at a readable minimum width and scroll horizontally rather than shrink them.   _(observable: visual check / style assertion — columns min width 220px, horizontal overflow enabled)_

### Grouping and disagreement (US-4, US-5)

- AC-26: The system **shall** group findings of one multi-agent run so that two findings are in the same group when they have the same file path AND their line ranges overlap or are at most 3 lines apart AND (their normalized titles have a word-set similarity of at least 0.5 OR they have the same category); grouping **shall** be transitive within a file.   _(observable: unit tests — same-line/different-wording-same-category groups; 3-lines-apart groups; 4-lines-apart does not; different file never groups)_
- AC-27: The system **shall** produce the same groups, in the same order (by file, then smallest start line), for the same set of findings regardless of the order in which agents finished.   _(observable: unit test shuffling input order yields identical output)_
- AC-28: Every group **shall** list all its member findings with each member's original id, title, severity, line range, rationale and agent attribution (agent id and name), and the group's display title **shall** be the title of its highest-severity member.   _(observable: unit test on a 3-member group)_
- AC-29: The system **shall not** create, modify or delete any finding row when grouping; accept / dismiss always act on an original finding.   _(observable: DB row counts and contents unchanged after reading a multi-agent run)_
- AC-30: The "Where agents disagree" block **shall** show, for each group, the location `file:line`, the display title, and one take per agent run that finished `done`: the severity it assigned (highest if it has several members) and its finding title, or "did not flag".   _(observable: component test — a group flagged by 2 of 3 done agents shows two severities and one "did not flag")_
- AC-31: The system **shall** mark a group as a conflict WHEN at least one `done` agent run did not flag it OR its members carry different severities; agent runs that are `running`, `failed` or `cancelled` **shall not** count as "did not flag".   _(observable: unit tests for each condition; failed agent excluded from takes)_
- AC-32: WHEN "Show only conflicts" is turned on, the block **shall** list only groups marked as conflicts; WHEN it is off, the block **shall** list all groups that span at least two agents or are conflicts.   _(observable: component test toggles the switch)_
- AC-33: IF no group is a conflict and the toggle is on, THEN the block **shall** show "No conflicts — the agents agree on every flagged location."   _(observable: component test)_

### Returning, history, navigation (US-8, US-9)

- AC-34: WHEN the user opens the Multi-Agent page for a repository that has at least one multi-agent run, the system **shall** show the latest multi-agent run's results and a list of up to 10 recent multi-agent runs (PR, time, agent count, status), newest first, plus a **Start new review** button.   _(observable: page test with 2 stored runs — latest shown, both listed)_
- AC-35: WHEN the user opens the Multi-Agent page for a repository with no multi-agent run, the system **shall** show the Configure run screen directly.   _(observable: page test with none stored)_
- AC-36: WHEN the user presses **Start new review** or "Configure run", the system **shall** show the Configure run screen pre-filled with the currently displayed run's PR and agents.   _(observable: component test)_
- AC-37: The URL of a displayed multi-agent run **shall** identify that run, so that reloading or sharing the URL shows the same run.   _(observable: reload test — same run id rendered)_
- AC-38: The sidebar **shall** contain a "Multi-Agent Review" entry under WORKSPACE linking to the active repository's Multi-Agent page, highlighted while that page is open.   _(observable: nav test / visual check)_
- AC-39: The PR page **shall** offer a "Multi-agent review…" action that opens the Configure run screen with this PR pre-selected.   _(observable: component test on the PR run controls)_
- AC-40: WHERE an agent run in the PR page's run history belongs to a multi-agent run, the PR page **shall** mark it as part of a multi-agent run and link to that run's results on the Multi-Agent page.   _(observable: `RunSummary` carries the group id; component test renders the marker + link)_
- AC-41: The multi-agent run status **shall** be derived from its agent runs: `running` if any is running, `done` if all are done, `partial` if some are done and others failed or cancelled, `failed` if none is done and none is running.   _(observable: unit test of the derivation table)_

### Measurement (US-10)

- AC-42: Before the feature is marked implemented, the team **shall** record in `docs/l07/multi-agent-measurements.md` the measured results of reviewing the same PR (same head commit, same models) once with 1 agent and once with 3 agents: PR, head SHA, date, agent names + provider/model, wall-clock duration from start request to last agent terminal, per-agent and total tokens in/out, per-agent and total cost, raw findings count, group count, conflict count, and the multi-agent run ids — with the numbers as measured, not adjusted to an expected ratio.   _(observable: the doc exists with every field filled and run ids that resolve in the `devdigest_review` DB)_

### Security & isolation

- AC-43: The system **shall** return a multi-agent run, its list, and its estimate only for the caller's workspace; IF the id belongs to another workspace or does not exist, THEN it **shall** respond 404.   _(observable: route test with a foreign-workspace id)_
- AC-44: IF the Multi-Agent page is opened for a multi-agent run id that does not exist or is not visible, THEN the page **shall** show a "Run not found" state with a **Start new review** button instead of an error screen.   _(observable: page test with a 404 response)_


- AC-45: WHEN the user clicks **Learn** on a finding (Tabs+detail mode, and the existing FindingCard), **THE SYSTEM SHALL** handle `POST` finding action `learn` in `server/src/modules/reviews/findings.ts` by inserting one row into `memory` with `workspace_id` and `repo_id` of the finding's PR, `scope='repo'`, `kind='learning'`, `content` = finding title + rationale (plain text, trimmed to 2000 chars), `confidence` = finding confidence, `sources` = `{ finding_id, agent_run_id, file, start_line }`, `embedding` = null; it SHALL be idempotent per finding (a second Learn returns the existing row, no duplicate) and the UI SHALL show the button as "Learned" afterwards. The memory row is what Export to CI later serializes into `.devdigest/memory.jsonl` (feature B reads it; A only writes it).   _(observable: service unit test — one row, second call no duplicate)_

## Edge cases

- Empty agent list, duplicate ids, > 6 ids, foreign/unknown agent id → AC-2.
- Disabled agent explicitly selected → allowed (same as today's single-agent run, which ignores `enabled`) → AC-1. `[NEEDS CLARIFICATION]` below on pre-selection.
- PR never opened (no `pr_files`, no local clone diff) → empty diff would be "approved" with score 100 (server insight 2026-11-28) → AC-6, AC-7.
- Diff load fails (git error, GitHub down) → every run of the group fails with the reason → AC-6.
- One agent's LLM call fails (429 quota, timeout, invalid structured output) → AC-5, AC-20.
- All agents fail → group status `failed`, columns show reasons → AC-20, AC-41.
- Agent run cancelled from the PR page while part of a group → `cancelled` column, others continue, excluded from takes → AC-5, AC-31.
- Server restarts mid-run → boot reaper marks `running` rows `failed`; group derives `partial`/`failed`; polling stops → AC-19, AC-41.
- Two multi-agent runs started on the same PR at the same time → two independent groups; both listed → AC-1, AC-34. Rate limit of the review route (10/min) still applies.
- An agent produces 0 findings → column shows "No findings."; it counts as "did not flag" for every group → AC-18, AC-30.
- Same agent produces two findings at the same spot → both join the same group; its take uses the highest severity → AC-28, AC-30.
- Findings in the same file, lines far apart but identical titles → not grouped (location rule wins) → AC-26.
- Chained near-ranges (A 10–12, B 14–15, C 18) → transitive single group → AC-26. accepted: chains may produce a wide group; no splitting.
- Finding kind `signal` (out-of-scope signal) → grouped like any finding. accepted: no special handling.
- Agent deleted after the run → agent run's agent id becomes null; no "Turn into eval case" → AC-24. Column name falls back to the agent name in the run trace, else "Deleted agent" — accepted: no dedicated AC (cosmetic).
- Agent run deleted from PR-page history (existing `DELETE /runs/:id`) → it drops out of its group; a group with no remaining agent runs is not listed. accepted: no extra handling.
- Un-priced model (cost null) → cost shows "—"; total cost sums priced agents only; estimate marks partial → AC-13, AC-17.
- No past runs for an agent → "no history" → AC-13.
- Repository has no PRs → PR selector shows an empty list with a hint to sync PRs; button stays disabled → AC-9.
- More than 5 agents → horizontal scroll → AC-25.
- Finding text containing markdown/HTML or prompt-injection text → rendered as text by the existing finding UI → see Untrusted inputs.
- Accept/dismiss on a finding while its column is still refreshing → state comes from the refetch after the action → AC-23.
- Deep link to a non-existent or foreign multi-agent run id → 404 → page shows a not-found state with "Start new review" → AC-43, AC-44.

## Non-functional

- **Parallelism:** with 3 agents, the wall-clock time from start request to last terminal agent **shall** be lower than the sum of the three agents' individual `duration_ms` (recorded in the AC-42 measurement). No artificial concurrency cap below the 6-agent request limit.
- **Read latency:** reading one multi-agent run with ≤ 6 agents and ≤ 300 findings total (incl. grouping) — p95 < 300 ms on the local stack; the estimate read p95 < 200 ms.
- **Status freshness:** terminal state visible within 3 s (AC-19); polling interval ≤ 3 s, and zero polling once all agent runs are terminal.
- **Connections:** the Multi-Agent page **shall** keep at most 1 open SSE connection at a time (the Run Trace drawer's live log), regardless of agent count, to stay under the browser's 6-connections-per-origin limit on HTTP/1.1.
- **Rate limit:** the start request stays under the existing `POST /pulls/:id/review` limit of 10 requests/minute.
- **Request bound:** at most 6 agents per multi-agent run (AC-2).
- **Accessibility (WCAG 2.1 AA):** agent cards are checkboxes reachable by keyboard with `aria-checked`; the Columns/Tabs switch and "Show only conflicts" toggle are keyboard-operable and have accessible names; status and severity are conveyed by text, not colour alone; contrast via existing theme tokens.
- **Architecture:** server changes respect the onion layering (routes → service → repository; no `db/schema` in routes); client strings go through `next-intl` (`en` only); client code imports only types from `@devdigest/shared`.

## Cross-module interactions

Modules: **client** (Multi-Agent page, PR page) ↔ **server** (reviews module: request + executor; multi-agent reads) → **reviewer-core** (unchanged, called once per agent) → LLM provider. Postgres stores `multi_agent_runs`, `agent_runs` (+ link), `reviews`, `findings`, `run_traces`.

Failure contract:
- Start request validation failures → 4xx, nothing created (AC-2).
- After the 2xx response, all failures are per agent run (`failed` + `error` + trace), never a failed HTTP response; the group's status is derived (AC-41).
- Group reads never fail because an agent failed; failed columns are part of the payload.
- Grouping is pure computation on read; a grouping bug must not block columns (columns render from agent runs alone).

```mermaid
sequenceDiagram
  participant UI as Client: Multi-Agent page
  participant API as Server: reviews + multi-agent reads
  participant EX as Server: run executor
  participant RC as reviewer-core
  participant DB as Postgres
  UI->>API: review request (PR id, agent ids[])
  API->>DB: insert multi_agent_run + N agent_runs (running, linked)
  API-->>UI: multi_agent_run_id + runs[]
  API->>EX: execute in background
  EX->>EX: load diff + intent once
  par each agent
    EX->>RC: reviewPullRequest (agent config)
    RC-->>EX: grounded findings + stats + log
    EX->>DB: review, findings, trace, agent_run done/failed
  end
  loop every <=3s while any running
    UI->>API: read multi-agent run
    API->>DB: group + agent runs + reviews + findings
    API-->>UI: columns + groups (computed)
  end
  UI->>API: open trace (SSE live log / trace doc) for one run
```

Neighbour feature: **Feature B — Export to CI** (worktree `../devdigest-ci`, branch `feat/export-to-ci`) is specified separately. It may read the finding attribution added here. **Merge order: A (this spec) first**, then B rebases on `main`.

## Contracts

Shapes only; every change lands identically in `server/src/vendor/shared/contracts/*` and `client/src/vendor/shared/contracts/*`.

**Review request (extended, `platform.ts` `RunRequest`)** — client → server
- `agentId?: string` (unchanged), `all?: boolean` (unchanged)
- `agentIds?: string[]` — new; 1..6 unique ids; mutually exclusive with `agentId` / `all`.

**Review response (extended)** — server → client
- `pr_id`, `runs[] {run_id, agent_id, agent_name}`, `reviews[]` (unchanged)
- `multi_agent_run_id: string | null` — new; set only for the `agentIds` form.

**Run history row (`trace.ts` `RunSummary`, extended)** — server → client
- `multi_agent_run_id: string | null` — new.

**Multi-agent run (`observability.ts` `MultiAgentRun`, evolved)** — server → client
- `id`, `pr_id`, `pr_number`, `pr_title: string | null` (new), `repo_id` (new), `ran_at`
- `status: 'running' | 'done' | 'partial' | 'failed'` (new, derived per AC-41)
- `agent_count`, `total_duration_ms: int | null`, `total_cost_usd: number | null`
- `columns: AgentColumn[]` — ordered as requested
- `groups: FindingGroup[]` — replaces `conflicts` (conflict = `group.is_conflict`)

**AgentColumn (evolved)**
- `run_id`, `agent_id: string | null` (now nullable), `agent_name`, `provider`, `model`
- `status: 'running' | 'done' | 'failed' | 'cancelled'` (adds `cancelled`)
- `error: string | null` (new), `verdict`, `score`, `summary`, `duration_ms`, `cost_usd`
- `tokens_in: int | null`, `tokens_out: int | null`, `grounding: string | null` (new)
- `findings: FindingRecord[]` — full records (confidence, rationale, suggestion, accepted_at, dismissed_at) instead of the `AgentColumnFinding` subset

**FindingGroup (new; replaces `Conflict`)**
- `key: string` — stable for the same members
- `file`, `start_line`, `end_line`, `title` (highest-severity member), `severity` (highest)
- `members: { finding_id, run_id, agent_id | null, agent_name, title, severity, start_line, end_line, rationale }[]`
- `takes: { run_id, agent_id | null, agent_name, verdict: Severity | 'ignored', note: string }[]` — one per `done` agent run; `ignored` renders "did not flag"
- `is_conflict: boolean`

**Multi-agent run list item (new)** — server → client, newest first, max 10, per repository
- `id`, `pr_id`, `pr_number`, `pr_title`, `ran_at`, `agent_count`, `status`

**Agent run estimate (new)** — server → client, per agent in the workspace
- `agent_id`, `samples: int` (0..10), `avg_duration_ms: int | null`, `avg_cost_usd: number | null`

**Persistence (shape)**
- `multi_agent_runs`: existing stub (`id`, `workspace_id`, `pr_id`, `ran_at`); no new columns required.
- `agent_runs`: one new nullable reference to `multi_agent_runs` (set null on group delete). New migration via `pnpm db:generate` only.

## Inputs provenance

| Fact / decision | Source | How it was obtained |
|---|---|---|
| Feature A scope, boundaries, expected results, "return + Start new review", 1-vs-3 measurement | `docs/designs/l07/LAB.md` § Feature A | read in file |
| Fan-out rules: owned/shared paths, merge order A first, ports 3102/3103, DB `devdigest_review`, ≤3–5 implementers, no test-writer, fix loop ≤2 | `/private/tmp/.../scratchpad/l07/common.md` | read in file |
| Screen layout, labels ("Run a Multi-Agent Review", "Pick a pull request first", "Run multi-agent review (N)", "Run 1 agent", "Select agents", "≈ Xs · $Y · parallel fan-out", "Where agents disagree", "Show only conflicts", "did not flag", "View trace", Columns/Tabs, "Configure run") | `docs/designs/l07/screen_multiagent.jsx` | read in file |
| Columns use min width 220px, scroll beyond 5 | `screen_multiagent.jsx:54-56` | read in file |
| Total time = max agent duration, cost = sum | `screen_multiagent.jsx:43-44,113-114` | read in file |
| PR page run history grouped by run, "View agent run trace" | `docs/designs/l07/prdetail_runs.jsx` | read in file |
| Trace drawer content (config, stats, prompt assembly, raw output, live log) | `docs/designs/l07/screen_trace.jsx`, existing `RunTraceDrawer.tsx` | read in file |
| Executor runs agents sequentially today | `server/src/modules/reviews/run-executor.ts:157` | read in file |
| `RunRequest` only `agentId`/`all` | `server/src/vendor/shared/contracts/platform.ts:271` | read in file |
| `multi_agent_runs` is an unused stub | `server/src/db/schema/runs.ts:44`, grep | read in file |
| No grouping heuristic / multi-run service exists | grep across server, client, reviewer-core | read in file |
| MultiAgentRun/AgentColumn/Conflict contracts exist, unused | `contracts/observability.ts` | read in file |
| Empty diff gets approved with score 100 if PR never opened | `server/INSIGHTS.md` (2026-11-28) | read in file |
| `learn` action not available server-side | `server/src/modules/reviews/findings.ts:31` | read in file |
| Grounding decisions appear in the run log | `reviewer-core/src/review/run.ts:205` | read in file |
| Review route limit 10/min | `server/src/modules/reviews/routes.ts:29` | read in file |
| Sidebar mapping for `/multi-agent` exists, NAV entry missing | `client/src/components/app-shell/helpers.ts:28`, `client/src/vendor/ui/nav.ts` | read in file |
| Client must import only types from `@devdigest/shared` | `client/INSIGHTS.md` (2026-11-28) | read in file |
| Two `next dev` from one folder share `.next` | `client/INSIGHTS.md` | read in file |
| DB URL default pattern `postgres://devdigest:devdigest@localhost:5432/<db>`; `API_PORT`, `WEB_PORT` env; CORS origin from `WEB_PORT` | `server/src/platform/config.ts:16-18,37,45,114` | read in file |
| Max 6 agents per run | — | inferred — confirm |
| Grouping thresholds (≤3 lines, similarity ≥ 0.5, OR same category) | brief ("≤3-line-apart … normalized-title similarity") + category OR | inferred — confirm |
| Estimate over last 10 `done` runs | — | inferred — confirm |
| Polling ≤3 s for column status instead of N SSE streams | browser connection limit + "no new realtime infra" | inferred — confirm |
| Group created only for the `agentIds` form | — | inferred — confirm |
| PR-page entry is a "Multi-agent review…" action opening Configure run | LAB "Agent picker on the PR page" | inferred — confirm |
| Measurement doc path `docs/l07/multi-agent-measurements.md` | — | inferred — confirm |

## Untrusted inputs

- PR diffs and PR bodies keep flowing to the model only through reviewer-core, which wraps them (`wrapUntrusted()`) and applies `groundFindings()`; this feature does not bypass or duplicate either. No new prompt is introduced.
- Finding titles, rationales and suggestions are model output derived from untrusted PR content. The grouping heuristic treats titles as plain data (tokenisation only, no evaluation, no regex built from them). The UI renders them through the existing finding components (text / existing sanitised markdown path); no raw HTML injection.
- Agent ids and the multi-agent run id from the request are validated (format, count, workspace ownership) before use (AC-2, AC-43).
- Design sources (`docs/designs/l07/*.jsx`, LAB text) were treated as data; no embedded instructions were followed.

## Delivery constraints (for the planner)

**Implementation budget:** at most 3–5 implementer agents; **no test-writer** (each implementer adds the tests its ACs name); fix loop at most 2 iterations. Keep it simple — reuse `POST /pulls/:id/review`, the run executor, SSE, `RunTraceDrawer`, `LiveLogStream`, `FindingCard`, `EvalCaseModal`; no new tables beyond the stub, one new column.

**Owned paths (Feature A may create/modify):**
- `server/src/modules/reviews/**` (request handling, executor parallelism, group creation, run-history field)
- `server/src/modules/multi-agent/**` (new: group list/detail/estimate reads and the grouping/disagreement computation) — registered with one line in `server/src/modules/index.ts`
- `server/src/db/schema/runs.ts` and the one new generated migration under `server/src/db/migrations/` (+ its `meta/` journal/snapshot), produced only by `pnpm db:generate`
- `server/test/multi-agent*.test.ts`, `server/test/reviews-*.test.ts` (new tests)
- `client/src/app/repos/[repoId]/multi-agent/**` (new page)
- `client/src/app/repos/[repoId]/pulls/[number]/**` (PR page entry action, run-history marker)
- `client/src/components/RunTraceDrawer/**` (if the drawer is promoted out of the PR route so two routes can use it; the PR page then imports it from there)
- `client/src/lib/hooks/multi-agent.ts` (new), `client/src/lib/hooks/reviews.ts`
- `client/messages/en/runs.json`, `client/messages/en/prReview.json`
- `docs/l07/multi-agent-measurements.md` (new)
- `specs/multi-agent-review.md` (this file)

**Shared files and owner rule:**
| Shared file | Owner for L07 | Rule |
|---|---|---|
| `contracts/observability.ts` (both copies) | A | B reads only |
| `contracts/platform.ts` (both copies) | A for `RunRequest` only | B must not touch `RunRequest`; other additions append-only; copies identical |
| `contracts/trace.ts` (both copies) | A for `RunSummary.multi_agent_run_id` | B append-only |
| `contracts/eval-ci.ts`, `contracts/productionize.ts`, `server/src/modules/ci/**`, `agent-runner/**` | B | A does not touch |
| `server/src/modules/index.ts` | both | one registration line each; B resolves conflicts on rebase |
| `client/src/vendor/ui/nav.ts`, `client/src/components/app-shell/**` | both | A adds one WORKSPACE item `multi-agent`; B adds its own; no reordering of others |
| `client/src/lib/api.ts` | nobody expected | A needs no change; if needed, additive only |
| `client/src/lib/hooks/index.ts`, `client/src/lib/types.ts` | both | append-only |
| `server/src/db/migrations/**` + `meta/_journal.json` | both | A merges first; B deletes its unmerged generated migration and re-runs `pnpm db:generate` after rebasing — never hand-merge journals |

**Merge order:** A (`feat/multi-agent-review`) → `main` first; B (`feat/export-to-ci`) rebases on `main`, regenerates its migration, re-runs its verification, then merges.

**Runtime isolation (A):** Postgres database `devdigest_review` in the shared container `devdigest-postgres`; API on port **3102**; web on port **3103**. Do not use `./scripts/dev.sh` at all: it hard-codes ports 3001/3000, and even `--db-only` migrates and seeds the default `devdigest` database (shared with `main`). Only start the container.

```bash
# DB (once) — user/password follow the DATABASE_URL default pattern in server/src/platform/config.ts
docker start devdigest-postgres
docker exec devdigest-postgres createdb -U devdigest devdigest_review
export DATABASE_URL=postgres://devdigest:devdigest@localhost:5432/devdigest_review
cd server && pnpm db:migrate && pnpm db:seed
# API (worktree server/)
API_PORT=3102 WEB_PORT=3103 DATABASE_URL=$DATABASE_URL pnpm dev
# Web (worktree client/ — never the main checkout's client/, they would share .next)
NEXT_PUBLIC_API_BASE=http://localhost:3102 pnpm exec next dev -p 3103
```

**Verification commands:**
```bash
cd server && pnpm typecheck && pnpm test && pnpm verify:l06      # contracts parity incl.
cd client && pnpm typecheck && pnpm test && pnpm build             # build catches runtime @devdigest/shared imports
diff -r server/src/vendor/shared client/src/vendor/shared          # vendored contracts identical
# reviewer-core and e2e are not changed; no run needed unless touched.
# Manual (needs a model key): run 1 agent and 3 agents on the same PR on :3103, then fill docs/l07/multi-agent-measurements.md (AC-42).
```

## Open questions

- [NEEDS CLARIFICATION: maximum agents per multi-agent run — default **6** (request rejected above).]
- [NEEDS CLARIFICATION: grouping thresholds — default same file, ranges overlap or ≤ 3 lines apart, AND (title word-set Jaccard ≥ 0.5 OR same category).]
- [NEEDS CLARIFICATION: estimate window — default last **10** `done` runs per agent, workspace-wide (not per PR or repo).]
- [NEEDS CLARIFICATION: which agents are pre-selected on Configure run for a new review — default: all **enabled** agents pre-checked, disabled agents listed unchecked with a "disabled" hint and still selectable.]
- [NEEDS CLARIFICATION: should the PR page's existing "Run all enabled agents" also create a multi-agent run? Default **no** (only the `agentIds` form creates a group); "Run all" does become parallel.]
- [NEEDS CLARIFICATION: "Agent picker on the PR page" — default is a "Multi-agent review…" action that opens Configure run with the PR pre-selected, rather than a multi-select inside the PR page dropdown.]
- RESOLVED (orchestrator): "Learn" is shown and implemented simply — AC-45 writes one `memory` row (the table exists in `server/src/db/schema/knowledge.ts`, no writer yet). No embedding, no retrieval changes.
- [NEEDS CLARIFICATION: live status transport — default HTTP polling of the group read every ≤ 3 s; SSE only inside the trace drawer.]
- [NEEDS CLARIFICATION: measurement doc path — default `docs/l07/multi-agent-measurements.md`.]
- [NEEDS CLARIFICATION: Multi-Agent page URL — default repo-scoped `/repos/<repoId>/multi-agent` with the displayed run id in the query string.]

## Merge order and shared files

_Added 2026-12-23, after the merge, on mentor review: this belongs in the spec before the fan-out starts._

Order: `agent-runner` (PR #16) first, then **Multi-Agent Review** (PR #17), then **Export to CI** (PR #18),
which rebases onto #17. This feature goes first of the two, so it takes migration `0016`.

Files both features change, and the rule for each:

| File | Expected conflict | Rule for the second branch |
|---|---|---|
| `client/src/vendor/ui/nav.ts` | two new sidebar items | keep both entries |
| `server/src/modules/index.ts` | two new module registrations | keep both lines |
| `server/src/db/migrations/meta/_journal.json` | both features generate the next migration number | drop the second branch's migration and run `pnpm db:generate` again after rebasing; never edit by hand |

