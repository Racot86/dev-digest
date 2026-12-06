import type { BlastRadius, ReviewFocusItem, Risk } from '@devdigest/shared';
import { MAX_FOCUS, MAX_RISKS, SUMMARY_MAX_CHARS } from './constants.js';
import type { BriefModelOutput } from './schemas.js';

export interface GroundedBrief {
  summary: string;
  risks: Risk[];
  review_focus: ReviewFocusItem[];
  /** Items removed by validation (invalid paths/lines, empties, duplicates). Excludes cap overflow. */
  dropped: { risks: number; review_focus: number };
  /** Normalised paths the model named that are not in the PR or blast files (for logging). */
  droppedPaths: string[];
  /** Valid items discarded only because of the 8/8 cap. */
  capped: { risks: number; review_focus: number };
}

/** `\` → `/`, trim, strip repeated leading `./`. Does not touch absolute paths. */
export function normalisePath(p: string): string {
  let out = String(p ?? '').trim().replaceAll('\\', '/');
  while (out.startsWith('./')) out = out.slice(2);
  return out;
}

/** Set of paths the model may reference: PR files ∪ blast files. */
export function buildValidPaths(
  prFiles: ReadonlyArray<{ path: string }>,
  blast: BlastRadius | null,
): Set<string> {
  const set = new Set<string>();
  for (const f of prFiles) set.add(normalisePath(f.path));
  if (blast) {
    for (const s of blast.changed_symbols) set.add(normalisePath(s.file));
    for (const d of blast.downstream) {
      if (d.file) set.add(normalisePath(d.file));
      for (const c of d.callers) set.add(normalisePath(c.file));
    }
  }
  set.delete('');
  return set;
}

function cutSummary(raw: string): string {
  const s = raw.trim();
  if (s.length <= SUMMARY_MAX_CHARS) return s;
  let cut = s.slice(0, SUMMARY_MAX_CHARS);
  // do not leave half of a surrogate pair at the end
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
  return cut;
}

/** Cut (never drop) a model text field to `max` chars without splitting a surrogate pair. */
function cap(s: string, max: number): string {
  if (s.length <= max) return s;
  let out = s.slice(0, max);
  const last = out.charCodeAt(out.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) out = out.slice(0, -1);
  return out;
}

export const FIELD_CAPS = { title: 200, kind: 50, explanation: 2000, reason: 500 } as const;

export function groundModelOutput(out: BriefModelOutput, validPaths: ReadonlySet<string>): GroundedBrief {
  const droppedPaths = new Set<string>();
  let droppedRisks = 0;
  let droppedFocus = 0;

  const risks: Risk[] = [];
  for (const r of out.risks) {
    const refs: string[] = [];
    for (const ref of r.file_refs) {
      const n = normalisePath(ref);
      if (validPaths.has(n)) {
        if (!refs.includes(n)) refs.push(n);
      } else if (n) {
        droppedPaths.add(n);
      }
    }
    const title = cap(r.title.trim(), FIELD_CAPS.title);
    const explanation = cap(r.explanation.trim(), FIELD_CAPS.explanation);
    if (refs.length === 0 || !title || !explanation) {
      droppedRisks++;
      continue;
    }
    risks.push({
      kind: cap(r.kind.trim(), FIELD_CAPS.kind) || 'other',
      title,
      explanation,
      severity: r.severity,
      file_refs: refs,
    });
  }

  const focus: ReviewFocusItem[] = [];
  const seen = new Set<string>();
  for (const f of out.review_focus) {
    const file = normalisePath(f.file);
    const reason = cap(f.reason.trim(), FIELD_CAPS.reason);
    const lineOk = typeof f.line === 'number' && Number.isInteger(f.line) && f.line >= 1;
    if (!validPaths.has(file)) {
      if (file) droppedPaths.add(file);
      droppedFocus++;
      continue;
    }
    if (!lineOk || !reason) {
      droppedFocus++;
      continue;
    }
    const key = `${file}:${f.line}`;
    if (seen.has(key)) {
      droppedFocus++;
      continue;
    }
    seen.add(key);
    focus.push({ file, line: f.line as number, reason });
  }

  return {
    summary: cutSummary(out.summary),
    risks: risks.slice(0, MAX_RISKS),
    review_focus: focus.slice(0, MAX_FOCUS),
    dropped: { risks: droppedRisks, review_focus: droppedFocus },
    droppedPaths: [...droppedPaths],
    capped: {
      risks: Math.max(0, risks.length - MAX_RISKS),
      review_focus: Math.max(0, focus.length - MAX_FOCUS),
    },
  };
}
