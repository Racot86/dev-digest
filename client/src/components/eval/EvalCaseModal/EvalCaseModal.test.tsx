import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { EvalCaseDraft, FindingRecord } from "@devdigest/shared";
import evalCase from "../../../../messages/en/evalCase.json";

const mocks = vi.hoisted(() => ({
  draft: undefined as unknown,
  create: vi.fn(),
  patch: vi.fn(),
  tryDraft: vi.fn(),
  trySaved: vi.fn(),
}));

// The header resolves the owning agent's name; no network in unit tests.
vi.mock("@/lib/hooks/agents", () => ({ useAgent: () => ({ data: { name: "Security Reviewer" } }) }));
vi.mock("@/lib/hooks/eval", () => ({
  useEvalCasePreview: () => ({ data: mocks.draft, isLoading: false, isError: false, error: null }),
  useCreateEvalCase: () => ({ isPending: false, mutate: mocks.create }),
  usePatchEvalCase: () => ({ isPending: false, mutate: mocks.patch }),
  useTryEvalCase: () => ({ isPending: false, mutate: mocks.tryDraft }),
  useTrySavedEvalCase: () => ({ isPending: false, mutate: mocks.trySaved }),
}));

import { ApiError } from "@/lib/api";
import { EvalCaseModal } from "./EvalCaseModal";

const DIFF = [
  "diff --git a/src/a.ts b/src/a.ts",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -1,3 +1,4 @@",
  " one",
  "-old",
  "+two",
  "+three",
  " four",
  "diff --git a/src/b.ts b/src/b.ts",
  "--- a/src/b.ts",
  "+++ b/src/b.ts",
  "@@ -1 +1 @@",
  "+<img src=x onerror=alert(1)>",
].join("\n");

const FID = "11111111-1111-4111-8111-111111111111";
const finding = (over: Partial<FindingRecord> = {}) =>
  ({ id: FID, severity: "CRITICAL", category: "bug", title: "T", file: "src/a.ts", start_line: 2, end_line: 3,
    rationale: "r", confidence: 0.9, review_id: "r1", accepted_at: "2024-01-01", dismissed_at: null, ...over }) as FindingRecord;

const draft = (over: Partial<EvalCaseDraft> = {}): EvalCaseDraft => ({
  agent_id: "a1", name: "Null deref", expectation_kind: "must_find", file: "src/a.ts", start_line: 2, end_line: 3,
  severity: "CRITICAL", category: "bug",
  input: { diff: DIFF, files: [
    { path: "src/a.ts", status: "modified", additions: 2, deletions: 1 },
    { path: "src/b.ts", status: "modified", additions: 1, deletions: 0 },
  ], meta: {} },
  source_finding_id: FID, source_pr_id: "p1", source_head_sha: "bbbbbbb1", status: "active", notes: null,
  pr_head_sha: "bbbbbbb1", reviewed_head_sha: "bbbbbbb1", head_sha_mismatch: false, narrowed_to_file: false, ...over,
});

function open(f = finding()) {
  const onClose = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ evalCase }}>
      <EvalCaseModal mode="fromFinding" finding={f} agentId="a1" onClose={onClose} />
    </NextIntlClientProvider>,
  );
  return onClose;
}

beforeEach(() => {
  mocks.create.mockReset();
  mocks.draft = draft();
});
afterEach(cleanup);

