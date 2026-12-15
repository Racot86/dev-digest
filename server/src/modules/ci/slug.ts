/**
 * Slug derivation for exported files. The runner only accepts
 * `^[a-z0-9][a-z0-9_-]*$` (agent-runner/src/skills.ts), so every slug we emit
 * must match it — names with spaces, unicode, `..` or `/` are normalised here.
 */
export const SLUG_RE = /^[a-z0-9][a-z0-9_-]*$/;

export function toSlug(name: string, fallback = 'agent'): string {
  const slug = name
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return SLUG_RE.test(slug) ? slug : fallback;
}

/** One slug per name (same order); colliding slugs get `-2`, `-3`… suffixes. */
export function uniqueSlugs(names: readonly string[], fallback = 'skill'): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    const base = toSlug(name, fallback);
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    return slug;
  });
}
