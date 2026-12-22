import { WORKFLOW_TEMPLATE_VERSION } from './constants.js';

/**
 * Pure, deterministic generator of `.github/workflows/devdigest-review.yml`.
 *
 * Security properties (spec AC-21..AC-32) — keep in sync with the golden checks:
 *  - `on: pull_request` only, never `_target`; fork PRs skipped by the job `if`.
 *  - least-privilege `permissions`; actions pinned to full commit SHAs.
 *  - checkout is the BASE sha, so `.devdigest/**` + the runner can't be changed by the PR.
 *  - the only secret is `secrets.OPENROUTER_API_KEY`, in the runner step `env`.
 *  - no `${{ github.event.* }}` inside any `run:` — PR data reaches the runner via `env`.
 *  - no `continue-on-error`; artifact upload runs `if: always()`.
 */
export type PostAs = 'github_review' | 'pr_comment' | 'none';
export type Trigger = 'opened' | 'synchronize' | 'reopened';

export interface WorkflowInput {
  agentName: string;
  agentVersion: number;
  triggers: readonly Trigger[];
  postAs: PostAs;
}

const TRIGGER_ORDER: readonly Trigger[] = ['opened', 'synchronize', 'reopened'];
const POST_AS: readonly PostAs[] = ['github_review', 'pr_comment', 'none'];

const CHECKOUT = 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1';
const SETUP_NODE = 'actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0';
const UPLOAD_ARTIFACT = 'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2';

/** One-line, control-character-free text so a name can never break out of the header comment. */
function oneLine(text: string): string {
  return text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

export function generateWorkflow(input: WorkflowInput): string {
  if (!POST_AS.includes(input.postAs)) throw new Error(`invalid post_as: ${String(input.postAs)}`);
  const triggers = TRIGGER_ORDER.filter((t) => input.triggers.includes(t));
  const name = oneLine(input.agentName).replace(/"/g, "'");
  const version = Number.isInteger(input.agentVersion) ? input.agentVersion : 0;

  return `# DevDigest CI review — workflow template v${WORKFLOW_TEMPLATE_VERSION} — agent "${name}" v${version}
name: DevDigest review

on:
  pull_request:
    types: [${triggers.join(', ')}]

permissions:
  contents: read
  pull-requests: write

concurrency:
  group: devdigest-review-\${{ github.event.pull_request.number }}
  cancel-in-progress: true

jobs:
  review:
    if: github.event.pull_request.head.repo.full_name == github.repository
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - name: Checkout base ref
        uses: ${CHECKOUT}
        with:
          ref: \${{ github.event.pull_request.base.sha }}
          persist-credentials: false

      - name: Set up Node
        uses: ${SETUP_NODE}
        with:
          node-version: 22

      - name: Check DevDigest is installed
        id: guard
        run: |
          if [ -f .devdigest/runner/index.js ]; then
            echo "installed=true" >> "$GITHUB_OUTPUT"
          else
            echo "::notice::DevDigest is not installed on the base branch yet — skipping"
            echo "installed=false" >> "$GITHUB_OUTPUT"
          fi

      - name: Run DevDigest review
        if: steps.guard.outputs.installed == 'true'
        env:
          OPENROUTER_API_KEY: \${{ secrets.OPENROUTER_API_KEY }}
          GITHUB_TOKEN: \${{ github.token }}
          PR_NUMBER: \${{ github.event.pull_request.number }}
          DEVDIGEST_POST_AS: ${input.postAs}
        run: |
          if [ -z "$OPENROUTER_API_KEY" ]; then
            echo "::error::Repository secret OPENROUTER_API_KEY is not set. Add it under Settings > Secrets and variables > Actions."
            exit 1
          fi
          node .devdigest/runner/index.js

      - name: Upload result
        if: always() && steps.guard.outputs.installed == 'true'
        uses: ${UPLOAD_ARTIFACT}
        with:
          name: devdigest-result
          path: devdigest-result.json
          if-no-files-found: ignore
          retention-days: 30
`;
}
