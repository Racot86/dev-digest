/** Single source of truth for Export-to-CI: export (write) and ingest (read) share these. */
export const CI_BRANCH = 'devdigest/ci';
export const WORKFLOW_FILE = 'devdigest-review.yml';
export const WORKFLOW_PATH = '.github/workflows/devdigest-review.yml';
export const ARTIFACT_NAME = 'devdigest-result';
export const ARTIFACT_FILE = 'devdigest-result.json';
export const WORKFLOW_TEMPLATE_VERSION = 1;
export const MAX_ARTIFACT_ZIP_BYTES = 1_048_576;
export const MAX_RESULT_JSON_BYTES = 262_144;
export const MAX_WORKFLOW_BYTES = 65_536;
export const RUNS_PER_INSTALLATION = 20;
export const CI_RUNS_LIST_MAX = 200;
export const PR_TITLE = 'Add DevDigest CI review';
