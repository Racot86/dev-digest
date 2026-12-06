import type { SmartDiffRole } from '@devdigest/shared';
import { FALLBACK_ROLE, ROLE_RULES } from './constants.js';

/** Windows separators -> `/`, strip a leading `./`. */
function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.\//, '');
}

/**
 * Pure, deterministic path -> role classifier. First matching rule in
 * `ROLE_RULES` wins; unmatched paths fall back to `core`.
 */
export function classifyFile(path: string): SmartDiffRole {
  const p = normalizePath(path);
  for (const rule of ROLE_RULES) {
    if (rule.patterns.some((pattern) => pattern.re.test(p))) return rule.role;
  }
  return FALLBACK_ROLE;
}
