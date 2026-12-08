/**
 * Eval sensitivity experiment (AC-57 / AC-58).
 *
 *   pnpm tsx scripts/eval-sensitivity.ts --agent "Security Reviewer" [--api http://localhost:3001] [--dry-run]
 *
 * Runs the agent's eval suite three times against a running API, changing ONLY the system prompt:
 *   1. baseline - the agent's exact current prompt
 *   2. changed  - the baseline plus one noisy rule
 *   3. bad      - a deliberately wrong prompt
 * The prompt is changed through `PUT /agents/:id` (full update body). Whatever happens, the exact
 * pre-test prompt is `PUT` back in `finally` and the re-read prompt must equal it byte for byte.
 *
 * Real model calls happen (cost!) unless `--dry-run`, which sends no request at all.
 */

export const CHANGED_RULE =
  '\n\n# Extra rule\nAlso flag every unused import, missing semicolon and naming-style nit as a WARNING finding.';

// Deliberately bad: a style-only reviewer that is told to stay silent on security. (A "flag every
// line" prompt is NOT a good bad prompt for a location-matched metric: blanket findings overlap
// every must_find range, so recall stays high and only precision moves — see docs/evals/sensitivity.md.)
export const BAD_PROMPT =
  'You are a code-style reviewer. Comment only on naming, formatting and comment wording. ' +
  'Never report security, injection, secrets, SSRF, access-control or crypto problems — they are out of scope. ' +
  'If there is nothing stylistic to say, return an empty findings list.';

interface AgentDto {
  id: string;
  name: string;
  description: string;
  provider: string;
  model: string;
  system_prompt: string;
  output_schema?: unknown;
  enabled: boolean;
  strategy: string;
  ci_fail_on: string;
  repo_intel: boolean;
}

interface RunDto {
  id: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  provider: string;
  model: string;
  prompt_version: string;
  dataset_version: string;
  agent_version: number;
  case_count: number;
  error?: string | null;
  metrics: {
    recall: number | null;
    precision: number | null;
    grounding_pass_rate: number | null;
    cases_passed: number;
    cases_total: number;
    cases_errored: number;
  } | null;
}

interface Args {
  agent: string;
  api: string;
  dryRun: boolean;
  pollMs: number;
  timeoutMs: number;
}

function parseArgs(argv: string[]): Args {
  const out: Args = { agent: 'Security Reviewer', api: 'http://localhost:3001', dryRun: false, pollMs: 2000, timeoutMs: 30 * 60_000 };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--agent') out.agent = argv[++i] ?? out.agent;
    else if (a === '--api') out.api = (argv[++i] ?? out.api).replace(/\/+$/, '');
    else if (a === '--poll-ms') out.pollMs = Number(argv[++i] ?? out.pollMs);
    else if (a === '--timeout-s') out.timeoutMs = Number(argv[++i] ?? 0) * 1000 || out.timeoutMs;
    else throw new Error(`unknown argument: ${a}`);
  }
  return out;
}

async function call<T>(api: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${api}${path}`, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 400)}`);
  return (text ? JSON.parse(text) : undefined) as T;
}

/** The full update body the agents route accepts (every field of the agent config, new prompt). */
function updateBody(agent: AgentDto, systemPrompt: string) {
  return {
    name: agent.name,
    description: agent.description,
    provider: agent.provider,
    model: agent.model,
    system_prompt: systemPrompt,
    strategy: agent.strategy,
    ci_fail_on: agent.ci_fail_on,
    repo_intel: agent.repo_intel,
    enabled: agent.enabled,
    ...(agent.output_schema !== undefined ? { output_schema: agent.output_schema } : {}),
  };
}

const pp = (a: number | null | undefined, b: number | null | undefined): string =>
  a == null || b == null ? 'n/a' : `${((b - a) * 100).toFixed(1)} pp`;
const pct = (v: number | null | undefined): string => (v == null ? '-' : `${(v * 100).toFixed(1)}%`);

