/* Agent ContextTab — over-budget warning for the attached documents. */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { DiscoveredDocument } from "@devdigest/shared";
import agents from "../../../../../../../../messages/en/agents.json";
import projectContext from "../../../../../../../../messages/en/projectContext.json";

const mockUseProjectContext = vi.fn();
vi.mock("@/lib/hooks/projectContext", () => ({
  useProjectContext: (...a: unknown[]) => mockUseProjectContext(...a),
  useSetAgentDocs: () => ({ mutate: vi.fn(), isError: false }),
  useDocument: () => ({ data: undefined, isLoading: false }),
}));
vi.mock("@/lib/hooks/core", () => ({
  useRepos: () => ({ data: [{ id: "repo-1" }], isLoading: false }),
}));

import { ContextTab } from "./ContextTab";

afterEach(cleanup);

function doc(path: string, tokens: number): DiscoveredDocument {
  return { path, bucket: "docs", kind: "doc", estimated_tokens: tokens };
}

function renderTab(paths: string[], docs: DiscoveredDocument[]) {
  mockUseProjectContext.mockReturnValue({
    data: { documents: docs, summary: {} },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  });
  return render(
    <NextIntlClientProvider locale="en" messages={{ agents, projectContext }}>
      <ContextTab agentId="a1" attachedDocPaths={paths} />
    </NextIntlClientProvider>,
  );
}

describe("Agent ContextTab", () => {
  it("warns only when attached tokens exceed the 8,000 budget", () => {
    const docs = [doc("docs/a.md", 8000), doc("docs/b.md", 1)];

    // At the budget -> no warning
    const first = renderTab(["docs/a.md"], docs);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    first.unmount();

    // Over the budget -> warning with the total
    renderTab(["docs/a.md", "docs/b.md"], docs);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Attached documents ≈ 8,001 tokens — over the 8,000-token budget",
    );
  });
});
