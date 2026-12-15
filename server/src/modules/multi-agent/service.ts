import type {
  AgentColumn,
  AgentRunEstimate,
  MultiAgentRun,
  MultiAgentRunListItem,
} from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { NotFoundError } from '../../platform/errors.js';
import { groupFindings } from './grouping.js';
import { deriveStatus, toFindingRecord, totalCost, totalDuration } from './helpers.js';
import { MultiAgentRepository, type RunRow } from './repository.js';

export type MultiAgentServiceContainer = Pick<Container, 'db'>;

const DELETED_AGENT = 'Deleted agent';
const COLUMN_STATUSES = ['done', 'failed', 'running', 'cancelled'] as const;

function columnStatus(s: string | null): AgentColumn['status'] {
  return (COLUMN_STATUSES as readonly (string | null)[]).includes(s)
    ? (s as AgentColumn['status'])
    : 'failed';
}

/** Read-side orchestration for multi-agent groups. */
export class MultiAgentService {
  private readonly repo: MultiAgentRepository;

  constructor(container: MultiAgentServiceContainer) {
    this.repo = new MultiAgentRepository(container.db);
  }

  async list(workspaceId: string, repoId: string): Promise<MultiAgentRunListItem[]> {
    const heads = await this.repo.listHeads(workspaceId, repoId);
    const runs = await this.repo.runStatuses(
      workspaceId,
      heads.map((h) => h.id),
    );
    const byGroup = new Map<string, (string | null)[]>();
    for (const r of runs) {
      const l = byGroup.get(r.groupId);
      if (l) l.push(r.status);
      else byGroup.set(r.groupId, [r.status]);
    }
    return heads.flatMap((h) => {
      const statuses = byGroup.get(h.id);
      if (!statuses?.length) return []; // drop groups with 0 runs
      return [
        {
          id: h.id,
          pr_id: h.prId,
          pr_number: h.prNumber,
          pr_title: h.prTitle,
          ran_at: h.ranAt.toISOString(),
          agent_count: statuses.length,
          status: deriveStatus(statuses),
        },
      ];
    });
  }

  async detail(workspaceId: string, id: string): Promise<MultiAgentRun> {
    const head = await this.repo.getHead(workspaceId, id);
    if (!head) throw new NotFoundError('Multi-agent run not found');
    const runs = await this.repo.groupRuns(workspaceId, id);
    const reviewIds = runs.flatMap((r) => (r.reviewId ? [r.reviewId] : []));
    const findingRows = await this.repo.findingsForReviews(reviewIds);
    const byReview = new Map<string, ReturnType<typeof toFindingRecord>[]>();
    for (const f of findingRows) {
      const l = byReview.get(f.reviewId);
      if (l) l.push(toFindingRecord(f));
      else byReview.set(f.reviewId, [toFindingRecord(f)]);
    }
    const columns = runs.map((r) => this.toColumn(r, r.reviewId ? (byReview.get(r.reviewId) ?? []) : []));
    return {
      id: head.id,
      pr_id: head.prId,
      pr_number: head.prNumber,
      pr_title: head.prTitle,
      repo_id: head.repoId,
      ran_at: head.ranAt.toISOString(),
      agent_count: columns.length,
      status: deriveStatus(runs.map((r) => r.status)),
      total_duration_ms: totalDuration(columns.map((c) => c.duration_ms)),
      total_cost_usd: totalCost(columns.map((c) => c.cost_usd)),
      columns,
      groups: groupFindings(columns),
    };
  }

  async estimates(workspaceId: string): Promise<AgentRunEstimate[]> {
    const [agentIds, samples] = await Promise.all([
      this.repo.workspaceAgentIds(workspaceId),
      this.repo.estimateSamples(workspaceId),
    ]);
    const byAgent = new Map<string, typeof samples>();
    for (const s of samples) {
      const l = byAgent.get(s.agentId);
      if (l) l.push(s);
      else byAgent.set(s.agentId, [s]);
    }
    return agentIds.map((agent_id) => {
      const rows = byAgent.get(agent_id) ?? [];
      const d = rows.flatMap((r) => (r.durationMs === null ? [] : [r.durationMs]));
      const c = rows.flatMap((r) => (r.costUsd === null ? [] : [r.costUsd]));
      return {
        agent_id,
        samples: rows.length,
        avg_duration_ms: d.length ? Math.round(d.reduce((a, b) => a + b, 0) / d.length) : null,
        avg_cost_usd: c.length ? c.reduce((a, b) => a + b, 0) / c.length : null,
      };
    });
  }

  private toColumn(r: RunRow, findings: AgentColumn['findings']): AgentColumn {
    return {
      run_id: r.runId,
      agent_id: r.agentId,
      agent_name: r.agentName ?? r.traceAgent ?? DELETED_AGENT,
      provider: r.provider,
      model: r.model,
      status: columnStatus(r.status),
      verdict: r.verdict,
      score: r.reviewScore ?? r.score,
      summary: r.summary,
      duration_ms: r.durationMs,
      cost_usd: r.costUsd,
      error: r.error,
      tokens_in: r.tokensIn,
      tokens_out: r.tokensOut,
      grounding: r.grounding,
      findings,
    };
  }
}
