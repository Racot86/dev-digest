/** Tunables for the PR Brief feature. */

/** Estimated-token ceiling for the model input (`ceil(chars / 4)`). */
export const BRIEF_INPUT_BUDGET_TOKENS = 8000;
export const MAX_RISKS = 8;
export const MAX_FOCUS = 8;
export const SUMMARY_MAX_CHARS = 600;
/** Hard abort for the single model call. */
export const BRIEF_MODEL_TIMEOUT_MS = 60_000;
export const ISSUE_BODY_MAX_CHARS = 4000;
/** Changed symbols kept once callers are exhausted and the input is still over budget. */
export const CHANGED_SYMBOLS_KEEP = 50;
/** Title is always sent; cap it so a pathological title cannot eat the budget. */
export const TITLE_MAX_CHARS = 300;
export const GENERATE_RATE_LIMIT = { max: 10, timeWindow: '1 minute' } as const;
/** Cap for any single-line untrusted field (symbol name, path, caller name, missing source). */
export const FIELD_MAX_CHARS = 200;
