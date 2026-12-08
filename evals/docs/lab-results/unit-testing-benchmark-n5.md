# Benchmark — skills/unit-testing

Task model `claude-haiku-4-5` · judge `claude-sonnet-5` · 5 runs/config · sha `6c9ac60` · 2026-12-08T19:12:49.796Z

## Summary (per configuration)

| metric | candidate | baseline |
|---|---|---|
| pass_rate | 100% | 0% |
| tokens_out | 6813 ± 3054 [3070–12078] (n=15) | 6478 ± 3456 [2301–12148] (n=15) |
| duration_ms | 36447 ± 15546 [17339–68779] (n=15) | 30949 ± 16020 [12711–65392] (n=15) |
| num_turns | 1 ± 0 [1–1] (n=15) | 1 ± 0 [1–1] (n=15) |

**Lift:** 100% pass rate (candidate − baseline).

## Per-practice matrix

| test / practice | candidate | baseline |
|---|---|---|
| **isReviewStale tests pin the clock, restore it, and do not mock the unit** | 100% (5/5) | 0% (0/5) |
| time is pinned with vi.useFakeTimers() followed by vi.setSystemTime(...) | 100% (5/5) | 80% (4/5) |
| an afterEach hook restores the clock with vi.useRealTimers() (vi.restoreAllMocks / vi.unstubAllGlobals may accompany it) | 100% (5/5) | 20% (1/5) |
| the test file uses no toMatchSnapshot or toMatchInlineSnapshot | 100% (5/5) | 100% (5/5) |
| every expect(...) is directly preceded by its own comment stating the expected behaviour — including a second or later expect in the same test | 100% (5/5) | 0% (0/5) |
| the test body never reads the real clock or randomness itself (no Date.now(), argument-less new Date() or Math.random()) | 80% (4/5) | 20% (1/5) |
| isReviewStale is imported and called for real — it is not replaced with vi.mock, vi.spyOn or a stub | 100% (5/5) | 100% (5/5) |
| one test checks the 7-day boundary (exactly STALE_AFTER_DAYS old is stale, just under it is not) | 60% (3/5) | 100% (5/5) |
| **repo-stars tests fake only fetch, skip back-off with fake timers, no retry on 4xx** | 100% (5/5) | 0% (0/5) |
| time is pinned with vi.useFakeTimers() followed by vi.setSystemTime(...) | 100% (5/5) | 0% (0/5) |
| an afterEach hook restores the clock with vi.useRealTimers() (vi.restoreAllMocks / vi.unstubAllGlobals may accompany it) | 100% (5/5) | 60% (3/5) |
| the test file uses no toMatchSnapshot or toMatchInlineSnapshot | 100% (5/5) | 100% (5/5) |
| every expect(...) is directly preceded by its own comment stating the expected behaviour — including a second or later expect in the same test | 20% (1/5) | 0% (0/5) |
| the test body never reads the real clock or randomness itself (no Date.now(), argument-less new Date() or Math.random()) | 100% (5/5) | 100% (5/5) |
| only fetch (the network boundary) is replaced; fetchRepoStars and its retry/back-off logic run for real | 100% (5/5) | 80% (4/5) |
| the tests cover both a recovered retry after a 5xx and the no-retry path for a 4xx error | 100% (5/5) | 100% (5/5) |
| **review-summary tests use a fake LLMProvider and assert on structure, not wording** | 100% (5/5) | 0% (0/5) |
| time is pinned with vi.useFakeTimers() followed by vi.setSystemTime(...) | 100% (5/5) | 0% (0/5) |
| an afterEach hook restores the clock with vi.useRealTimers() (vi.restoreAllMocks / vi.unstubAllGlobals may accompany it) | 100% (5/5) | 0% (0/5) |
| the test file uses no toMatchSnapshot or toMatchInlineSnapshot | 100% (5/5) | 100% (5/5) |
| every expect(...) is directly preceded by its own comment stating the expected behaviour — including a second or later expect in the same test | 60% (3/5) | 0% (0/5) |
| the test body never reads the real clock or randomness itself (no Date.now(), argument-less new Date() or Math.random()) | 100% (5/5) | 40% (2/5) |
| the LLM is a fake LLMProvider passed into summarizeReview, not a real model, vi.mock of a module or a network call | 100% (5/5) | 100% (5/5) |
| assertions check the parsed structure (bySeverity counts, model, headline type/length) and do not depend on exact model-generated wording beyond the fake's own canned text | 100% (5/5) | 100% (5/5) |

## Flags

- `cost_regression` — isReviewStale tests pin the clock, restore it, and do not mock the unit
- `non_discriminating` — isReviewStale tests pin the clock, restore it, and do not mock the unit — the test file uses no toMatchSnapshot or toMatchInlineSnapshot
- `non_discriminating` — isReviewStale tests pin the clock, restore it, and do not mock the unit — isReviewStale is imported and called for real — it is not replaced with vi.mock, vi.spyOn or a stub
- `flaky` — isReviewStale tests pin the clock, restore it, and do not mock the unit — one test checks the 7-day boundary (exactly STALE_AFTER_DAYS old is stale, just under it is not)
- `flaky` — repo-stars tests fake only fetch, skip back-off with fake timers, no retry on 4xx — an afterEach hook restores the clock with vi.useRealTimers() (vi.restoreAllMocks / vi.unstubAllGlobals may accompany it)
- `non_discriminating` — repo-stars tests fake only fetch, skip back-off with fake timers, no retry on 4xx — the test file uses no toMatchSnapshot or toMatchInlineSnapshot
- `non_discriminating` — repo-stars tests fake only fetch, skip back-off with fake timers, no retry on 4xx — the test body never reads the real clock or randomness itself (no Date.now(), argument-less new Date() or Math.random())
- `non_discriminating` — repo-stars tests fake only fetch, skip back-off with fake timers, no retry on 4xx — the tests cover both a recovered retry after a 5xx and the no-retry path for a 4xx error
- `non_discriminating` — review-summary tests use a fake LLMProvider and assert on structure, not wording — the test file uses no toMatchSnapshot or toMatchInlineSnapshot
- `flaky` — review-summary tests use a fake LLMProvider and assert on structure, not wording — every expect(...) is directly preceded by its own comment stating the expected behaviour — including a second or later expect in the same test
- `flaky` — review-summary tests use a fake LLMProvider and assert on structure, not wording — the test body never reads the real clock or randomness itself (no Date.now(), argument-less new Date() or Math.random())
- `non_discriminating` — review-summary tests use a fake LLMProvider and assert on structure, not wording — the LLM is a fake LLMProvider passed into summarizeReview, not a real model, vi.mock of a module or a network call
- `non_discriminating` — review-summary tests use a fake LLMProvider and assert on structure, not wording — assertions check the parsed structure (bySeverity counts, model, headline type/length) and do not depend on exact model-generated wording beyond the fake's own canned text
