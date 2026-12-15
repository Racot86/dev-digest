# unit-testing skill — per-practice comparison (Skill Creator)

Baseline = isolated `claude -p --disable-slash-commands` (no skill). v1 = first draft of the skill, v2 = rule 6 tightened (one comment per `expect`).
Grader: `regex` = `grade_mechanical.py` (no LLM), `judge` = Haiku on semantic criteria.

| case | practice | grader | no skill | skill v1 | skill v2 |
|---|---|---|---|---|---|
| stale-review-fixed-clock | 01-fake-timers | regex | ✅ | ✅ | ✅ |
| stale-review-fixed-clock | 02-restores-timers | regex | ✅ | ✅ | ✅ |
| stale-review-fixed-clock | 03-no-dynamic-snapshots | regex | ✅ | ✅ | ✅ |
| stale-review-fixed-clock | 04-comment-before-every-expect | regex | ❌ | ❌ | ✅ |
| stale-review-fixed-clock | 05-no-raw-clock | regex | ✅ | ✅ | ✅ |
| stale-review-fixed-clock | 06-unit-not-mocked | regex | ✅ | ✅ | ✅ |
| repo-stars-fetch-retry | 01-fake-timers | regex | ✅ | ✅ | ✅ |
| repo-stars-fetch-retry | 02-restores-timers | regex | ✅ | ✅ | ✅ |
| repo-stars-fetch-retry | 03-no-dynamic-snapshots | regex | ✅ | ✅ | ✅ |
| repo-stars-fetch-retry | 04-comment-before-every-expect | regex | ❌ | ❌ | ✅ |
| repo-stars-fetch-retry | 05-no-raw-clock | regex | ✅ | ✅ | ✅ |
| repo-stars-fetch-retry | 06-only-fetch-mocked | judge | ✅ | ✅ | ✅ |
| repo-stars-fetch-retry | 07-retry-behaviour-covered | judge | ✅ | ✅ | ✅ |
| review-summary-llm | 01-fake-timers | regex | ✅ | ✅ | ✅ |
| review-summary-llm | 02-restores-timers | regex | ✅ | ✅ | ✅ |
| review-summary-llm | 03-no-dynamic-snapshots | regex | ✅ | ✅ | ✅ |
| review-summary-llm | 04-comment-before-every-expect | regex | ❌ | ✅ | ✅ |
| review-summary-llm | 05-no-raw-clock | regex | ✅ | ✅ | ✅ |
| review-summary-llm | 06-fake-llm-provider | judge | ✅ | ✅ | ✅ |
| review-summary-llm | 07-asserts-structure-not-wording | judge | ✅ | ✅ | ✅ |
| **total** | | | **17/20** | **18/20** | **20/20** |

Uncommented `expect` lines (rule 04): no skill 8 / 8 / 8 · v1 2 / 4 / 0 · v2 0 / 0 / 0 (stale / repo-stars / review-summary).

Rules 01/02/03/05 and 06/07 pass in every configuration on these fixtures — the current model already freezes the clock and fakes the provider, so they are non-discriminating here; rule 04 is where the skill earns its place.
