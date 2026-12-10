import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrBrief, PrBriefResponse, PrFile, ReviewRecord } from "@devdigest/shared";
import brief from "../../../../../../../../messages/en/brief.json";
import prReview from "../../../../../../../../messages/en/prReview.json";

const mocks = vi.hoisted(() => ({
  brief: undefined as unknown,
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
  reviews: undefined as unknown,
  mutate: vi.fn(),
  gen: { isPending: false, isError: false },
}));

vi.mock("@/lib/hooks/brief", () => ({
  useBrief: () => ({ data: mocks.brief, isLoading: mocks.isLoading, isError: mocks.isError, refetch: mocks.refetch }),
  useGenerateBrief: () => ({ ...mocks.gen, mutate: mocks.mutate }),
}));
vi.mock("@/lib/hooks/reviews", () => ({
  usePrReviews: () => ({ data: mocks.reviews }),
}));

import { PrBriefCard, RiskList, FocusList } from "./index";

const FILES = [{ path: "src/config.ts" }, { path: "src/mw.ts" }] as PrFile[];

const BRIEF = {
  summary: "Adds rate limiting to the API.",
  review_focus: [
    { file: "src/config.ts", line: 12, reason: "New limit defaults" },
    { file: "src/mw.ts", line: 3, reason: "Counter reset" },
    { file: "src/blast-only.ts", line: 7, reason: "Caller affected" },
  ],
  risks: {
    risks: [
      { kind: "perf", title: "Low risk item", explanation: "Minor.", severity: "low", file_refs: ["src/mw.ts"] },
      { kind: "sec", title: "Bypass possible", explanation: "Header spoofing.", severity: "high", file_refs: ["src/config.ts"] },
      { kind: "api", title: "Blast risk", explanation: "Elsewhere.", severity: "medium", file_refs: ["src/blast-only.ts"] },
    ],
  },
  intent: null,
  blast: null,
  history: { history: [] },
  head_sha: "abc",
  generated_at: "2024-05-01T10:00:00.000Z",
  model: { provider: "openai", model: "m" },
  missing_context: [
    { source: "blast", reason: "no_data" },
    { source: "docs/spec.md", reason: "not_found" },
  ],
  dropped: { risks: 0, review_focus: 0 },
} as unknown as PrBrief;

const resp = (b: PrBrief | null, stale = false): PrBriefResponse => ({ brief: b, stale });
const onOpen = vi.fn();

function renderAll(files = FILES) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ brief, prReview }}>
      <PrBriefCard prId="pr1" />
      <RiskList prId="pr1" files={files} onOpenInDiff={onOpen} />
      <FocusList prId="pr1" files={files} onOpenInDiff={onOpen} />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  mocks.brief = resp(null);
  mocks.isLoading = false;
  mocks.isError = false;
  mocks.refetch.mockReset();
  mocks.reviews = [];
  mocks.gen = { isPending: false, isError: false };
  mocks.mutate.mockReset();
  onOpen.mockReset();
});
afterEach(cleanup);

