// Covers: server-side derivation and validation of eval case input (pure, no db).
//   - AC-13: large diff narrowed to the finding file; oversized, multibyte-over-512KiB-in-UTF-8
//     and empty diffs refused
//   - AC-13a: provenance comes from stored PR data
//   - AC-13b: head_sha_mismatch flag carries both SHAs
//   - AC-14: wrong file, off-hunk range, removed line and range inside the declared hunk header
//     but outside the parsed lines are rejected naming the field
//   - AC-16: a stored case replays through the executor with git / GitHub that throw on any use
import { describe, it, expect } from 'vitest';
import { EvalExecutor } from '../src/modules/eval/executor.js';
import { ActiveRunExistsError, DuplicateCaseError, type EvalRepository } from '../src/modules/eval/repository.js';
import { NotFoundError } from '../src/platform/errors.js';
import { EvalStore, ScriptedLLM, WS_A, buildFakeEvalRepository, fakeContainer, finding } from './helpers/eval-fakes.js';
import {
  deriveInputFromFinding,
  validateExpectation,
  CaseInputRefusal,
  type FindingSource,
} from '../src/modules/eval/case-input.js';

const patch = '@@ -1,2 +1,3 @@\n a\n+b\n c';
const src = (over: Partial<FindingSource> = {}): FindingSource => ({
  finding: { id: 'f', file: 'a.ts', start_line: 2, end_line: 2, severity: 'WARNING', category: 'bug', title: 't' },
  decision: 'accepted',
  pr: { id: 'p', number: 1, title: 'T', body: null, headSha: 'h2', lastReviewedSha: 'h1' },
  repoFullName: 'o/r',
  files: [{ path: 'a.ts', additions: 1, deletions: 0, patch }],
  ...over,
});

