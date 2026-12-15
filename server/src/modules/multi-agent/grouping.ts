import { createHash } from 'node:crypto';
import type { AgentColumn, FindingGroup, FindingGroupMember, GroupTake } from '@devdigest/shared';
import { severityRank } from './helpers.js';

/** Max line gap (inclusive) for two findings to be "the same spot". */
export const MAX_LINE_GAP = 3;
/** Title token-set similarity threshold. */
export const TITLE_JACCARD_MIN = 0.5;

interface Item {
  file: string;
  start: number;
  end: number;
  id: string;
  title: string;
  category: string;
  severity: FindingGroupMember['severity'];
  rationale: string;
  runId: string;
  agentId: string | null;
  agentName: string;
}

/** lowercase -> non-alphanumerics to spaces -> tokens longer than 2 chars. */
export function norm(s: string): Set<string> {
  const out = new Set<string>();
  for (const tok of s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ')) {
    if (tok.length > 2) out.add(tok);
  }
  return out;
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

function cmp(a: string | number, b: string | number): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function similar(a: Item, b: Item): boolean {
  const lo = Math.min(a.end, b.end);
  const hi = Math.max(a.start, b.start);
  if (hi - lo > MAX_LINE_GAP) return false;
  return a.category === b.category || jaccard(norm(a.title), norm(b.title)) >= TITLE_JACCARD_MIN;
}

function flatten(columns: AgentColumn[]): Item[] {
  const items: Item[] = [];
  for (const c of columns) {
    for (const f of c.findings) {
      items.push({
        file: f.file,
        start: f.start_line,
        end: f.end_line,
        id: f.id,
        title: f.title,
        category: f.category,
        severity: f.severity,
        rationale: f.rationale,
        runId: c.run_id,
        agentId: c.agent_id,
        agentName: c.agent_name,
      });
    }
  }
  return items.sort(
    (a, b) => cmp(a.file, b.file) || cmp(a.start, b.start) || cmp(a.end, b.end) || cmp(a.id, b.id),
  );
}

function cluster(items: Item[]): Item[][] {
  const parent = items.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (items[j]!.file !== items[i]!.file) break; // sorted by file
      if (similar(items[i]!, items[j]!)) parent[find(j)] = find(i);
    }
  }
  const buckets = new Map<number, Item[]>();
  items.forEach((it, i) => {
    const r = find(i);
    const b = buckets.get(r);
    if (b) b.push(it);
    else buckets.set(r, [it]);
  });
  return [...buckets.values()];
}

function buildTakes(columns: AgentColumn[], members: Item[]): GroupTake[] {
  const takes: GroupTake[] = [];
  for (const c of columns) {
    if (c.status !== 'done') continue;
    const mine = members.filter((m) => m.runId === c.run_id);
    const top = mine.sort(
      (a, b) => severityRank(b.severity) - severityRank(a.severity) || cmp(a.start, b.start) || cmp(a.id, b.id),
    )[0];
    takes.push({
      run_id: c.run_id,
      agent_id: c.agent_id,
      agent_name: c.agent_name,
      verdict: top ? top.severity : 'ignored',
      note: top ? top.title : '',
    });
  }
  return takes;
}

function toGroup(columns: AgentColumn[], members: Item[]): FindingGroup {
  const sorted = [...members].sort(
    (a, b) => severityRank(b.severity) - severityRank(a.severity) || cmp(a.start, b.start) || cmp(a.id, b.id),
  );
  const lead = sorted[0]!;
  const takes = buildTakes(columns, members);
  const severities = new Set(members.map((m) => m.severity));
  const key = createHash('sha1')
    .update(members.map((m) => m.id).sort().join(','))
    .digest('hex')
    .slice(0, 16);
  return {
    key,
    file: lead.file,
    start_line: Math.min(...members.map((m) => m.start)),
    end_line: Math.max(...members.map((m) => m.end)),
    title: lead.title,
    severity: lead.severity,
    members: members.map((m) => ({
      finding_id: m.id,
      run_id: m.runId,
      agent_id: m.agentId,
      agent_name: m.agentName,
      title: m.title,
      severity: m.severity,
      start_line: m.start,
      end_line: m.end,
      rationale: m.rationale,
    })),
    takes,
    is_conflict: takes.some((x) => x.verdict === 'ignored') || severities.size > 1,
  };
}

/**
 * Group similar findings across agent columns, on read. Pure and total: never
 * throws on odd input (no findings, end < start). Deterministic regardless of
 * input order.
 */
export function groupFindings(columns: AgentColumn[]): FindingGroup[] {
  const groups = cluster(flatten(columns)).map((m) => toGroup(columns, m));
  return groups.sort(
    (a, b) => cmp(a.file, b.file) || cmp(a.start_line, b.start_line) || cmp(a.key, b.key),
  );
}