describe("PrBriefCard", () => {
  it("empty state offers Generate (no auto call); click mutates; hint is the Generate wording", () => {
    renderAll();
    expect(screen.getByText(brief.unavailableHint)).toBeInTheDocument();
    expect(mocks.mutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect(mocks.mutate).toHaveBeenCalledTimes(1);
  });

  it("pending shows a busy skeleton region and disables the control", () => {
    mocks.gen = { isPending: true, isError: false };
    renderAll();
    expect(screen.getByRole("button", { name: "Generate" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent(brief.generating);
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it("loaded: summary, focus in model order, risks by severity with text labels, missing list, Refresh", () => {
    mocks.brief = resp(BRIEF);
    renderAll();
    expect(screen.getByText(BRIEF.summary)).toBeInTheDocument();
    expect(screen.getByText(brief.missing.heading)).toBeInTheDocument();
    expect(screen.getByText(/Blast radius: No data available/)).toBeInTheDocument();
    expect(screen.getByText(/docs\/spec\.md: Not found/)).toBeInTheDocument();

    const focus = within(document.querySelector("ol") as HTMLElement).getAllByRole("button").map((b) => b.textContent);
    expect(focus).toEqual([
      "src/config.ts:12 — New limit defaults",
      "src/mw.ts:3 — Counter reset",
      "src/blast-only.ts:7 — Caller affected",
    ]);

    const titles = screen.getAllByText(/Bypass possible|Blast risk|Low risk item/).map((e) => e.textContent);
    expect(titles).toEqual(["Bypass possible", "Blast risk", "Low risk item"]);
    expect(screen.getByText("High")).toBeInTheDocument();
    expect(screen.getByText("Medium")).toBeInTheDocument();
    expect(screen.getByText("Low")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(mocks.mutate).toHaveBeenCalledTimes(1);
  });

  it("stale response shows the stale note", () => {
    mocks.brief = resp(BRIEF, true);
    renderAll();
    expect(screen.getByText(brief.stale)).toBeInTheDocument();
    cleanup();
    mocks.brief = resp(BRIEF, false);
    renderAll();
    expect(screen.queryByText(brief.stale)).not.toBeInTheDocument();
  });

  it("generation error shows an alert with Retry while the previous brief stays visible", () => {
    mocks.brief = resp(BRIEF);
    mocks.gen = { isPending: false, isError: true };
    renderAll();
    expect(screen.getByRole("alert")).toHaveTextContent(brief.error);
    expect(screen.getByText(BRIEF.summary)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(mocks.mutate).toHaveBeenCalledTimes(1);
  });

  it("failed brief fetch shows an error alert with Retry (refetch), not the Generate hint", () => {
    mocks.brief = undefined;
    mocks.isError = true;
    renderAll();
    expect(screen.getByRole("alert")).toHaveTextContent(brief.loadError);
    expect(screen.queryByText(brief.unavailableHint)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(mocks.refetch).toHaveBeenCalledTimes(1);
    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it("risk toggle exposes aria-expanded and reveals the explanation", () => {
    mocks.brief = resp(BRIEF);
    renderAll();
    const toggle = screen.getAllByRole("button", { name: /Show details/ })[0]!;
    // native <button>: Enter/Space activation is the browser's click, covered by this click path
    expect(toggle.tagName).toBe("BUTTON");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Header spoofing.")).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Header spoofing.")).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Header spoofing.")).not.toBeInTheDocument();
  });

  it("PR file opens the diff (focus with line, risk file without); blast-only file shows notInDiff and no navigation", () => {
    mocks.brief = resp(BRIEF);
    renderAll();
    fireEvent.click(screen.getByRole("button", { name: "Open src/config.ts:12 in Files changed" }));
    expect(onOpen).toHaveBeenLastCalledWith("src/config.ts", 12);
    fireEvent.click(screen.getByRole("button", { name: "Open src/config.ts in Files changed" }));
    expect(onOpen).toHaveBeenLastCalledWith("src/config.ts", null);

    onOpen.mockReset();
    fireEvent.click(screen.getByRole("button", { name: "Open src/blast-only.ts:7 in Files changed" }));
    expect(onOpen).not.toHaveBeenCalled();
    expect(screen.getAllByText(brief.notInDiff).length).toBeGreaterThan(0);
  });

  it("verdict banner follows the latest completed review and is absent without one", () => {
    mocks.brief = resp(BRIEF);
    renderAll();
    expect(screen.queryByText(prReview.verdict.requestChanges)).not.toBeInTheDocument();
    cleanup();
    mocks.reviews = [
      { id: "r1", kind: "review", verdict: "request_changes", created_at: "2024-01-01T00:00:00Z", summary: "s", score: 40, findings: [], agent_name: "A" },
    ] as unknown as ReviewRecord[];
    renderAll();
    expect(screen.getByText(prReview.verdict.requestChanges)).toBeInTheDocument();
  });

  it("renders model text literally: no img or link elements from markup/markdown", () => {
    const evil = { ...BRIEF, summary: "<img src=x onerror=alert(1)> [x](javascript:alert(1))" } as PrBrief;
    evil.risks = {
      risks: [{ kind: "k", title: "<img src=y onerror=alert(2)>", explanation: "[y](javascript:alert(3))", severity: "high", file_refs: ["src/config.ts"] }],
    };
    mocks.brief = resp(evil);
    const { container } = renderAll();
    fireEvent.click(screen.getByRole("button", { name: /Show details/ }));
    expect(screen.getByText(/<img src=x onerror=alert\(1\)>/)).toBeInTheDocument();
    expect(screen.getByText("[y](javascript:alert(3))")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows the noRisks message when the brief has no risks (AC-10)", () => {
    mocks.brief = resp({ ...BRIEF, risks: { risks: [] } } as PrBrief);
    renderAll();
    expect(screen.getByText(brief.noRisks)).toBeInTheDocument();
  });
});
