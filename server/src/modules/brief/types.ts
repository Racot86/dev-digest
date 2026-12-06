import type {
  BlastRadius,
  BriefMissingContext,
  Intent,
  SmartDiffRole,
} from '@devdigest/shared';

/** Internal interfaces shared by the brief module's files. Types only, no runtime code. */

/** A PR file as the brief sees it — deliberately has no patch/hunk field. */
export interface BriefFile {
  path: string;
  role: SmartDiffRole;
  additions: number;
  deletions: number;
  /** New-side changed line ranges `[start, end]` from hunk headers; never code. */
  ranges?: Array<[number, number]>;
}

export interface BriefSpecDoc {
  path: string;
  text: string;
}

export interface BriefLinkedIssue {
  title: string;
  body: string | null;
}

/** Everything the prompt builder may use. */
export interface BriefFactsInput {
  title: string;
  body: string | null;
  intent: Intent | null;
  files: BriefFile[];
  blast: BlastRadius | null;
  linkedIssue: BriefLinkedIssue | null;
  specs: BriefSpecDoc[];
  missing: BriefMissingContext[];
}

export interface BriefPr {
  id: string;
  repoId: string;
  owner: string;
  name: string;
  title: string;
  body: string | null;
  headSha: string;
  files: { path: string; additions: number; deletions: number; ranges?: Array<[number, number]> }[];
}

export interface BriefLogger {
  info(obj: Record<string, unknown>, msg?: string): void;
  warn(obj: Record<string, unknown>, msg?: string): void;
  debug?(obj: Record<string, unknown>, msg?: string): void;
}

export interface BriefFacts {
  collect(workspaceId: string, pr: BriefPr, log: BriefLogger): Promise<BriefFactsInput>;
}
