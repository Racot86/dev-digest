import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import evalCase from "../../../../../../../../messages/en/evalCase.json";
import messages from "../../../../../../../../messages/en/prReview.json";
import { FindingCard } from "./FindingCard";

afterEach(cleanup);

const FINDING: FindingRecord = {
  id: "f1",
  severity: "CRITICAL",
  category: "security",
  title: "Hardcoded Stripe secret key",
  file: "src/config.ts",
  start_line: 11,
  end_line: 11,
  rationale: "A **live** Stripe key is committed in source.",
  suggestion: "Move the key to an environment variable.",
  confidence: 0.95,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
};

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages, evalCase }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

describe("FindingCard (smoke, both themes)", () => {
  (["dark", "light"] as const).forEach((theme) => {
    it(`renders severity + file:line + rationale in ${theme}`, () => {
      renderWithIntl(
        <div data-theme={theme}>
          <FindingCard f={FINDING} defaultExpanded onAction={() => {}} />
        </div>,
      );
      expect(screen.getByText("Hardcoded Stripe secret key")).toBeInTheDocument();
      expect(screen.getByText("src/config.ts:11")).toBeInTheDocument();
      // category label is shown alongside the severity badge
      expect(screen.getByText("security")).toBeInTheDocument();
    });
  });

  it("fires accept/dismiss actions", () => {
    const onAction = vi.fn();
    renderWithIntl(<FindingCard f={FINDING} defaultExpanded onAction={onAction} />);
    fireEvent.click(screen.getByText("Accept"));
    expect(onAction).toHaveBeenCalledWith("accept");
    fireEvent.click(screen.getByText("Dismiss"));
    expect(onAction).toHaveBeenCalledWith("dismiss");
  });

  it("compact: a collapsed card hides the file:line row, expanding reveals it", () => {
    renderWithIntl(<FindingCard f={FINDING} compact onAction={() => {}} />);
    expect(screen.queryByText("src/config.ts:11")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Hardcoded Stripe secret key"));
    expect(screen.getByText("src/config.ts:11")).toBeInTheDocument();
  });
});

describe("FindingCard eval action", () => {
  const ACCEPTED = { ...FINDING, accepted_at: "2024-01-01T00:00:00Z" };

  it("is hidden without evalAction, disabled with a reason when undecided, 'Open eval case' when one exists", () => {
    const { rerender } = renderWithIntl(<FindingCard f={FINDING} defaultExpanded />);
    expect(screen.queryByRole("button", { name: "Turn into eval case" })).not.toBeInTheDocument();

    const wrap = (ui: React.ReactElement) => (
      <NextIntlClientProvider locale="en" messages={{ prReview: messages, evalCase }}>{ui}</NextIntlClientProvider>
    );
    rerender(wrap(<FindingCard f={FINDING} defaultExpanded evalAction={{ agentId: "a1", existingCaseId: null }} />));
    const btn = screen.getByRole("button", { name: "Turn into eval case" });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAccessibleDescription("Accept or dismiss the finding first");

    rerender(wrap(<FindingCard f={ACCEPTED} defaultExpanded evalAction={{ agentId: "a1", existingCaseId: "c9" }} />));
    expect(screen.queryByRole("button", { name: "Turn into eval case" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open eval case" })).toHaveAttribute("href", "/agents/a1?tab=evals&case=c9");
  });
});
