import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord, PrFile, ReviewRecord, SmartDiff } from "@devdigest/shared";
import prReview from "../../../../../../../../messages/en/prReview.json";
import evalCase from "../../../../../../../../messages/en/evalCase.json";
import shell from "../../../../../../../../messages/en/shell.json";

const mocks = vi.hoisted(() => ({
  reviews: undefined as unknown,
  smartDiff: undefined as unknown,
  mutate: vi.fn(),
}));

vi.mock("@/lib/hooks/reviews", () => ({
  usePrComments: () => ({ data: [] }),
  useCreatePrComment: () => ({ isPending: false, mutateAsync: vi.fn() }),
  usePrReviews: () => ({ data: mocks.reviews }),
  useSmartDiff: () => ({ data: mocks.smartDiff }),
  useFindingAction: () => ({ isPending: false, variables: undefined, mutate: mocks.mutate }),
}));

vi.mock("@/lib/hooks/agents", () => ({
  useAgents: () => ({ data: [{ id: "a1", name: "Agent" }] }),
}));
vi.mock("@/lib/hooks/eval", () => ({
  useEvalCases: () => ({ data: [] }),
  useEvalCasePreview: () => ({ data: undefined, isLoading: true, isError: false, error: null }),
  useCreateEvalCase: () => ({ isPending: false, mutate: vi.fn() }),
  usePatchEvalCase: () => ({ isPending: false, mutate: vi.fn() }),
}));

import { DiffTab } from "./DiffTab";

const PATCH = ["@@ -1,2 +1,2 @@", " ctx", "+new"].join("\n");
const file = (path: string) => ({ path, additions: 1, deletions: 0, patch: PATCH }) as PrFile;
const FILES = [file("pnpm-lock.yaml"), file("src/a.ts"), file("src/a.test.ts")];

const sd = (path: string, lines: number[] = []) => ({ path, additions: 1, deletions: 0, finding_lines: lines });
const SMART: SmartDiff = {
  groups: [
    { role: "core", files: [sd("src/a.ts", [2])] },
    { role: "tests", files: [sd("src/a.test.ts")] },
    { role: "wiring", files: [] },
    { role: "docs", files: [] },
    { role: "boilerplate", files: [sd("pnpm-lock.yaml")] },
  ],
  split_suggestion: { too_big: false, total_lines: 3, proposed_splits: [] },
};

const FINDING = {
  id: "f1",
  severity: "CRITICAL",
  category: "bug",
  title: "Null deref",
  file: "src/a.ts",
  start_line: 2,
  end_line: 2,
  rationale: "Because reasons.",
  suggestion: null,
  confidence: 0.9,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
} as FindingRecord;
const REVIEW = {
  id: "r1",
  agent_id: "a1",
  kind: "review",
  created_at: "2024-01-01T00:00:00Z",
  findings: [FINDING],
} as ReviewRecord;

function renderTab(target?: { file: string; line: number | null } | null) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview, shell, evalCase }}>
      <DiffTab prId="pr1" filesCount={3} files={FILES} target={target} />
    </NextIntlClientProvider>,
  );
}

const scrolled: Element[] = [];
const scrollOpts: unknown[] = [];

beforeEach(() => {
  scrolled.length = 0;
  scrollOpts.length = 0;
  Element.prototype.scrollIntoView = function (this: Element, opts?: unknown) {
    scrolled.push(this);
    scrollOpts.push(opts);
  };
  mocks.reviews = [];
  mocks.smartDiff = SMART;
  mocks.mutate.mockReset();
});
afterEach(cleanup);

