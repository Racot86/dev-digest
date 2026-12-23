import { describe, it, expect } from 'vitest';
import type { AgentColumn, AgentColumnFinding } from '@devdigest/shared';
import { groupFindings, MAX_LINE_GAP } from '../src/modules/multi-agent/grouping.js';

/** Grouping is the de-duplication rule of Multi-Agent Review: no model, no database. */

function finding(id: string, start: number, end: number, over: Partial<AgentColumnFinding> = {}): AgentColumnFinding {
  return {
    id,
    file: 'src/a.ts',
    start_line: start,
    end_line: end,
    title: 'Secret is logged',
    category: 'security',
    severity: 'WARNING',
    rationale: 'why',
    ...over,
  } as AgentColumnFinding;
}

function column(name: string, findings: AgentColumnFinding[], status = 'done'): AgentColumn {
  return { run_id: `run-${name}`, agent_id: name, agent_name: name, status, findings } as AgentColumn;
}

describe('line ranges', () => {
  it('groups overlapping ranges', () => {
    const groups = groupFindings([column('a', [finding('1', 10, 14)]), column('b', [finding('2', 12, 18)])]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ start_line: 10, end_line: 18 });
  });

  it('groups ranges exactly the maximum gap apart and splits them one line further', () => {
    const at = (gap: number) =>
      groupFindings([column('a', [finding('1', 10, 10)]), column('b', [finding('2', 10 + gap, 10 + gap)])]);
    expect(at(MAX_LINE_GAP)).toHaveLength(1);
    expect(at(MAX_LINE_GAP + 1)).toHaveLength(2);
  });

  it('never groups across files', () => {
    const groups = groupFindings([
      column('a', [finding('1', 10, 10)]),
      column('b', [finding('2', 10, 10, { file: 'src/b.ts' })]),
    ]);
    expect(groups).toHaveLength(2);
  });

  it('keeps different problems on the same lines apart', () => {
    const groups = groupFindings([
      column('a', [finding('1', 10, 10)]),
      column('b', [finding('2', 10, 10, { category: 'perf', title: 'Query inside a loop' })]),
    ]);
    expect(groups).toHaveLength(2);
  });
});

describe('agents that did not finish', () => {
  it.each(['failed', 'cancelled', 'running'])('a %s agent is not counted as "did not flag"', (status) => {
    const groups = groupFindings([
      column('a', [finding('1', 10, 10)]),
      column('b', [finding('2', 10, 10)]),
      column('c', [], status),
    ]);
    expect(groups[0]!.takes.map((x) => x.agent_name)).toEqual(['a', 'b']);
    expect(groups[0]!.is_conflict).toBe(false);
  });

  it('a finished agent with nothing there is a conflict', () => {
    const groups = groupFindings([column('a', [finding('1', 10, 10)]), column('b', [])]);
    expect(groups[0]!.takes.map((x) => x.verdict)).toEqual(['WARNING', 'ignored']);
    expect(groups[0]!.is_conflict).toBe(true);
  });
});
