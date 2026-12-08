import type { EvalAgentConfigSnapshot, EvalCompare, EvalRun } from '@devdigest/shared';

/** Pure run comparison (type-only imports). */

export interface CompareCase {
  id: string;
  name: string;
  /** `caseContentHash` of the frozen case. */
  hash: string;
}

export interface CompareResult {
  frozen_case_id: string;
  passed: boolean;
  errored: boolean;
}

export interface CompareSide {
  run: EvalRun;
  config: EvalAgentConfigSnapshot;
  cases: CompareCase[];
  results: CompareResult[];
}

const delta = (a: number | null | undefined, b: number | null | undefined): number | null =>
  a == null || b == null ? null : b - a;

/** Deltas run older -> newer (sides are ordered by `started_at`); rate deltas are fractions. */
export function compareRuns(x: CompareSide, y: CompareSide): EvalCompare {
  const [a, b] = x.run.started_at <= y.run.started_at ? [x, y] : [y, x];
  const warnings: string[] = [];

  const sameDataset = a.run.dataset_version === b.run.dataset_version;
  const aCases = new Map(a.cases.map((c) => [c.id, c]));
  const bCases = new Map(b.cases.map((c) => [c.id, c]));
  const dataset_diff = {
    added: [...bCases.keys()].filter((id) => !aCases.has(id)).sort(),
    removed: [...aCases.keys()].filter((id) => !bCases.has(id)).sort(),
    changed: [...bCases.keys()]
      .filter((id) => aCases.has(id) && aCases.get(id)!.hash !== bCases.get(id)!.hash)
      .sort(),
  };
  if (!sameDataset) {
    warnings.push('Case sets differ between the runs: deltas are not like-for-like.');
  }

  for (const [label, s] of [['A', a], ['B', b]] as const) {
    if (s.run.status !== 'done') {
      warnings.push(`Run ${label} is ${s.run.status}, not done: no deltas.`);
    }
    const n = s.run.metrics?.cases_errored ?? s.results.filter((r) => r.errored).length;
    if (n > 0) warnings.push(`Run ${label} is a partial run: ${n} errored.`);
  }

  const bothDone = a.run.status === 'done' && b.run.status === 'done';
  const ma = bothDone ? a.run.metrics : null;
  const mb = bothDone ? b.run.metrics : null;
  const deltas = {
    recall: delta(ma?.recall, mb?.recall),
    precision: delta(ma?.precision, mb?.precision),
    grounding_pass_rate: delta(ma?.grounding_pass_rate, mb?.grounding_pass_rate),
    invalid_citation_count: delta(ma?.invalid_citation_count, mb?.invalid_citation_count),
    cost_usd: bothDone ? delta(a.run.cost_usd, b.run.cost_usd) : null,
  };

  const aSkills = new Map(a.config.skills.map((s) => [s.id, s]));
  const bSkills = new Map(b.config.skills.map((s) => [s.id, s]));
  const skills_diff = {
    added: [...bSkills.values()].filter((s) => !aSkills.has(s.id)).map((s) => s.name),
    removed: [...aSkills.values()].filter((s) => !bSkills.has(s.id)).map((s) => s.name),
    version_changed: [...bSkills.values()]
      .filter((s) => aSkills.has(s.id) && aSkills.get(s.id)!.version !== s.version)
      .map((s) => s.name),
  };

  // Flips: only frozen case ids scored (not errored) in BOTH runs.
  const aRes = new Map(a.results.filter((r) => !r.errored).map((r) => [r.frozen_case_id, r]));
  const flipped_cases = b.results
    .filter((r) => !r.errored && aRes.has(r.frozen_case_id))
    .filter((r) => aRes.get(r.frozen_case_id)!.passed !== r.passed)
    .map((r) => ({
      case_id: r.frozen_case_id,
      name: bCases.get(r.frozen_case_id)?.name ?? aCases.get(r.frozen_case_id)?.name ?? r.frozen_case_id,
      a_passed: aRes.get(r.frozen_case_id)!.passed,
      b_passed: r.passed,
    }));

  return {
    a: a.run,
    b: b.run,
    same_dataset: sameDataset,
    dataset_diff,
    deltas,
    system_prompt: { a: a.config.system_prompt, b: b.config.system_prompt },
    skills_diff,
    flipped_cases,
    warnings,
  };
}
