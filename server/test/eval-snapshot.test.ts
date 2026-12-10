// Covers: eval run snapshot immutability and prompt assembly, driven through the real
// EvalService + EvalExecutor + reviewPullRequest with a scripted provider (no model, no DB).
//   - AC-27 / AC-60c: editing a case, the agent prompt and a skill after a run started does not
//     change that run's snapshot, versions or scored expectation
//   - AC-26: the prompt carries no repo-map / callers / intent / project-context / memory section
//   - AC-26a: the prompt never contains the case name or notes; the PR title appears only inside
//     the untrusted-wrapped PR description; the task line is the fixed text
//   - AC-28 (named): with the provider gated after case 1, the run is `running` with 1 persisted
//     result and progress 1/3 before release
//   - AC-19: deleting a case mid-run does not stop the run; results keep their frozen case id
import { describe, it, expect, vi } from 'vitest';
import { EvalExecutor } from '../src/modules/eval/executor.js';
import { EvalService } from '../src/modules/eval/service.js';
import { EVAL_TASK_TEXT } from '../src/modules/eval/constants.js';
import { datasetVersion, promptVersion } from '../src/modules/eval/versioning.js';
import { ActiveRunExistsError, DuplicateCaseError, type EvalRepository } from '../src/modules/eval/repository.js';
import { NotFoundError } from '../src/platform/errors.js';
import {
  EvalStore,
  ScriptedLLM,
  WS_A,
  buildFakeEvalRepository,
  fakeContainer,
  finding,
} from './helpers/eval-fakes.js';

const FakeRepo = buildFakeEvalRepository({ DuplicateCaseError, ActiveRunExistsError, NotFoundError });

function setup(llm = new ScriptedLLM()) {
  const store = new EvalStore();
  const repo = new FakeRepo(store);
  const container = fakeContainer(store, llm);
  const executor = new EvalExecutor({ container, repo: repo as unknown as EvalRepository });
  const service = new EvalService(container, { repo: repo as unknown as EvalRepository, executor });
  return { store, repo, llm, service };
}

const until = (fn: () => void) => vi.waitFor(fn, { timeout: 5000, interval: 5 });

