import { CiResultArtifact } from '@devdigest/shared';
import type { WorkflowRunMeta } from '@devdigest/shared';
import { MAX_RESULT_JSON_BYTES, WORKFLOW_PATH } from './constants.js';

export type VerifyResult = { ok: true; artifact: CiResultArtifact } | { ok: false; reason: string };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Pure verification of an untrusted `devdigest-result.json` against the workflow run it came from
 * and the installation it claims to belong to (AC-36/37). Never throws; returns the failed check.
 */
export function verifyResult(
  run: WorkflowRunMeta,
  installation: { repo: string },
  artifactJson: Uint8Array,
): VerifyResult {
  if (artifactJson.byteLength > MAX_RESULT_JSON_BYTES) {
    return { ok: false, reason: 'result file exceeds 256 KB' };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(artifactJson));
  } catch {
    return { ok: false, reason: 'result file is not valid JSON' };
  }
  const parsed = CiResultArtifact.safeParse(raw);
  if (!parsed.success) return { ok: false, reason: 'result failed schema validation' };
  const a = parsed.data;
  if (!a.repo || !a.head_sha) {
    return { ok: false, reason: 'artifact predates verification fields — update CI config' };
  }
  if (!same(run.repo_full_name, installation.repo)) {
    return { ok: false, reason: 'run repository does not match the installation' };
  }
  if (run.event !== 'pull_request') return { ok: false, reason: 'run event is not pull_request' };
  if (run.path !== WORKFLOW_PATH) return { ok: false, reason: 'run workflow path is not the DevDigest workflow' };
  if (!same(a.repo, installation.repo)) {
    return { ok: false, reason: 'artifact repository does not match the installation' };
  }
  if (a.head_sha !== run.head_sha.toLowerCase()) {
    return { ok: false, reason: 'artifact head SHA does not match the run' };
  }
  if (run.pr_numbers.length > 0 && (a.pr_number == null || !run.pr_numbers.includes(a.pr_number))) {
    return { ok: false, reason: 'artifact PR number is not associated with the run' };
  }
  return { ok: true, artifact: a };
}