describe("EvalCaseModal", () => {
  it("accepted: sends nothing until Save, then an input-less active body with the edits; marks exactly the range", () => {
    open();
    expect(mocks.create).not.toHaveBeenCalled();
    // new-side lines 2..3 are "+two" and "+three" only (the deleted row has no new line)
    const hits = document.querySelectorAll('[data-expected="true"]');
    expect(Array.from(hits).map((n) => n.textContent)).toEqual(["2+two", "3+three"]);
    expect(screen.getByRole("note", { name: "expected range L2–L3" })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "renamed" } });
    fireEvent.change(screen.getByLabelText("Expectation"), { target: { value: "must_not_flag" } });
    fireEvent.change(screen.getByLabelText("Start line"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "WARNING" } });
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "perf" } });
    fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "n" } });
    expect(document.querySelectorAll('[data-expected="true"]')).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(mocks.create).toHaveBeenCalledTimes(1);
    const body = mocks.create.mock.calls[0]![0];
    expect(body).toEqual({ source: "finding", source_finding_id: FID, name: "renamed", expectation_kind: "must_not_flag",
      file: "src/a.ts", start_line: 3, end_line: 3, severity: "WARNING", category: "perf", notes: "n", status: "active" });
    expect(body).not.toHaveProperty("input");
  });

  it("dismissed: draft label, Save as draft -> draft, Confirm & save -> active; head mismatch shows both SHAs", () => {
    mocks.draft = draft({ expectation_kind: "must_not_flag", status: "draft", pr_head_sha: "aaaaaaa9", reviewed_head_sha: "bbbbbbb1", head_sha_mismatch: true });
    open(finding({ accepted_at: null, dismissed_at: "2024-01-02" }));
    expect(screen.getByText(/confirm it to include it in eval runs/i)).toBeInTheDocument();
    const warn = screen.getByText(/may not be the one the agent reviewed/i);
    expect(warn).toHaveTextContent("aaaaaaa");
    expect(warn).toHaveTextContent("bbbbbbb");

    fireEvent.click(screen.getByRole("button", { name: "Save as draft" }));
    expect(mocks.create.mock.calls[0]![0].status).toBe("draft");
    fireEvent.click(screen.getByRole("button", { name: "Confirm & save" }));
    expect(mocks.create.mock.calls[1]![0].status).toBe("active");
  });

  it("shows server 422 field errors inline, renders diff text literally, and Esc closes", () => {
    mocks.draft = draft({ file: "src/b.ts", start_line: 1, end_line: 1 });
    const onClose = open();
    expect(screen.getByText("+<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();

    mocks.create.mockImplementation((_b, opts) =>
      opts.onError(new ApiError("bad", 422, "validation_error", { field: "file", message: "file is not in the input diff" })));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const sel = screen.getByLabelText("File");
    expect(sel).toHaveAttribute("aria-invalid", "true");
    expect(within(document.body).getByText("file is not in the input diff")).toHaveAttribute("id", sel.getAttribute("aria-describedby"));

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("mirrors the form as a live JSON preview and offers Files / PR meta tabs", () => {
    open();
    const json = () => screen.getByTestId("expected-json").textContent ?? "";
    expect(JSON.parse(json())).toEqual([{ severity: "CRITICAL", category: "bug", title: "T", file: "src/a.ts", start_line: 2, end_line: 3 }]);

    fireEvent.change(screen.getByLabelText("Expectation"), { target: { value: "must_not_flag" } });
    expect(json()).toBe("[]");
    expect(screen.getByText(/Must NOT be flagged: src\/a\.ts L2–L3/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Files" }));
    expect(within(screen.getByRole("tabpanel")).getByText("src/b.ts")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "PR meta" }));
    expect(screen.getByText("No PR metadata")).toBeInTheDocument();
  });

  it("Run case sends the Save body to the draft try endpoint and shows the result without saving", () => {
    open();
    mocks.tryDraft.mockImplementation((_b, opts) =>
      opts.onSuccess({ passed: false, errored: false, matched: false, expectation_kind: "must_find", kept_findings: [],
        false_positive_count: 0, citation_valid_count: 0, citation_invalid_count: 0, cost_usd: 0.01, tokens_in: 1,
        tokens_out: 1, duration_ms: 1500, model: "m", agent_version: 1 }));
    fireEvent.click(screen.getByRole("button", { name: "Run case" }));
    // Contract: same body Save would send, via the draft endpoint; nothing is created.
    expect(mocks.tryDraft.mock.calls[0]![0]).toMatchObject({ source: "finding", source_finding_id: FID, file: "src/a.ts" });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(screen.getByTestId("trial-result")).toHaveTextContent("Failed · expected 1 · got 0");
  });

  it("manual mode: pasted diff yields parsed files and a manual create body", () => {
    mocks.draft = undefined;
    const onClose = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={{ evalCase }}>
        <EvalCaseModal mode="manual" agentId="a1" onClose={onClose} />
      </NextIntlClientProvider>,
    );
    fireEvent.change(screen.getByLabelText("Unified diff"), { target: { value: DIFF } });
    fireEvent.change(screen.getByLabelText("PR title"), { target: { value: "My PR" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "manual one" } });
    fireEvent.change(screen.getByLabelText("Start line"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("End line"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    // Contract: source manual, input built client-side from the diff (files parsed, title in meta).
    const body = mocks.create.mock.calls[0]![0];
    expect(body).toMatchObject({ source: "manual", name: "manual one", file: "src/a.ts", start_line: 2, end_line: 3, status: "active" });
    expect(body.input.meta).toEqual({ title: "My PR" });
    expect(body.input.files).toEqual([
      { path: "src/a.ts", previous_path: null, status: "modified", additions: 2, deletions: 1 },
      { path: "src/b.ts", previous_path: null, status: "modified", additions: 1, deletions: 0 },
    ]);
  });
});