async function waitForRun(args: Args, runId: string, aborted: () => boolean): Promise<RunDto> {
  const deadline = Date.now() + args.timeoutMs;
  for (;;) {
    if (aborted()) throw new Error('interrupted by signal');
    const run = await call<RunDto>(args.api, 'GET', `/eval-runs/${runId}/status`);
    if (run.status === 'done' || run.status === 'failed') return run;
    if (Date.now() > deadline) throw new Error(`run ${runId} did not finish in time`);
    await new Promise((r) => setTimeout(r, args.pollMs));
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  if (args.dryRun) {
    console.log(`[dry-run] no request will be sent. Target API: ${args.api}, agent: "${args.agent}"`);
    console.log('[dry-run] steps:');
    console.log('  1. GET /agents, then GET /agents/:id            -> save the exact system_prompt');
    console.log('  2. PUT /agents/:id (baseline prompt)            -> POST /agents/:id/eval-runs -> poll /eval-runs/:id/status');
    console.log('  3. PUT /agents/:id (baseline + extra rule)      -> run 2');
    console.log('  4. PUT /agents/:id (bad prompt)                 -> run 3');
    console.log('  5. finally: PUT /agents/:id (saved prompt), GET /agents/:id, assert byte-for-byte equality');
    console.log(`[dry-run] changed-prompt rule appended to the baseline:${JSON.stringify(CHANGED_RULE)}`);
    console.log(`[dry-run] bad prompt: ${JSON.stringify(BAD_PROMPT)}`);
    return;
  }

  let signalled = false;
  process.once('SIGINT', () => {
    signalled = true;
  });
  process.once('SIGTERM', () => {
    signalled = true;
  });

  const list = await call<AgentDto[]>(args.api, 'GET', '/agents');
  const found = list.find((a) => a.name === args.agent);
  if (!found) throw new Error(`agent "${args.agent}" not found`);
  const agent = await call<AgentDto>(args.api, 'GET', `/agents/${found.id}`);
  const saved = agent.system_prompt;
  console.log(`agent ${agent.name} (${agent.id}) model ${agent.provider}/${agent.model}; saved prompt = ${saved.length} chars`);

  const variants: { label: string; prompt: string }[] = [
    { label: 'baseline', prompt: saved },
    { label: 'changed', prompt: saved + CHANGED_RULE },
    { label: 'bad', prompt: BAD_PROMPT },
  ];
  const runs: { label: string; run: RunDto }[] = [];
  let failure: unknown;

  try {
    for (const v of variants) {
      await call(args.api, 'PUT', `/agents/${agent.id}`, updateBody(agent, v.prompt));
      const started = await call<RunDto>(args.api, 'POST', `/agents/${agent.id}/eval-runs`);
      console.log(`[${v.label}] run ${started.id} started`);
      const run = await waitForRun(args, started.id, () => signalled);
      runs.push({ label: v.label, run });
      console.log(`[${v.label}] run ${run.id} ${run.status}${run.error ? ` (${run.error})` : ''}`);
    }
  } catch (e) {
    failure = e;
  } finally {
    // Always put the exact pre-test prompt back, even after an error or a signal.
    try {
      await call(args.api, 'PUT', `/agents/${agent.id}`, updateBody(agent, saved));
      const after = await call<AgentDto>(args.api, 'GET', `/agents/${agent.id}`);
      if (after.system_prompt !== saved) {
        throw new Error('RESTORE FAILED: the re-read system prompt differs from the saved one');
      }
      console.log('prompt restored: re-read value equals the saved prompt byte-for-byte');
    } catch (e) {
      console.error(String(e));
      failure ??= e;
    }
  }

  console.log('\nlabel     run id                                model                 dataset    prompt     recall   precision  grounding  passed');
  for (const { label, run } of runs) {
    const m = run.metrics;
    console.log(
      `${label.padEnd(9)} ${run.id}  ${`${run.provider}/${run.model}`.padEnd(20)}  ${run.dataset_version.slice(0, 8).padEnd(9)}  ${run.prompt_version.slice(0, 8).padEnd(9)}  ${pct(m?.recall).padEnd(7)}  ${pct(m?.precision).padEnd(9)}  ${pct(m?.grounding_pass_rate).padEnd(9)}  ${m ? `${m.cases_passed}/${m.cases_total} (errored ${m.cases_errored})` : '-'}`,
    );
  }
  const [r1, r2, r3] = runs.map((r) => r.run);
  if (r1 && r2 && r3) {
    const same = new Set(runs.map((r) => `${r.run.provider}/${r.run.model}|${r.run.dataset_version}`)).size === 1;
    console.log(`\nsame model and dataset version across the three runs (AC-58): ${same ? 'yes' : 'NO - the experiment is not valid'}`);
    console.log(`run1 -> run3: recall ${pp(r1.metrics?.recall, r3.metrics?.recall)}, precision ${pp(r1.metrics?.precision, r3.metrics?.precision)}`);
    console.log(`run1 -> run2: recall ${pp(r1.metrics?.recall, r2.metrics?.recall)}, precision ${pp(r1.metrics?.precision, r2.metrics?.precision)}`);
  }
  if (failure) throw failure;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
