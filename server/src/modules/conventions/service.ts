import type {
  ConventionCandidate,
  ConventionExtractResult,
  ConventionSkillDraft,
  Skill,
} from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { AppError, ExternalServiceError, NotFoundError, ValidationError } from '../../platform/errors.js';
import { resolveFeatureModel } from '../settings/feature-models.js';
import { toSkillDto } from '../skills/helpers.js';
import { ConventionsRepository, type ConventionStatusValue } from './repository.js';
import { EXTRACTION_SCHEMA_NAME, SAMPLE_COUNT } from './constants.js';
import {
  ConventionExtraction,
  buildExtractionMessages,
  buildSkillDraft,
  configCandidates,
  groundCandidates,
  ruleKey,
  toCandidateDto,
  type SampledFile,
} from './helpers.js';

export interface CreateConventionSkillInput {
  name: string;
  description: string;
  body: string;
  convention_ids: string[];
}

/** Highest confidence first; ties keep a stable, readable order. */
function byConfidence(a: ConventionCandidate, b: ConventionCandidate): number {
  return b.confidence - a.confidence || a.rule.localeCompare(b.rule);
}

/**
 * Conventions Extractor. Code picks the files and checks the evidence; the
 * model is asked exactly once per run, only to phrase candidate rules.
 */
export class ConventionsService {
  private repo: ConventionsRepository;

  constructor(private container: Container) {
    this.repo = new ConventionsRepository(container.db);
  }

  private async requireRepo(workspaceId: string, repoId: string) {
    const repo = await this.repo.getRepo(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repository not found');
    return repo;
  }

  async list(workspaceId: string, repoId: string): Promise<ConventionCandidate[]> {
    await this.requireRepo(workspaceId, repoId);
    const rows = await this.repo.listByRepo(workspaceId, repoId);
    return rows.map(toCandidateDto).sort(byConfidence);
  }

  /**
   * Files for one run, chosen WITHOUT the model: the top-ranked sources from
   * repo-intel plus whichever known config files exist. Unreadable → skipped.
   */
  private async sampleFiles(
    repoId: string,
    ref: { owner: string; name: string },
  ): Promise<SampledFile[]> {
    const ranked = await this.container.repoIntel.getConventionSamples(repoId, SAMPLE_COUNT);
    const paths = [...new Set([...ranked, ...configCandidates(ranked)])];
    const files: SampledFile[] = [];
    for (const path of paths) {
      try {
        const content = await this.container.git.readFile(ref, path);
        if (content.trim()) files.push({ path, content });
      } catch {
        // missing config / unreadable file — not part of the sample
      }
    }
    return files;
  }

  async extract(workspaceId: string, repoId: string): Promise<ConventionExtractResult> {
    const repo = await this.requireRepo(workspaceId, repoId);
    const files = await this.sampleFiles(repoId, { owner: repo.owner, name: repo.name });
    if (files.length === 0) {
      throw new ValidationError(
        'No files to analyse: the repository is not cloned or not indexed yet. Wait for indexing to finish and retry.',
      );
    }

    const { provider, model } = await resolveFeatureModel(this.container, workspaceId, 'conventions');
    const llm = await this.container.llm(provider);
    // The ONLY model call of a run. A provider failure or an answer that does
    // not fit the schema is reported as a 502 the UI can show; nothing is
    // written, so the previous candidates stay as they were.
    const result = await llm
      .completeStructured({
        model,
        schema: ConventionExtraction,
        schemaName: EXTRACTION_SCHEMA_NAME,
        messages: buildExtractionMessages(repo.fullName, files),
        temperature: 0.1,
        maxRetries: 1,
      })
      .catch((err: unknown) => {
        if (err instanceof AppError) throw err;
        throw new ExternalServiceError(
          `The model call failed (${provider}/${model}). Check the Conventions model in Settings → Feature Models and retry.`,
        );
      });

    const existing = await this.repo.listByRepo(workspaceId, repoId);
    const decided = new Set(
      existing.filter((r) => r.status !== 'pending').map((r) => ruleKey(r.rule)),
    );
    const proposed = result.data.conventions;
    const outcome = groundCandidates(
      proposed,
      new Map(files.map((f) => [f.path, f.content])),
      decided,
    );

    await this.repo.replacePending(
      workspaceId,
      repoId,
      outcome.grounded.map((c) => ({
        rule: c.rule,
        evidencePath: c.evidence_path,
        evidenceSnippet: c.evidence_snippet,
        confidence: c.confidence,
        evidenceStartLine: c.startLine,
        evidenceEndLine: c.endLine,
      })),
    );

    return {
      candidates: await this.list(workspaceId, repoId),
      stats: {
        sampled_files: files.length,
        proposed: proposed.length,
        grounded: outcome.grounded.length,
        dropped_ungrounded: outcome.droppedUngrounded,
        dropped_duplicate: outcome.droppedDuplicate,
        model: result.model,
      },
    };
  }

  async update(
    workspaceId: string,
    id: string,
    patch: { rule?: string; status?: ConventionStatusValue },
  ): Promise<ConventionCandidate> {
    const row = await this.repo.update(workspaceId, id, patch);
    if (!row) throw new NotFoundError('Convention not found');
    return toCandidateDto(row);
  }

  /** Draft from accepted candidates only; `ids` narrows it (several skills from one scan). */
  async skillDraft(
    workspaceId: string,
    repoId: string,
    ids?: string[],
  ): Promise<ConventionSkillDraft> {
    const repo = await this.requireRepo(workspaceId, repoId);
    const accepted = (await this.repo.listAccepted(workspaceId, repoId, ids)).map(toCandidateDto);
    if (accepted.length === 0) {
      throw new ValidationError('Accept at least one convention before creating a skill.');
    }
    return buildSkillDraft(repo.fullName, accepted.sort(byConfidence));
  }

  /**
   * Save the (possibly edited) draft as a Skill through the shared skills
   * repository. The ids are re-checked here: only accepted candidates of this
   * repo may back a skill, whatever the client sent.
   */
  async createSkill(
    workspaceId: string,
    repoId: string,
    input: CreateConventionSkillInput,
  ): Promise<Skill> {
    await this.requireRepo(workspaceId, repoId);
    const accepted = await this.repo.listAccepted(workspaceId, repoId, input.convention_ids);
    if (accepted.length === 0 || accepted.length !== new Set(input.convention_ids).size) {
      throw new ValidationError('A skill can only be built from accepted conventions of this repository.');
    }
    const row = await this.container.skillsRepo.insert({
      workspaceId,
      name: input.name,
      description: input.description,
      type: 'convention',
      source: 'extracted',
      body: input.body,
      evidenceFiles: [...new Set(accepted.map((c) => c.evidencePath).filter((p): p is string => !!p))],
    });
    return toSkillDto(row);
  }
}
