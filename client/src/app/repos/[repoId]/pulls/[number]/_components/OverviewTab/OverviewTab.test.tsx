import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PrFile } from "@devdigest/shared";
import prReview from "../../../../../../../../messages/en/prReview.json";
import brief from "../../../../../../../../messages/en/brief.json";
import blast from "../../../../../../../../messages/en/blast.json";

const mocks = vi.hoisted(() => ({
  brief: undefined as unknown,
  intent: undefined as unknown,
  blast: undefined as unknown,
}));

vi.mock("@/lib/hooks/brief", () => ({
  useBrief: () => ({ data: mocks.brief, isLoading: false }),
  useGenerateBrief: () => ({ isPending: false, isError: false, mutate: vi.fn() }),
}));
vi.mock("@/lib/hooks/reviews", () => ({ usePrReviews: () => ({ data: [] }) }));
vi.mock("@/lib/hooks/intent", () => ({
  useIntent: () => ({ data: mocks.intent, isLoading: false, isError: mocks.intent === undefined }),
  useRecomputeIntent: () => ({ isPending: false, mutate: vi.fn() }),
}));
vi.mock("@/lib/hooks/blast", async (orig) => ({
  ...(await orig<typeof import("@/lib/hooks/blast")>()),
  useBlastRadius: () => ({ data: mocks.blast, isLoading: false, isError: mocks.blast === undefined, refetch: vi.fn() }),
  usePrHistory: () => ({ data: undefined, isLoading: false, isError: true }),
}));
vi.mock("@/lib/hooks/repo-intel", () => ({
  useResyncRepoIntel: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
}));

import { OverviewTab } from "./OverviewTab";

const BRIEF = {
  summary: "Adds rate limiting to the API.",
  review_focus: [],
  risks: { risks: [] },
  missing_context: [],
  dropped: { risks: 0, review_focus: 0 },
  generated_at: "2024-01-01T00:00:00Z",
};

function renderTab() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={{ prReview, brief, blast }}>
        <OverviewTab
          prBody={null}
          prId="pr1"
          repoId="r1"
          repoFullName="o/r"
          headSha="sha"
          files={[] as PrFile[]}
          onOpenInDiff={vi.fn()}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.brief = { brief: BRIEF, stale: false };
  mocks.intent = { intent: "Throttle abusive clients.", in_scope: [], out_of_scope: [], missing_context: [] };
  mocks.blast = undefined;
});
afterEach(cleanup);

describe("OverviewTab", () => {
  it("shows the PR Brief beside the intent and blast-radius cards, and keeps the brief when they are unavailable", () => {
    renderTab();
    expect(screen.getByText(BRIEF.summary)).toBeInTheDocument();
    expect(screen.getByText(prReview.intent.sectionLabel)).toBeInTheDocument();
    expect(screen.getByText("Throttle abusive clients.")).toBeInTheDocument();
    expect(screen.getByText(blast.title)).toBeInTheDocument();
    cleanup();

    mocks.intent = undefined; // intent request failed
    mocks.blast = undefined; // blast request failed
    renderTab();
    expect(screen.getByText(BRIEF.summary)).toBeInTheDocument();
    expect(screen.getByText(prReview.intent.error)).toBeInTheDocument();
    expect(screen.getByText(blast.error)).toBeInTheDocument();
    expect(screen.queryByText("Throttle abusive clients.")).not.toBeInTheDocument();
  });
});
