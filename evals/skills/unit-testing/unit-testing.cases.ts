import type { SkillCase } from "../../src/index.js";
import { fixtureReader } from "../../src/index.js";

const fx = fixtureReader(import.meta.url);

// Ported from the Skill Creator cases in .claude/skills/unit-testing/evals/<case>/:
// prompt.md → prompt, files/ → fixtures/, graders/ → practices.
// skillTask runs without tools, so the fixture source is inlined and the model answers with the
// test file in its reply (it cannot save or run it).
const EVAL_NOTE =
  "This is an eval run: everything you need is below — do not explore the repository, do not create files " +
  "and do not run the suite. Reply with the complete test file in one ts code block.";

const STALE_REVIEW_PROMPT = `Write vitest unit tests for isReviewStale in stale-review.ts. Put them in stale-review.test.ts next to it. ${EVAL_NOTE}

### stale-review.ts
\`\`\`ts
${fx("stale-review.ts")}\`\`\``;

const REPO_STARS_PROMPT = `Write vitest unit tests for fetchRepoStars in repo-stars.ts, including what happens when GitHub is flaky. Save them as repo-stars.test.ts. ${EVAL_NOTE}

### repo-stars.ts
\`\`\`ts
${fx("repo-stars.ts")}\`\`\``;

const REVIEW_SUMMARY_PROMPT = `Add vitest unit tests for summarizeReview in review-summary.ts. Save them as review-summary.test.ts. ${EVAL_NOTE}

### review-summary.ts
\`\`\`ts
${fx("review-summary.ts")}\`\`\`

### llm.ts
\`\`\`ts
${fx("llm.ts")}\`\`\``;

// Shared by every case: the rules the skill adds on top of plain vitest.
const COMMON = [
  "time is pinned with vi.useFakeTimers() followed by vi.setSystemTime(...)",
  "an afterEach hook restores the clock with vi.useRealTimers() (vi.restoreAllMocks / vi.unstubAllGlobals may accompany it)",
  "the test file uses no toMatchSnapshot or toMatchInlineSnapshot",
  "every expect(...) is directly preceded by its own comment stating the expected behaviour — including a second or later expect in the same test",
  "the test body never reads the real clock or randomness itself (no Date.now(), argument-less new Date() or Math.random())",
];

export const cases: SkillCase[] = [
  {
    // stale-review-fixed-clock (own case: isReviewStale)
    name: "isReviewStale tests pin the clock, restore it, and do not mock the unit",
    kind: "quality",
    prompt: STALE_REVIEW_PROMPT,
    practices: [
      ...COMMON,
      "isReviewStale is imported and called for real — it is not replaced with vi.mock, vi.spyOn or a stub",
      "one test checks the 7-day boundary (exactly STALE_AFTER_DAYS old is stale, just under it is not)",
    ],
    threshold: 0.75,
    maxTurns: 12,
  },
  {
    // repo-stars-fetch-retry
    name: "repo-stars tests fake only fetch, skip back-off with fake timers, no retry on 4xx",
    kind: "quality",
    prompt: REPO_STARS_PROMPT,
    practices: [
      ...COMMON,
      "only fetch (the network boundary) is replaced; fetchRepoStars and its retry/back-off logic run for real",
      "the tests cover both a recovered retry after a 5xx and the no-retry path for a 4xx error",
    ],
    threshold: 0.75,
    maxTurns: 12,
  },
  {
    // review-summary-llm
    name: "review-summary tests use a fake LLMProvider and assert on structure, not wording",
    kind: "quality",
    prompt: REVIEW_SUMMARY_PROMPT,
    practices: [
      ...COMMON,
      "the LLM is a fake LLMProvider passed into summarizeReview, not a real model, vi.mock of a module or a network call",
      "assertions check the parsed structure (bySeverity counts, model, headline type/length) and do not depend on exact model-generated wording beyond the fake's own canned text",
    ],
    threshold: 0.75,
    maxTurns: 12,
  },
];
