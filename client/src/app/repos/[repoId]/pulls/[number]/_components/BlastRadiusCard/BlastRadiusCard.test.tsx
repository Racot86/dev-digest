import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../messages/en/blast.json";

const state = vi.hoisted(() => ({ value: { data: undefined as unknown, isLoading: true, isError: false } }));
vi.mock("@/lib/hooks/blast", () => ({
  useBlastRadius: () => ({ ...state.value, refetch: vi.fn() }),
}));
vi.mock("@/lib/hooks/repo-intel", () => ({
  useResyncRepoIntel: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
}));

import { BlastRadiusCard } from "./BlastRadiusCard";

afterEach(cleanup);

function renderCard() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ blast: messages }}>
      <BlastRadiusCard prId="pr1" repoId="r1" repoFullName="o/r" headSha="sha" />
    </NextIntlClientProvider>,
  );
}

describe("BlastRadiusCard", () => {
  it("shows loading, then an error with retry", () => {
    state.value = { data: undefined, isLoading: true, isError: false };
    renderCard();
    expect(screen.getByText("Reading the repo index…")).toBeInTheDocument();
    cleanup();

    state.value = { data: undefined, isLoading: false, isError: true };
    renderCard();
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load the blast radius.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
