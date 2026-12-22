# L07 lab / homework — requirements summary (paraphrased from the course)

Homework = repeat the lab: deliver two working features, **Multi-Agent Review** and **Export to CI**, built
with the same method: two specs, two git worktrees, separate checks, merge in a defined order.
Deliverables: a demo video (multi-agent run on a PR, grouped findings, live statuses, the reviewer running
automatically in GitHub Actions); **two separate PRs** (one per feature); a short summary with actual
tokens, wall-clock time, review time and conflicts. The large technical `agent-runner` diff goes in its own
PR merged first (done: `agent-runner/` is on main).

## Feature A — Multi-Agent Review (worktree A, merged first)
- Agent picker on the PR page and a **Configure run** screen: choose PR, agent checkboxes, time & cost
  estimate from past runs, button **Run multi-agent review (N)**.
- Parallel execution through the existing `POST /pulls/:id/review` + run-executor (UI only passes the
  selected set).
- Group runs via `multi_agent_runs` so individual `agent_runs` belong to one parent run.
- Group findings with a simple heuristic (same file, overlapping/near lines, similar title) WITHOUT losing
  the originals and their agent attribution.
- **Where agents disagree** block: for one code location show each agent's take incl. "did not flag";
  toggle **Show only conflicts**.
- Results page in two modes: **Columns** with live per-agent status, and **Tabs + detail** with confidence,
  suggested fix, Accept, Dismiss, Learn, Turn into eval case.
- Reuse LiveLogStream and RunTraceDrawer (configuration, stats, prompt assembly, copy raw output); each
  column has its own status and a **View trace** link.
- Returning to the Multi-Agent page shows the latest multi-agent run(s) and a **Start new review** button
  (from the lab prompts).
- Boundaries: PR page, Multi-Agent Review, multi-run service and its new files. Do NOT touch `ci/` or
  `agent-runner/`.
- Expected: similar findings grouped with authors + original text available; each agent's status updates
  live; one agent failing does not cancel the others; the trace explains tokens, cost, grounding decisions;
  record actual numbers for "1 agent vs 3 agents" on the same PR (do not fit them to 3× / 3–4×).

## Feature B — Export to CI (worktree B, merged second)
- An agent is a versioned config (model, system prompt, skills, params) serialized to
  `.devdigest/agents/<slug>.yaml`; studio and agent-runner validate it with the SAME Zod schema
  (`AgentManifest`). Trace keeps manifest version, model, dependencies, commit SHA.
- **Add to CI** button opens a 4-step **Export Wizard**: Target → Preview → Configure → Install.
  - Target: GitHub Actions (main path). CircleCI/Jenkins/Generic CLI only if their generators really exist
    (otherwise show disabled / "coming soon").
  - Preview: manifest, skills, `.devdigest/memory.jsonl`, editable `.github/workflows/devdigest-review.yml`.
  - Configure: events pull_request (opened, synchronize, optional reopened); publish mode — review, PR
    comment, or exit code only.
  - Install: open a PR with the files, or download a zip. The wizard creates a separate branch
    `devdigest/ci` and a PR, never writes to main directly.
- The workflow runs the bundled agent-runner (`node .devdigest/runner/index.js`); `uses:
  devdigest/review-action@v1` in the mock stays a placeholder.
- **CI Runs** page: repo, PR, agent, verdict, findings, cost, duration, link to the job.
- Agent page **CI** tab: installations, workflow version, history, setting **Fail CI on**.
- Ingest writes the run into `agent_runs` with `source='ci'` and accepts the result only through an
  authenticated endpoint or another verified channel (studio is local → pull the run artifact from the
  GitHub API with the user's token, verify schema, commit SHA, repository).
- Boundaries: `ci/`, its routes, CI Runs, the agent CI tab. Do NOT touch the multi-run service or PR feed.
- Workflow security: least-privilege `permissions` (contents: read, pull-requests: write); key only from
  GitHub Actions Secrets, never in manifest/artifact/log/trace; trigger `pull_request` (NOT
  `pull_request_target`); fork PRs get no secrets; PR text/diff/comments are untrusted (never shell);
  pin external actions to full commit SHAs; artifact has no secrets.
  **Extra (from our security review of agent-runner):** the workflow must take `.devdigest/**` (manifest,
  skills, runner bundle) from the BASE ref, not the PR head, so a PR cannot weaken its own gate or run
  modified runner code with the secrets; the PR head is only the diff source.
- Flow: export to a target repo → studio opens the PR (manifest + workflow + runner) → user reviews and
  merges it, adds OPENROUTER_API_KEY to repo secrets → open a test PR → runner reviews it and posts →
  **Fail CI on: CRITICAL** makes the check red (required check via branch protection is the user's step) →
  CI Runs shows the ingested result linked to repo / PR / commit SHA.

## Part 4 — merge & retro
Each worktree: typecheck, module tests, relevant L06 evals before merge. Merge A, rebase B on new main,
resolve only expected conflicts, re-run B's checks, merge B, full product check. `workflow-retro` collects
tokens, durations, real overlap of the two runs, conflicts, review time → a row in `docs/retros/ledger.md`.
Compare measured values (total cost of both agents, wall-clock start→green merge, human review time,
re-runs), not invented sequential estimates.
