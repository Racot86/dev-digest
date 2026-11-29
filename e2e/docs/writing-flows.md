# Writing and running flows (e2e)

## How the runner works
`run.ts` reads every `specs/*.flow.json`, sorts them by file name and runs them
one after another in **one shared browser session**. Each step's `cmd` array is
passed as-is to the `agent-browser` CLI; `{BASE}` is replaced with `E2E_BASE_URL`.
A step fails when the command exits non-zero or exceeds `E2E_STEP_TIMEOUT`
(default 60 s); a failed step fails its flow and a screenshot goes to
`test-results/`.

## What is an assertion
- `wait --text "<string>"` and `wait --url "<part>"` — they time out when the
  condition never holds, so they are the assertions.
- Optional `"assert": { "stdoutIncludes": "…" }` checks the command's stdout.
- There is no "text is absent" check. A flow can prove that something appeared,
  not that something disappeared. Filtering behaviour (a card is hidden) belongs
  in a component test; the flow only proves the control exists and the expected
  card is still there.

## Locators
Only deterministic ones: `find role <role> click --name "<accessible name>"`,
`find text "<visible text>" click`, `find label …`. The AI `chat` command is
never used. A button's accessible name is its rendered label, so a label that
contains data (for example `1 WARNING`) is only stable against seeded data.

## Data
Flows read the seeded demo repo `acme/payments-api`, PR #482: one review with a
CRITICAL finding ("Hardcoded Stripe secret key in commit") and a WARNING finding
("N+1 query in user list endpoint"). Nothing in a flow may start a model call.
The home page redirects to the first repo, so the suite needs a freshly seeded
database — use `./scripts/e2e.sh`, which boots its own stack on other ports.

## Adding a flow
1. Copy the closest `specs/NN-*.flow.json`, give it the next number.
2. Keep to seeded data and deterministic locators.
3. Add a row to the coverage table in `README.md`.
4. Run `./scripts/e2e.sh` (needs `agent-browser` installed once:
   `npm i -g agent-browser && agent-browser install`).

## Flows
`01`–`07` cover boot, PR list/detail, agents, findings, diff, onboarding and
settings. `08-severity-counters` covers the severity counters on a review run.
