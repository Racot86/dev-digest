import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import messages from "../../../../../../../../messages/en/blast.json";

const state = vi.hoisted(() => ({ value: { data: undefined as unknown, isLoading: true, isError: false } }));
const hist = vi.hoisted(() => ({ value: { data: undefined as unknown, isLoading: false, isError: true } }));
vi.mock("@/lib/hooks/blast", async (orig) => ({
  ...(await orig<typeof import("@/lib/hooks/blast")>()),
  useBlastRadius: () => ({ ...state.value, refetch: vi.fn() }),
  usePrHistory: () => hist.value,
}));
vi.mock("@/lib/hooks/repo-intel", () => ({
  useResyncRepoIntel: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
}));

import { BlastRadiusCard } from "./BlastRadiusCard";

afterEach(cleanup);

function renderCard() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ blast: messages }}>
        <BlastRadiusCard prId="pr1" repoId="r1" repoFullName="o/r" headSha="sha" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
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

  it("treats a failing history route as no prior PRs without breaking the card", () => {
    state.value = {
      data: { changed_symbols: [], downstream: [], summary: "", stats: { symbols: 0, callers: 0, endpoints: 0, crons: 0 }, degraded: false },
      isLoading: false,
      isError: false,
    };
    renderCard();
    expect(screen.getByText(/no downstream callers found/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Prior PRs touching these files/ }));
    expect(screen.getByText("No prior PRs found.")).toBeInTheDocument();
  });
});
