import { createHash } from 'node:crypto';
import type { FrozenCase } from './types.js';

/** Pure version hashes. Canonical JSON (sorted keys) -> sha256 -> short hex. */

const SHORT = 16;

function canonical(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[k];
      if (v !== undefined) out[k] = sortKeys(v);
    }
    return out;
  }
  return value;
}

const sha = (s: string): string => createHash('sha256').update(s).digest('hex').slice(0, SHORT);

/** Content hash of one case: expectation + input. `id`, `name`, `notes` never reach the model. */
export function caseContentHash(c: FrozenCase): string {
  return sha(
    canonical({
      expectation_kind: c.expectation_kind,
      file: c.file,
      start_line: c.start_line,
      end_line: c.end_line,
      severity: c.severity ?? null,
      category: c.category ?? null,
      input: c.input,
    }),
  );
}

/** Order-independent hash of the frozen case set. */
export function datasetVersion(cases: FrozenCase[]): string {
  return sha(canonical(cases.map(caseContentHash).sort()));
}

/** Hash of the system prompt plus the ORDERED enabled skill bodies. */
export function promptVersion(systemPrompt: string, skillBodies: string[]): string {
  return sha(canonical({ system_prompt: systemPrompt, skills: skillBodies }));
}
