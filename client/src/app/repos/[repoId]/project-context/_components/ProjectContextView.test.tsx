/* ProjectContextView.test.tsx — hermetic unit tests for the master/detail layout.
   Covers: file-list kind badges (colour + text label), summary footer (count +
   tokens + time, NO chunk/index wording), auto-selected first document rendering
   markdown, disabled Edit tab with explanation, Download (selected document as
   a .md blob), Reindex mutation, "Used by N agents", clone-absent state. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import React from "react";

// ---------------------------------------------------------------------------
// Mock next-intl
// ---------------------------------------------------------------------------

vi.mock("next-intl", () => ({
  useTranslations: (ns: string) => (key: string, params?: Record<string, unknown>) => {
    if (ns !== "projectContext") return key;
    const t: Record<string, string> = {
      "page.title": "Project Context",
      "page.subtitle": "Discovered markdown documents in this repository.",
      "list.heading": "Project Context",
      "panel.selectPrompt": "Select a document to preview or edit.",
      "preview.openPreview": "Preview document",
      "preview.loading": "Loading…",
      "preview.loadError": "Could not load document.",
      "edit.tabPreview": "Preview",
      "edit.tabEdit": "Edit",
      "edit.disabledHint": "Editing is disabled: a resync would overwrite local edits. Reindex after editing in your repo.",
      "toolbar.label": "Document actions",
      "toolbar.download": "Download",
      "toolbar.reindex": "Reindex",
      "toolbar.reindexing": "Reindexing…",
      "kind.spec": "spec",
      "kind.doc": "doc",
      "kind.insight": "insight",
      "kind.other": "other",
      "notAvailable.title": "Repository not cloned",
      "notAvailable.body": "Clone this repository first.",
      "empty.title": "No documents discovered",
      "empty.body": "No markdown files found.",
      "error.title": "Could not load project context",
      "error.body": "An error occurred.",
    };
    // Handle interpolated strings
    if (key === "footer.documents") return `${params?.count} documents`;
    if (key === "footer.tokens") return `≈ ${params?.count} tokens total`;
    if (key === "footer.refreshed") return `refreshed ${params?.when}`;
    if (key === "panel.usedByAgents") return `Used by ${params?.count} agents`;
    if (key === "toolbar.reindexError") return `Reindex failed: ${params?.message}`;
    return t[key] ?? key;
  },
}));

// ---------------------------------------------------------------------------
// Mock @devdigest/ui
// ---------------------------------------------------------------------------

vi.mock("@devdigest/ui", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@devdigest/ui")>();
  return {
    ...orig,
    EmptyState: ({ title, body }: { title: string; body?: string }) => (
      <div data-testid="empty-state">
        <div>{title}</div>
        {body && <div>{body}</div>}
      </div>
    ),
    ErrorState: ({ title, body, onRetry }: { title: string; body?: string; onRetry?: () => void }) => (
      <div data-testid="error-state">
        <div>{title}</div>
        {body && <div>{body}</div>}
        {onRetry && <button onClick={onRetry}>Retry</button>}
      </div>
    ),
    Skeleton: ({ height }: { height?: number }) => <div data-testid="skeleton" style={{ height }} />,
    Button: ({
      children,
      onClick,
      disabled,
      loading,
    }: {
      children?: React.ReactNode;
      onClick?: () => void;
      disabled?: boolean;
      loading?: boolean;
    }) => (
      <button onClick={onClick} disabled={disabled ?? loading} data-loading={loading}>
        {children}
      </button>
    ),
    Markdown: ({ children }: { children?: string | null }) => (
      <div data-testid="markdown-content">{children}</div>
    ),
  };
});

// ---------------------------------------------------------------------------
// Mock @/lib/contexts/repoContext
// ---------------------------------------------------------------------------

vi.mock("@/lib/contexts/repoContext", () => ({
  useActiveRepo: () => ({ activeRepo: { full_name: "owner/repo" } }),
}));

// ---------------------------------------------------------------------------
// Mock hooks
// ---------------------------------------------------------------------------

const mockUseProjectContext = vi.fn();
const mockUseDocument = vi.fn();
const mockUseReindex = vi.fn();

vi.mock("@/lib/hooks/projectContext", () => ({
  useProjectContext: (...args: unknown[]) => mockUseProjectContext(...args),
  useDocument: (...args: unknown[]) => mockUseDocument(...args),
  useReindexProjectContext: (...args: unknown[]) => mockUseReindex(...args),
}));

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const DOCS = [
  {
    path: "specs/api/schema.md",
    bucket: "specs" as const,
    kind: "spec" as const,
    estimated_tokens: 1200,
    used_by_agents: 2,
  },
  {
    path: "docs/architecture.md",
    bucket: "docs" as const,
    kind: "doc" as const,
    estimated_tokens: 800,
  },
  {
    path: "insights/INSIGHTS.md",
    bucket: "insights" as const,
    kind: "insight" as const,
    estimated_tokens: 450,
  },
];

const SUMMARY = {
  document_count: 3,
  total_estimated_tokens: 2450,
  refreshed_at: new Date(Date.now() - 5 * 60_000).toISOString(),
  clone_available: true,
};

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { ProjectContextView } from "./ProjectContextView";

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("ProjectContextView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseDocument.mockReturnValue({ data: null, isLoading: false, isError: false });
    mockUseReindex.mockReturnValue({ mutate: vi.fn(), isPending: false });
  });

  it("renders kind badges (text label) and summary footer without chunk/index wording", () => {
    mockUseProjectContext.mockReturnValue({
      data: { documents: DOCS, summary: SUMMARY },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    render(<ProjectContextView repoId="repo-1" />);

    // Kind badges in the file list — kind as a text label (WCAG: not colour
    // alone). DOM text is the raw lowercase kind; CSS upper-cases.
    expect(screen.getByText("spec")).toBeInTheDocument();
    expect(screen.getByText("doc")).toBeInTheDocument();
    expect(screen.getByText("insight")).toBeInTheDocument();

    // Summary footer — document count and token total
    expect(screen.getByText("3 documents")).toBeInTheDocument();
    expect(screen.getByText("≈ 2,450 tokens total")).toBeInTheDocument();

    // Footer must NOT contain chunk/index wording
    const footerEl = screen.getByLabelText("Document summary");
    expect(footerEl.textContent).not.toMatch(/chunk|index/i);

    // Footer shows refreshed time
    expect(screen.getByText(/refreshed/i)).toBeInTheDocument();
  });

  it("auto-selects the first document and renders its markdown in the panel", () => {
    mockUseProjectContext.mockReturnValue({
      data: { documents: DOCS, summary: SUMMARY },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    mockUseDocument.mockReturnValue({
      data: { path: "specs/api/schema.md", text: "# API Schema\n\nSome content." },
      isLoading: false,
      isError: false,
    });

    render(<ProjectContextView repoId="repo-1" />);

    // First document is shown without any click — Preview tab renders markdown.
    expect(screen.getByTestId("markdown-content")).toHaveTextContent("# API Schema");
    // "Used by N agents" for the first doc (used_by_agents: 2)
    expect(screen.getByText("Used by 2 agents")).toBeInTheDocument();
  });

  it("selecting a different document swaps the panel content", () => {
    mockUseProjectContext.mockReturnValue({
      data: { documents: DOCS, summary: SUMMARY },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    mockUseDocument.mockReturnValue({
      data: { path: "any", text: "doc body" },
      isLoading: false,
      isError: false,
    });

    render(<ProjectContextView repoId="repo-1" />);

    // Click the second document in the list
    const option = screen.getByRole("option", { name: /architecture\.md/i });
    fireEvent.click(option);

    expect(option).toHaveAttribute("aria-selected", "true");
  });

  it("shows loading skeletons while fetching", () => {
    mockUseProjectContext.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      refetch: vi.fn(),
    });

    render(<ProjectContextView repoId="repo-1" />);

    expect(screen.getAllByTestId("skeleton").length).toBeGreaterThan(0);
  });

  it("shows error state on fetch failure", () => {
    mockUseProjectContext.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("Network error"),
      refetch: vi.fn(),
    });

    render(<ProjectContextView repoId="repo-1" />);

    expect(screen.getByTestId("error-state")).toBeInTheDocument();
    expect(screen.getByText("Could not load project context")).toBeInTheDocument();
  });

  it("shows not-available state when clone is absent", () => {
    mockUseProjectContext.mockReturnValue({
      data: {
        documents: [],
        summary: { ...SUMMARY, clone_available: false, document_count: 0, total_estimated_tokens: 0 },
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    render(<ProjectContextView repoId="repo-1" />);

    expect(screen.getByText("Repository not cloned")).toBeInTheDocument();
    expect(screen.getByText("Clone this repository first.")).toBeInTheDocument();
  });

  it("Edit tab is a disabled stub with an explanation", () => {
    mockUseProjectContext.mockReturnValue({
      data: { documents: DOCS, summary: SUMMARY },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    render(<ProjectContextView repoId="repo-1" />);

    // Edit tab is visible but disabled
    expect(screen.getByRole("tab", { name: "Edit" })).toBeDisabled();
    // The reason is shown to the user (resync would overwrite local edits)
    expect(screen.getByText(/Editing is disabled.*overwrite local edits/i)).toBeInTheDocument();
    // No textarea or Save button exists any more
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Save$/i })).not.toBeInTheDocument();
  });

  it("Download is disabled without a document and downloads the selected one as .md", async () => {
    // Empty list -> nothing selected
    mockUseProjectContext.mockReturnValue({
      data: { documents: [], summary: { ...SUMMARY, document_count: 0 } },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    const { unmount } = render(<ProjectContextView repoId="repo-1" />);

    // Nothing selected -> Download disabled
    expect(screen.getByRole("button", { name: "Download" })).toBeDisabled();
    unmount();

    mockUseProjectContext.mockReturnValue({
      data: { documents: DOCS, summary: SUMMARY },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    mockUseDocument.mockReturnValue({
      data: { path: "specs/api/schema.md", text: "# API Schema" },
      isLoading: false,
      isError: false,
    });
    const createUrl = vi.fn(() => "blob:mock");
    const revokeUrl = vi.fn();
    vi.stubGlobal("URL", Object.assign(Object.create(URL), { createObjectURL: createUrl, revokeObjectURL: revokeUrl }));
    let downloadName = "";
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        downloadName = this.download;
      });

    render(<ProjectContextView repoId="repo-1" />);
    const btn = screen.getByRole("button", { name: "Download" });
    // First document auto-selected and loaded -> enabled
    expect(btn).toBeEnabled();
    fireEvent.click(btn);

    // A markdown Blob was created for the selected document's text
    expect(createUrl).toHaveBeenCalledTimes(1);
    const blob = (createUrl.mock.calls[0] as unknown as [Blob])[0];
    expect(blob.size).toBe("# API Schema".length);
    // The anchor download triggered with the document's file name
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(downloadName).toBe("schema.md");
    // The object URL is released (on the next tick)
    await vi.waitFor(() => expect(revokeUrl).toHaveBeenCalledWith("blob:mock"));
  });

  it("Reindex calls the mutation", () => {
    const mutate = vi.fn();
    mockUseReindex.mockReturnValue({ mutate, isPending: false });
    mockUseProjectContext.mockReturnValue({
      data: { documents: DOCS, summary: SUMMARY },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    render(<ProjectContextView repoId="repo-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Reindex" }));

    // The reindex mutation was triggered once
    expect(mutate).toHaveBeenCalledTimes(1);
  });
});
