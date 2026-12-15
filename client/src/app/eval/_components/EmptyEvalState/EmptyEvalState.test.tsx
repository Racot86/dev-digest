// Covers: eval dashboard empty state when the workspace has no eval cases (AC-52)
import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import { renderIntl } from "@/components/eval/testUtils";
import { EmptyEvalState } from "./EmptyEvalState";

afterEach(cleanup);

describe("EmptyEvalState", () => {
  it("explains there are no eval cases and links to the agents page", () => {
    renderIntl(<EmptyEvalState />);
    // Contract: title and body tell the user how to get started.
    expect(screen.getByRole("heading", { name: "No eval cases yet" })).toBeInTheDocument();
    expect(screen.getByText(/Create eval cases from review findings/)).toBeInTheDocument();
    // Contract: the CTA navigates to /agents.
    expect(screen.getByRole("link", { name: /Go to agents/ })).toHaveAttribute("href", "/agents");
  });
});