describe('case-input', () => {
  it('derives input + provenance and flags head sha mismatch', () => {
    const d = deriveInputFromFinding(src());
    // Contract: provenance comes from stored PR data; mismatch compares head_sha to last_reviewed_sha.
    expect(d.source_head_sha).toBe('h2');
    expect(d.head_sha_mismatch).toBe(true);
    expect(d.narrowed_to_file).toBe(false);
    expect(() => validateExpectation(d.input, { file: 'a.ts', start_line: 1, end_line: 3 })).not.toThrow();
  });

  it('refuses an empty diff and rejects expectations outside hunks', () => {
    // Contract: empty stored diff is refused (engine would silently approve it).
    expect(() => deriveInputFromFinding(src({ files: [{ path: 'a.ts', additions: 0, deletions: 0, patch: null }] }))).toThrow(CaseInputRefusal);
    const d = deriveInputFromFinding(src());
    expect(() => validateExpectation(d.input, { file: 'a.ts', start_line: 2, end_line: 9 })).toThrow(/end_line/);
    expect(() => validateExpectation(d.input, { file: 'x.ts', start_line: 1, end_line: 1 })).toThrow(/not in the case diff/);
  });

  it('narrows to the finding file when too large by UTF-8 bytes', () => {
    const big = '@@ -1,1 +1,2 @@\n a\n+' + 'é'.repeat(300_000);
    const d = deriveInputFromFinding(
      src({
        files: [
          { path: 'a.ts', additions: 1, deletions: 0, patch },
          { path: 'b.ts', additions: 1, deletions: 0, patch: big },
        ],
      }),
    );
    expect(d.narrowed_to_file).toBe(true);
    expect(d.input.files.map((f) => f.path)).toEqual(['a.ts']);
  });

  it('AC-13: more than 2000 changed lines narrows to the finding file; an oversized or multibyte file is refused; empty is refused', () => {
    const many = deriveInputFromFinding(
      src({
        files: [
          { path: 'a.ts', additions: 1, deletions: 0, patch },
          { path: 'b.ts', additions: 2500, deletions: 0, patch },
        ],
      }),
    );
    // too many changed lines in the full PR: only the finding's file is kept, with a notice
    expect(many.narrowed_to_file).toBe(true);
    expect(many.notice).toContain('a.ts');

    // 300k two-byte chars: ~300k UTF-16 units (< 512 KiB) but ~600k UTF-8 bytes (> 512 KiB)
    const multibyte = '@@ -1,1 +1,2 @@\n a\n+' + 'é'.repeat(300_000);
    expect(multibyte.length).toBeLessThan(524_288);
    // the finding's own file does not fit in UTF-8 bytes, so the preview is refused
    expect(() =>
      deriveInputFromFinding(src({ files: [{ path: 'a.ts', additions: 1, deletions: 0, patch: multibyte }] })),
    ).toThrow(CaseInputRefusal);
    // and the refusal carries the machine-readable reason
    expect(() =>
      deriveInputFromFinding(src({ files: [{ path: 'a.ts', additions: 1, deletions: 0, patch: multibyte }] })),
    ).toThrow(/exceeds/);

    // an empty stored diff is refused with its own reason
    let reason: string | undefined;
    try {
      deriveInputFromFinding(src({ files: [] }));
    } catch (e) {
      reason = (e as CaseInputRefusal).reason;
    }
    // the empty-diff refusal is machine readable
    expect(reason).toBe('diff_empty');
  });

  it('AC-13b: the mismatch flag carries both SHAs and is off when they agree or the review SHA is unknown', () => {
    const mismatch = deriveInputFromFinding(src());
    // both SHAs are exposed so the UI can show them
    expect([mismatch.pr_head_sha, mismatch.reviewed_head_sha]).toEqual(['h2', 'h1']);
    // differing SHAs raise the warning flag
    expect(mismatch.head_sha_mismatch).toBe(true);
    // equal SHAs: no warning
    expect(deriveInputFromFinding(src({ pr: { ...src().pr, lastReviewedSha: 'h2' } })).head_sha_mismatch).toBe(false);
    // unknown review SHA: nothing to compare, no warning
    expect(deriveInputFromFinding(src({ pr: { ...src().pr, lastReviewedSha: null } })).head_sha_mismatch).toBe(false);
  });

  it('AC-14: rejects a wrong file, off-hunk range, removed line and a range inside the declared header but outside parsed lines, naming the field', () => {
    const fieldOf = (input: { diff: string }, exp: { file: string; start_line: number; end_line: number }) => {
      try {
        validateExpectation(input, exp);
      } catch (e) {
        return (e as { details?: { field?: string } }).details?.field;
      }
      return undefined;
    };
    const mk = (hunk: string) => ({ diff: `diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n${hunk}` });
    const basic = mk('@@ -1,2 +1,3 @@\n a\n+b\n c');
    // a file that is not in the diff is rejected on `file`
    expect(fieldOf(basic, { file: 'other.ts', start_line: 1, end_line: 1 })).toBe('file');
    // a start line past every hunk is rejected on `start_line`
    expect(fieldOf(basic, { file: 'a.ts', start_line: 50, end_line: 50 })).toBe('start_line');
    // an end line past the hunk is rejected on `end_line`
    expect(fieldOf(basic, { file: 'a.ts', start_line: 2, end_line: 50 })).toBe('end_line');
    // a removed line has no new-side number: with one removal, new-side lines are 10 and 11 only
    const removed = mk('@@ -10,3 +10,2 @@\n a\n-gone\n c');
    expect(fieldOf(removed, { file: 'a.ts', start_line: 12, end_line: 12 })).toBe('start_line');
    // the header declares +1,5 but only 2 new-side lines are parsed: line 4 is inside the header, outside the lines
    const shortHunk = mk('@@ -1,5 +1,5 @@\n a\n-b\n c');
    expect(fieldOf(shortHunk, { file: 'a.ts', start_line: 4, end_line: 4 })).toBe('start_line');
    // a range that is fully on parsed lines passes
    expect(fieldOf(shortHunk, { file: 'a.ts', start_line: 1, end_line: 2 })).toBeUndefined();
  });

  it('AC-16: a stored case replays with git and GitHub that throw on any access', async () => {
    const store = new EvalStore();
    const llm = new ScriptedLLM({ respond: () => ({ findings: [finding('f', 'a.ts', 2, 2)] }) });
    const FakeRepo = buildFakeEvalRepository({ DuplicateCaseError, ActiveRunExistsError, NotFoundError });
    const repo = new FakeRepo(store);
    const boom = new Proxy({}, { get: () => { throw new Error('git/github must not be touched on replay'); } });
    const container = Object.assign(fakeContainer(store, llm), { git: boom, github: boom });
    const agent = store.addAgent(WS_A);
    const c = store.addCase(WS_A, agent.id);
    const executor = new EvalExecutor({ container, repo: repo as unknown as EvalRepository });
    const snapshotCase = (await repo.getCase(WS_A, c.id))!;
    const run = await repo.createRunWithSnapshot(WS_A, agent.id, () => ({
      provider: 'openrouter', model: 'm', promptVersion: 'p', agentVersion: 1, datasetVersion: 'd',
      agentConfigSnapshot: { provider: 'openrouter', model: 'm', strategy: 'single-pass', system_prompt: 's', output_schema: null, agent_version: 1, skills: [], context: 'diff_only' },
      casesSnapshot: [snapshotCase], caseCount: 1,
    }));
    const { last_outcome: _drop, ...frozen } = snapshotCase;
    await executor.execute(run.id, {
      config: store.runs.get(run.id)!.config,
      cases: [frozen],
    });

    // the replay finished from the stored input alone
    expect(store.runs.get(run.id)!.status).toBe('done');
    // and the case was scored (matched) without any repository or network access
    expect(store.results.get(run.id)![0]!.matched).toBe(true);
  });
});
