import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/prReview.json";

const mutate = vi.fn();
vi.mock("../../../../../../../lib/hooks/reviews", () => ({
  useFindingAction: () => ({ mutate, isPending: false }),
}));

import { FindingsPanel } from "./FindingsPanel";
import { countBySeverity, visibleFindings } from "./helpers";

afterEach(cleanup);

const FINDINGS: FindingRecord[] = [
  {
    id: "f1",
    severity: "CRITICAL",
    category: "security",
    title: "Hardcoded secret",
    file: "src/config.ts",
    start_line: 11,
    end_line: 11,
    rationale: "A secret is committed.",
    suggestion: null,
    confidence: 0.95,
    kind: "finding",
    trifecta_components: null,
    evidence: null,
    review_id: "r1",
    accepted_at: null,
    dismissed_at: null,
  },
];

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

describe("FindingsPanel (smoke)", () => {
  it("renders the toolbar + a finding card", () => {
    renderWithIntl(<FindingsPanel findings={FINDINGS} prId="pr1" />);
    expect(screen.getByText("Hide low confidence")).toBeInTheDocument();
    expect(screen.getByText("Hardcoded secret")).toBeInTheDocument();
  });

  it("shows the empty state when nothing matches", () => {
    renderWithIntl(<FindingsPanel findings={[]} prId="pr1" />);
    expect(screen.getByText("No findings match")).toBeInTheDocument();
  });
});

/** Build a finding from the base fixture, overriding only what a test cares about. */
function finding(over: Partial<FindingRecord> & Pick<FindingRecord, "id">): FindingRecord {
  return { ...FINDINGS[0]!, title: `Finding ${over.id}`, ...over };
}

// 1 CRITICAL · 3 WARNING (one low-confidence) · 2 SUGGESTION (one low-confidence)
const MIXED: FindingRecord[] = [
  finding({ id: "s1", severity: "SUGGESTION", confidence: 0.9 }),
  finding({ id: "w1", severity: "WARNING", confidence: 0.9 }),
  finding({ id: "c1", severity: "CRITICAL", confidence: 0.95 }),
  finding({ id: "w2", severity: "WARNING", confidence: 0.8 }),
  finding({ id: "w3", severity: "WARNING", confidence: 0.3 }),
  finding({ id: "s2", severity: "SUGGESTION", confidence: 0.4 }),
];

const counter = (name: RegExp) => screen.getByRole("button", { name });
const shownTitles = () => screen.queryAllByText(/^Finding /).map((el) => el.textContent);

describe("countBySeverity", () => {
  it("counts findings per level and reports 0 for an empty level", () => {
    expect(countBySeverity(MIXED)).toEqual({ CRITICAL: 1, WARNING: 3, SUGGESTION: 2 });
    expect(countBySeverity([])).toEqual({ CRITICAL: 0, WARNING: 0, SUGGESTION: 0 });
  });
});

describe("visibleFindings", () => {
  it("keeps only the requested severity", () => {
    expect(visibleFindings(MIXED, false, "WARNING").map((f) => f.id)).toEqual(["w1", "w2", "w3"]);
  });

  it("ANDs the severity filter with hide-low-confidence", () => {
    expect(visibleFindings(MIXED, true, "WARNING").map((f) => f.id)).toEqual(["w1", "w2"]);
  });

  it("returns everything, severity-sorted, when no severity is selected", () => {
    expect(visibleFindings(MIXED, false, null).map((f) => f.severity)).toEqual([
      "CRITICAL",
      "WARNING",
      "WARNING",
      "WARNING",
      "SUGGESTION",
      "SUGGESTION",
    ]);
  });
});

describe("FindingsPanel severity counters", () => {
  it("shows a counter per severity level matching the list", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    expect(counter(/^1 CRITICAL$/)).toBeInTheDocument();
    expect(counter(/^3 WARNING$/)).toBeInTheDocument();
    expect(counter(/^2 SUGGESTION$/)).toBeInTheDocument();
    expect(shownTitles()).toHaveLength(6);
  });

  it("filters the list to the clicked level and marks it active", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(counter(/WARNING/));
    expect(shownTitles()).toEqual(["Finding w1", "Finding w2", "Finding w3"]);
    expect(counter(/WARNING/)).toHaveAttribute("aria-pressed", "true");
    expect(counter(/CRITICAL/)).toHaveAttribute("aria-pressed", "false");
  });

  it("moves the filter when another level is clicked (single active level)", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(counter(/WARNING/));
    fireEvent.click(counter(/CRITICAL/));
    expect(shownTitles()).toEqual(["Finding c1"]);
    expect(counter(/CRITICAL/)).toHaveAttribute("aria-pressed", "true");
    expect(counter(/WARNING/)).toHaveAttribute("aria-pressed", "false");
  });

  it("clears the filter when the active level is clicked again", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(counter(/CRITICAL/));
    fireEvent.click(counter(/CRITICAL/));
    expect(shownTitles()).toHaveLength(6);
    expect(counter(/CRITICAL/)).toHaveAttribute("aria-pressed", "false");
  });

  it("combines with hide-low-confidence and keeps counters in sync with the list", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(counter(/WARNING/));
    fireEvent.click(screen.getByRole("switch"));
    expect(shownTitles()).toEqual(["Finding w1", "Finding w2"]);
    expect(counter(/^2 WARNING$/)).toBeInTheDocument();
    expect(counter(/^1 SUGGESTION$/)).toBeInTheDocument();
  });

  it("shows 0 for an empty level and does not let it be selected", () => {
    renderWithIntl(<FindingsPanel findings={MIXED.filter((f) => f.severity !== "CRITICAL")} prId="pr1" />);
    expect(counter(/^0 CRITICAL$/)).toBeDisabled();
    expect(shownTitles()).toHaveLength(5);
  });

  it("falls back to the empty state when the filters leave nothing", () => {
    const onlyLowWarning = [finding({ id: "w9", severity: "WARNING", confidence: 0.2 })];
    renderWithIntl(<FindingsPanel findings={onlyLowWarning} prId="pr1" />);
    fireEvent.click(counter(/WARNING/));
    fireEvent.click(screen.getByRole("switch"));
    expect(screen.getByText("No findings match")).toBeInTheDocument();
    // the active chip stays clickable so the filter can still be cleared
    expect(counter(/^0 WARNING$/)).toBeEnabled();
  });

  it("is client-only: clicking a counter triggers no finding action", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(counter(/SUGGESTION/));
    expect(mutate).not.toHaveBeenCalled();
  });
});
