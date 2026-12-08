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

## Checklist before finishing

- [ ] `vi.useRealTimers()` / `vi.restoreAllMocks()` in `afterEach`
- [ ] only I/O boundaries mocked; the unit under test runs for real
- [ ] model calls through a fake provider, assertions on structure
- [ ] no snapshots of dynamic output
- [ ] the suite passes: `pnpm test` (or `pnpm exec vitest run <file>`) in the package you touched
