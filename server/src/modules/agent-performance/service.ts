import type { AgentPerformanceReport, AgentStatsReport, PeriodQuery } from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import { buildAgentStats, buildPerformanceReport } from './aggregate.js';
import { resolvePeriod } from './period.js';
import type { PerformanceReader } from './repository.js';

/** Read-only: never starts a run and never calls a model. */
export class PerformanceService {
  constructor(
    private readonly repo: PerformanceReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async report(workspaceId: string, query: PeriodQuery): Promise<AgentPerformanceReport> {
    const { window, info } = resolvePeriod(query, this.now());
    const [agents, runs, decisions] = await Promise.all([
      this.repo.listAgents(workspaceId),
      this.repo.listRuns(workspaceId, window),
      this.repo.listDecisions(workspaceId, window),
    ]);
    return buildPerformanceReport({ agents, runs, decisions, period: info });
  }

  async agentStats(workspaceId: string, agentId: string, query: PeriodQuery): Promise<AgentStatsReport> {
    const agent = await this.repo.getAgent(workspaceId, agentId);
    if (!agent) throw new NotFoundError('Agent not found');
    const { window, info } = resolvePeriod(query, this.now());
    const [runs, decisions] = await Promise.all([
      this.repo.listRuns(workspaceId, window, agentId),
      this.repo.listDecisions(workspaceId, window, agentId),
    ]);
    return buildAgentStats({ agent, runs, decisions, period: info });
  }
}