describe("DiffTab", () => {
  it("renders groups in response order, lock file collapsed, with a not-reviewed note and no counters", () => {
    renderTab();
    expect(screen.getByText("Files changed · 3 files")).toBeInTheDocument();
    const labels = screen.getAllByRole("button", { expanded: undefined }).map((b) => b.textContent);
    const order = ["Core", "Tests", "Boilerplate"].map((l) => labels.findIndex((x) => x?.startsWith(l)));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(screen.queryByText("pnpm-lock.yaml")).not.toBeInTheDocument();
    expect(screen.getByText("src/a.ts")).toBeInTheDocument();
    expect(screen.getByText("Review not run yet")).toBeInTheDocument();
    expect(screen.queryByTestId("group-finding-count")).not.toBeInTheDocument();
  });

  it("switches to the flat original order and back; a missing smart diff still lists every file", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Original order" }));
    const paths = screen.getAllByText(/\.(ts|yaml)$/).map((e) => e.textContent);
    expect(paths).toEqual(["pnpm-lock.yaml", "src/a.ts", "src/a.test.ts"]);
    fireEvent.click(screen.getByRole("button", { name: "Smart order" }));
    expect(screen.getByText("Core")).toBeInTheDocument();
    cleanup();

    mocks.smartDiff = undefined;
    renderTab();
    expect(screen.queryByText("Core")).not.toBeInTheDocument();
    for (const f of FILES) expect(screen.getByText(f.path)).toBeInTheDocument();
  });

  it("after a review shows counter, dot and the finding under its line; Accept mutates; toggle hides cards", () => {
    mocks.reviews = [REVIEW];
    renderTab();
    expect(screen.queryByText("Review not run yet")).not.toBeInTheDocument();
    expect(screen.getByTestId("group-finding-count")).toHaveTextContent("1");
    expect(screen.getByTestId("file-finding-dot")).toBeInTheDocument();
    expect(screen.getByTestId("finding-line-label")).toHaveTextContent("blocker");
    expect(screen.getByText("Null deref")).toBeInTheDocument();
    expect(screen.getByText("Because reasons.")).toBeInTheDocument();

    // The compact Files-changed card offers the eval action too (undecided → disabled).
    expect(screen.getByRole("button", { name: "Turn into eval case" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(mocks.mutate).toHaveBeenCalledWith({ findingId: "f1", action: "accept", prId: "pr1" });

    fireEvent.click(screen.getByRole("button", { name: "Hide comments (1)" }));
    expect(screen.queryByText("Null deref")).not.toBeInTheDocument();
    expect(screen.getByTestId("finding-line-label")).toBeInTheDocument();
    expect(within(document.body).getByRole("button", { name: "Show comments (1)" })).toBeInTheDocument();
  });

  it("deep link into a collapsed group opens it and scrolls the target line to the centre", async () => {
    renderTab({ file: "pnpm-lock.yaml", line: 2 });
    expect(await screen.findByText("pnpm-lock.yaml")).toBeInTheDocument();
    // The hook retries on requestAnimationFrame until the card mounts.
    await waitFor(() => expect(scrolled).toHaveLength(1));
    const el = scrolled[0] as HTMLElement;
    expect(scrolled).toHaveLength(1);
    expect(el.getAttribute("data-diff-line")).toBe("2");
    expect(el.closest("[data-diff-file]")?.getAttribute("data-diff-file")).toBe("pnpm-lock.yaml");
    expect(scrollOpts[0]).toEqual({ block: "center" });
  });

  it("a line outside the rendered hunks falls back to the file header; null line too", async () => {
    renderTab({ file: "src/a.ts", line: 99 });
    await waitFor(() => expect(scrolled).toHaveLength(1));
    expect((scrolled[0] as HTMLElement).dataset.diffFile).toBe("src/a.ts");
    expect(scrollOpts[0]).toEqual({ block: "start" });
    cleanup();
    scrolled.length = 0;
    renderTab({ file: "src/a.ts", line: null });
    await waitFor(() => expect(scrolled).toHaveLength(1));
    expect((scrolled[0] as HTMLElement).dataset.diffFile).toBe("src/a.ts");
  });

  it("an unknown file target scrolls nothing and does not throw; no target scrolls nothing", () => {
    renderTab({ file: "nope.ts", line: 1 });
    expect(scrolled).toHaveLength(0);
    cleanup();
    renderTab(null);
    expect(scrolled).toHaveLength(0);
  });
});
