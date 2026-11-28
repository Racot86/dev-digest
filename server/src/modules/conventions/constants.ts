/** Tunables for the Conventions Extractor. */

/** How many ranked source files `repoIntel.getConventionSamples()` is asked for. */
export const SAMPLE_COUNT = 12;

/**
 * Repo config files that encode conventions explicitly. Read when present, in
 * this order; missing ones are skipped. Chosen by code — never by the model.
 */
export const CONFIG_FILES = [
  'package.json',
  'tsconfig.json',
  'tsconfig.base.json',
  '.eslintrc',
  '.eslintrc.json',
  '.eslintrc.js',
  '.eslintrc.cjs',
  'eslint.config.js',
  'eslint.config.mjs',
  'eslint.config.ts',
  '.prettierrc',
  '.prettierrc.json',
  'prettier.config.js',
  '.editorconfig',
] as const;

/** Config files are looked up at the repo root and in at most this many package folders. */
export const MAX_CONFIG_ROOTS = 3;

/** Per-file cap on what goes into the prompt (the full file is kept for grounding). */
export const MAX_FILE_LINES = 160;
export const MAX_FILE_CHARS = 6_000;

/** Upper bound on candidates accepted from one model answer. */
export const MAX_CANDIDATES = 20;

/** Bounds on the model's free text, enforced by code after the call. */
export const MAX_RULE_CHARS = 300;
export const MAX_SNIPPET_LINES = 12;
export const MAX_SNIPPET_CHARS = 1_500;

/** A snippet shorter than this (non-whitespace chars) proves nothing. */
export const MIN_SNIPPET_CHARS = 8;

/** `schemaName` of the single structured call (also the key for `structuredBySchema` in tests). */
export const EXTRACTION_SCHEMA_NAME = 'ConventionExtraction';

/** Default name of the skill assembled from accepted conventions. */
export const DEFAULT_SKILL_NAME = 'repo-conventions';

/** Upper bound on a skill body saved from the modal. */
export const MAX_SKILL_BODY_CHARS = 50_000;
