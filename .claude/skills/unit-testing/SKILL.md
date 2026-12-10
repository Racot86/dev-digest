---
name: unit-testing
description: Rules for writing hermetic vitest unit tests (`*.test.ts`) in DevDigest — fixed clock, cleanup after every test, mocks only at I/O boundaries, LLM through a fake provider, no snapshots of dynamic output, and a contract comment before every assertion. Use when writing, extending or reviewing a plain `*.test.ts` unit test in server/, reviewer-core/ or client/. NOT for `*.it.test.ts` integration tests (real Postgres) or React component specifics (use react-testing-library).
---

# Unit testing (hermetic `*.test.ts`)

These rules apply to ordinary unit tests — files named `*.test.ts` / `*.test.tsx`. Integration
tests (`*.it.test.ts`, real Postgres through testcontainers) follow their own rules and are out of
scope here.

A unit test must give the same result on every machine, at any time, in any order. Each rule below
exists to keep it that way.

## 1. Fixed clock

Code that reads the current time is tested against a frozen clock, never the real one.

- Call `vi.useFakeTimers()` and pin the date with `vi.setSystemTime(new Date("2026-01-15T12:00:00Z"))`
  (any fixed ISO date) before the code under test runs.
- Never call `Date.now()`, `new Date()` without an argument, or `Math.random()` in a test body.
  Build dates from fixed ISO strings and ids from seeded fixtures.
- Advance time explicitly (`vi.advanceTimersByTime(ms)` / `vi.setSystemTime(...)`) to test
  timeouts, retries and back-off.

```ts
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-15T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});
```

## 2. Clean up after every test

Every resource a test opens is released in `afterEach` (or `afterAll` for suite-wide resources):

- fake timers → `vi.useRealTimers()` in `afterEach`;
- spies and mocks → `vi.restoreAllMocks()` in `afterEach`;
- stubbed globals / env → `vi.unstubAllGlobals()` / `vi.unstubAllEnvs()`;
- anything else (temp dirs, servers) → closed or removed.

No state may leak from one test into the next; tests must pass in any order and in isolation.

## 3. Mock only I/O boundaries

Prefer real objects. Replace only what crosses the process boundary: network (`fetch`, HTTP
clients), the clock, the filesystem, child processes, and adapters that are not implemented.

- Never mock the unit under test, or the module it lives in.
- Never mock pure helpers the unit calls — run them for real.
- Inject fakes through the unit's parameters or the DI container (`ContainerOverrides` in server/)
  rather than `vi.mock` of internal modules where you can.

## 4. LLM calls go through a fake provider

Code that talks to a model is tested with a fake `LLMProvider` (for example `FakeLlmProvider` /
`MockLLMProvider`) injected at the provider interface — never a real model, never a network call.

- Assert on the **parsed structure** of the result: fields, types, counts, ordering.
- Never assert on raw model text or exact generated wording.
- Prompt quality is an eval concern (see `evals/`), not a unit-test concern.

## 5. No snapshots of dynamic output

Do not use `toMatchSnapshot()` / `toMatchInlineSnapshot()` for output that contains model text,
timestamps, generated ids or anything else that varies. Use `toEqual` / `toMatchObject` with
`expect.any(String)` / `expect.any(Number)` for the varying parts.

## 6. A contract comment before every assertion

Directly above each `expect(...)`, write a one-line comment that states the expected behaviour in
plain words — what must be true and why — not what the code currently returns.

```ts
// an open review created exactly 7 days ago is already stale
expect(isReviewStale(review)).toBe(true);
```

The rule is one comment per `expect`, not one per test or per block. When a test asserts, acts,
then asserts again, the later `expect` needs its own comment saying what changed — a comment at
the top of the `it` does not cover it:

```ts
// a fresh open review is not stale yet
expect(isReviewStale(review)).toBe(false);

vi.advanceTimersByTime(7 * DAY_MS);
// after the clock passes the 7-day mark, the same review becomes stale
expect(isReviewStale(review)).toBe(true);
```

Before finishing, scan the file: the line directly above every `expect(` must be a `//` comment.

If you cannot state the contract, do not assert current behaviour. Leave
`// TODO: contract unclear — skipping assertion` instead. This keeps tests from becoming
tautological copies of the implementation.

## Checklist before finishing

- [ ] clock frozen with `vi.useFakeTimers()` + `vi.setSystemTime(...)` wherever time matters
- [ ] `vi.useRealTimers()` / `vi.restoreAllMocks()` in `afterEach`
- [ ] only I/O boundaries mocked; the unit under test runs for real
- [ ] model calls through a fake provider, assertions on structure
- [ ] no snapshots of dynamic output
- [ ] a behaviour comment directly above every `expect` — including the second and later `expect` in the same test
- [ ] the suite passes: `pnpm test` (or `pnpm exec vitest run <file>`) in the package you touched
