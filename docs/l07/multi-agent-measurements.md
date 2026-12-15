# Multi-Agent Review — 1 agent vs 3 agents (measured)

Same PR, same model, measured on the isolated stack (DB `devdigest_review`, API 3102), 2026-12-15.
PR: `acme/payments-api#482` "Add rate limiting to public API endpoints" (seed data). Model: `deepseek/deepseek-v4-flash` via OpenRouter.
Numbers come from `GET /multi-agent-runs/:id` and `agent_runs.ran_at/duration_ms` — not estimated.

| Run | Agents | Wall-clock (first start → last finish) | Tokens in / out | Cost (USD) | Findings | Groups (conflicts) |
|---|---|---|---|---|---|---|
| 1 agent | Security | 5.16 s | 3,462 / 397 | 0.000383 | 1 | 1 (0) |
| 3 agents | Security, General, Performance | 5.45 s | 10,087 / 798 | 0.000972 | 2 | 1 (1) |

Per agent in the 3-agent run: Security 5.45 s · $0.000138 · 1 finding; General 4.24 s · $0.000480 · 1 finding; Performance 2.18 s · $0.000353 · 0 findings.

Observations
- Parallel fan-out: 3 agents took 1.06× the wall-clock of 1 agent (the slowest agent sets the time), not 3×.
- Cost grew 2.5× and input tokens 2.9× — each agent gets its own prompt with the full diff.
- The Security and General findings on `src/config.ts:12` (hardcoded Stripe key) were grouped into one location; Performance did not flag it, so it is shown under "Where agents disagree" as "did not flag".
- Cost of the same Security agent differed between the two runs ($0.000383 vs $0.000138) at identical input tokens — provider-side caching/pricing variance, reported as measured.