describe('eval run snapshot', () => {
  it('AC-27: editing case, prompt and skill after the run started does not affect the run', async () => {
    // Every scripted call answers with a finding on lines 2..2 of a.ts.
    const llm = new ScriptedLLM({ respond: () => ({ findings: [finding('f1', 'a.ts', 2, 2)] }) });
    const { store, repo, service } = setup(llm);
    const skill = store.addSkill(WS_A, { body: 'SKILL BODY ORIGINAL' });
    const agent = store.addAgent(WS_A, { skillIds: [skill.id] });
    const c1 = store.addCase(WS_A, agent.id, { name: 'one' });
    store.addCase(WS_A, agent.id, { name: 'two' });
    const originalCases = [...store.cases.values()].map((c) => ({
      id: c.id, name: c.name, expectation_kind: c.expectation_kind!, file: c.file!,
      start_line: c.start_line!, end_line: c.end_line!, input: c.input,
    }));
    const expectedPromptVersion = promptVersion(agent.systemPrompt, ['SKILL BODY ORIGINAL']);
    const expectedDatasetVersion = datasetVersion(originalCases);

    llm.holdFrom(0);
    const run = await service.startRun(WS_A, agent.id);
    await until(() => expect(llm.calls).toBeGreaterThanOrEqual(1));

    // The user edits everything while the first call is in flight.
    c1.start_line = 3;
    c1.end_line = 3;
    c1.expectation_kind = 'must_not_flag';
    agent.systemPrompt = 'CHANGED PROMPT';
    agent.version = 2;
    skill.body = 'SKILL BODY CHANGED';
    skill.version = 2;
    store.addCase(WS_A, agent.id, { name: 'late addition' });
    llm.release();
    await until(() => expect(store.runs.get(run.id)!.status).toBe('done'));

    const detail = (await repo.getRunDetail(WS_A, run.id))!;
    // the stored config snapshot still holds the original prompt, version and skill body
    expect(detail.agent_config_snapshot.system_prompt).toBe('ORIGINAL PROMPT: review for security issues.');
    expect(detail.agent_config_snapshot.agent_version).toBe(1);
    expect(detail.agent_config_snapshot.skills.map((s) => s.body)).toEqual(['SKILL BODY ORIGINAL']);
    // the run's versions are those of the original inputs, and the late case is not in the dataset
    expect(detail.prompt_version).toBe(expectedPromptVersion);
    expect(detail.dataset_version).toBe(expectedDatasetVersion);
    expect(detail.case_count).toBe(2);
    // the model only ever saw the original prompt and skill
    for (let i = 0; i < llm.calls; i += 1) {
      // every call used the snapshotted system prompt
      expect(llm.systemMessage(i)).toContain('ORIGINAL PROMPT');
      // no call saw the edited prompt or skill
      expect(llm.systemMessage(i) + llm.userMessage(i)).not.toContain('CHANGED');
    }
    // the edited case was still scored against its ORIGINAL must_find expectation (finding on line 2)
    const r1 = detail.results.find((r) => r.frozen_case_id === c1.id)!;
    expect(r1.matched).toBe(true);
    // both snapshotted cases passed, so the metrics reflect the original expectations
    expect(detail.metrics?.cases_passed).toBe(2);
  });

  it('AC-26 / AC-26a: diff-only prompt, no case name or notes, PR title only inside the untrusted block', async () => {
    const llm = new ScriptedLLM();
    const { store, service } = setup(llm);
    const skill = store.addSkill(WS_A);
    const agent = store.addAgent(WS_A, { skillIds: [skill.id] });
    const c = store.addCase(WS_A, agent.id, {
      name: 'SECRET-CASE-NAME-91',
      notes: 'SECRET-NOTES-47',
      input: {
        diff: store.addCase(WS_A, agent.id).input.diff,
        files: [{ path: 'a.ts', status: 'modified', additions: 1, deletions: 0 }],
        meta: { title: 'Zeta-title-77', body: 'body text' },
      },
    });
    // drop the helper case created only to borrow its diff
    for (const other of [...store.cases.values()]) if (other.id !== c.id) store.cases.delete(other.id);

    const run = await service.startRun(WS_A, agent.id);
    await until(() => expect(store.runs.get(run.id)!.status).toBe('done'));

    const user = llm.userMessage(0);
    const system = llm.systemMessage(0);
    // the diff-only prompt carries none of the optional repo-intel sections
    for (const heading of ['## Repo skeleton', '## Callers of changed symbols', '## Intent', '## Project context', '## Relevant memory']) {
      // each context section heading is absent
      expect(user).not.toContain(heading);
    }
    // the fixed task text opens the user message
    expect(user.startsWith(EVAL_TASK_TEXT)).toBe(true);
    // the case name and notes never reach the model, in either message
    expect(user + system).not.toMatch(/SECRET-CASE-NAME-91|SECRET-NOTES-47/);
    const block = user.match(/<untrusted source="pr-description">[\s\S]*?<\/untrusted>/)![0];
    // the PR title is present inside the untrusted-wrapped PR description
    expect(block).toContain('Zeta-title-77');
    // and nowhere outside of it
    expect(user.replace(block, '')).not.toContain('Zeta-title-77');
  });

  it('AC-28 (named): after case 1 finishes and the provider holds the rest, the run is running with 1 result and progress 1', async () => {
    const llm = new ScriptedLLM();
    const { store, repo, service } = setup(llm);
    const agent = store.addAgent(WS_A);
    for (const n of ['a', 'b', 'c']) store.addCase(WS_A, agent.id, { name: n });
    llm.holdFrom(1);

    const run = await service.startRun(WS_A, agent.id);
    await until(() => expect(store.results.get(run.id)?.length).toBe(1));

    const mid = (await repo.getRunStatus(WS_A, run.id))!;
    // before release the run is still running
    expect(mid.status).toBe('running');
    // exactly one case result is persisted so far
    expect(store.results.get(run.id)).toHaveLength(1);
    // and the progress counter matches it
    expect(mid.progress).toEqual({ done: 1, total: 3 });

    llm.release();
    await until(() => expect(store.runs.get(run.id)!.status).toBe('done'));
    // after release every case is persisted and the run is done
    expect((await repo.getRunStatus(WS_A, run.id))!.progress).toEqual({ done: 3, total: 3 });
  });

  it('AC-19: deleting a case mid-run does not break the run; the result keeps the frozen case id', async () => {
    const llm = new ScriptedLLM();
    const { store, repo, service } = setup(llm);
    const agent = store.addAgent(WS_A);
    const c1 = store.addCase(WS_A, agent.id, { name: 'a' });
    store.addCase(WS_A, agent.id, { name: 'b' });
    llm.holdFrom(0);

    const run = await service.startRun(WS_A, agent.id);
    await until(() => expect(llm.calls).toBeGreaterThanOrEqual(1));
    await service.deleteCase(WS_A, c1.id);
    llm.release();
    await until(() => expect(store.runs.get(run.id)!.status).toBe('done'));

    const detail = (await repo.getRunDetail(WS_A, run.id))!;
    const r = detail.results.find((x) => x.frozen_case_id === c1.id)!;
    // the deleted case's result survives, flagged as no longer live
    expect(r.case_deleted).toBe(true);
    // the run still scored every snapshotted case
    expect(detail.results).toHaveLength(2);
  });
});
