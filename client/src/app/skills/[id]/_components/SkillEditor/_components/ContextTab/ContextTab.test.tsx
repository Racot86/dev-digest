/* Skill ContextTab — over-budget warning and the kind-grouped "Serializes as" preview. */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill, DiscoveredDocument } from "@devdigest/shared";
import skills from "../../../../../../../../messages/en/skills.json";
import projectContext from "../../../../../../../../messages/en/projectContext.json";

const mockUseProjectContext = vi.fn();
vi.mock("@/lib/hooks/projectContext", () => ({
  useProjectContext: (...a: unknown[]) => mockUseProjectContext(...a),
  useSetSkillDocs: () => ({ mutate: vi.fn(), isError: false }),
}));
vi.mock("@/lib/repo-context", () => ({ useActiveRepo: () => ({ repoId: "repo-1" }) }));

import { ContextTab } from "./ContextTab";

afterEach(cleanup);

function doc(path: string, kind: DiscoveredDocument["kind"], tokens: number): DiscoveredDocument {
  return { path, bucket: path.split("/")[0]!, kind, estimated_tokens: tokens };
}

function renderTab(paths: string[], docs: DiscoveredDocument[]) {
  mockUseProjectContext.mockReturnValue({
    data: { documents: docs, summary: {} },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  });
  const skill = { id: "s1", attached_doc_paths: paths } as unknown as Skill;
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills, projectContext }}>
      <ContextTab skill={skill} />
    </NextIntlClientProvider>,
  );
}

describe("Skill ContextTab", () => {
  it("groups the Serializes-as preview by kind, keeping attach order within a kind", () => {
    const docs = [
      doc("docs/b.md", "doc", 10),
      doc("specs/a.md", "spec", 10),
      doc("insights/INSIGHTS.md", "insight", 10),
      doc("docs/a.md", "doc", 10),
    ];
    renderTab(["docs/b.md", "insights/INSIGHTS.md", "specs/a.md", "docs/a.md"], docs);

    // Specs first, then docs (attach order kept), then insights; no empty "Other" group
    expect(screen.getByLabelText("Serializes as").textContent).toBe(
      [
        "## Project context",
        "",
        "### Specs",
        "- [spec] specs/a.md",
        "",
        "### Docs",
        "- [doc] docs/b.md",
        "- [doc] docs/a.md",
        "",
        "### Insights",
        "- [insight] insights/INSIGHTS.md",
      ].join("\n"),
    );
  });

  it("warns only when attached tokens exceed the 8,000 budget", () => {
    const docs = [doc("docs/a.md", "doc", 5000), doc("docs/b.md", "doc", 3000), doc("docs/c.md", "doc", 1)];

    // Exactly at the budget -> no warning
    const first = renderTab(["docs/a.md", "docs/b.md"], docs);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    first.unmount();

    // One token over (and an unknown path counting as 0) -> warning with the total
    renderTab(["docs/a.md", "docs/b.md", "docs/c.md", "docs/gone.md"], docs);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Attached documents ≈ 8,001 tokens — over the 8,000-token budget",
    );
  });
});
