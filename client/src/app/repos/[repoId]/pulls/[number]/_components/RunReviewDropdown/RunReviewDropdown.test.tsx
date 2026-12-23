import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../messages/en/prReview.json";

const push = vi.fn();
const startMulti = vi.fn(async (_input: unknown) => ({ multi_agent_run_id: "m1" }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useParams: () => ({ repoId: "r1" }),
}));
vi.mock("../../../../../../../lib/hooks/agents", () => ({
  useAgents: () => ({
    data: [
      { id: "a1", name: "Security", model: "gpt-4.1", enabled: true },
      { id: "a2", name: "Performance", model: "gpt-4.1", enabled: false },
    ],
  }),
}));
vi.mock("../../../../../../../lib/hooks/reviews", () => ({
  useRunReview: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock("../../../../../../../lib/hooks/multi-agent", () => ({
  useStartMultiAgentRun: () => ({ mutateAsync: startMulti, isPending: false, isError: false }),
}));

import { RunReviewDropdown } from "./RunReviewDropdown";

afterEach(cleanup);

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

describe("RunReviewDropdown (smoke)", () => {
  it("renders the trigger label", () => {
    renderWithIntl(<RunReviewDropdown prId="pr1" />);
    expect(screen.getByText("Run Review")).toBeInTheDocument();
  });
});

describe("RunReviewDropdown multi-agent picker", () => {
  const openPicker = () => {
    renderWithIntl(<RunReviewDropdown prId="pr1" />);
    fireEvent.click(screen.getByText("Run Review"));
    fireEvent.click(screen.getByText("Multi-agent review…"));
  };

  it("starts with the enabled agents and runs the chosen set", async () => {
    openPicker();
    expect(screen.getByRole("checkbox", { name: "Security" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Performance" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "Performance" }));
    fireEvent.click(screen.getByText("Run multi-agent review (2)"));
    expect(startMulti).toHaveBeenCalledWith({ repoId: "r1", prId: "pr1", agentIds: ["a1", "a2"] });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/repos/r1/multi-agent?run=m1"));
  });

  it("cannot run with nothing selected and closes on Escape", () => {
    openPicker();
    fireEvent.click(screen.getByRole("checkbox", { name: "Security" }));
    expect(screen.getByText("Run multi-agent review (0)").closest("button")).toBeDisabled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
