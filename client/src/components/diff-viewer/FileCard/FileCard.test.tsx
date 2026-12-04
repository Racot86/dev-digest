import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord, PrFile } from "@devdigest/shared";
import shell from "../../../../messages/en/shell.json";
import type { DiffCommentApi } from "../comments";
import type { DiffFindingApi } from "../findings";
import { FileCard } from "./FileCard";

afterEach(cleanup);

const PATCH = ["@@ -1,3 +1,3 @@", " ctx", "-old", "+new", " tail"].join("\n");
const FILE = { path: "a.ts", additions: 1, deletions: 1, patch: PATCH } as PrFile;

function finding(over: Partial<FindingRecord>): FindingRecord {
  return {
    id: "f1",
    severity: "CRITICAL",
    category: "bug",
    title: "Finding title",
    file: "a.ts",
    start_line: 2,
    end_line: 2,
    rationale: "r",
    suggestion: null,
    confidence: 0.9,
    kind: "finding",
    trifecta_components: null,
    evidence: null,
    review_id: "r1",
    accepted_at: null,
    dismissed_at: null,
    ...over,
  } as FindingRecord;
}

function api(list: FindingRecord[], showFindings = true): DiffFindingApi {
  return {
    findings: list,
    showFindings,
    renderFinding: (f) => (
      <div key={f.id}>
        {f.title}
        {f.suggestion && <p>{f.suggestion}</p>}
      </div>
    ),
  };
}

function renderCard(props: { file?: PrFile; findings?: DiffFindingApi; commenting?: DiffCommentApi }) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ shell }}>
      <FileCard file={props.file ?? FILE} findings={props.findings} commenting={props.commenting} />
    </NextIntlClientProvider>,
  );
}

describe("FileCard findings", () => {
  it("shows the dot only when the file has findings, next to (not instead of) the comment counter", () => {
    renderCard({});
    expect(screen.queryByTestId("file-finding-dot")).not.toBeInTheDocument();
    cleanup();

    renderCard({ findings: api([finding({ file: "other.ts" })]) });
    expect(screen.queryByTestId("file-finding-dot")).not.toBeInTheDocument();
    cleanup();

    const commenting = {
      comments: [{ id: 1, path: "a.ts", line: 2, side: "RIGHT", created_at: "2024-01-01", in_reply_to_id: null }],
      canComment: false,
      showComments: false,
      posting: false,
      onSubmit: async () => undefined,
    } as unknown as DiffCommentApi;
    renderCard({ findings: api([finding({})]), commenting });
    const dot = screen.getByTestId("file-finding-dot");
    expect(dot).toHaveAttribute("aria-label", "Has review findings");
    expect(within(dot.parentElement!).getByText("1")).not.toBe(dot);
  });

  it("renders the line label and the card directly under the line, and hides the card but keeps label + dot when showFindings is false", () => {
    const { container } = renderCard({
      findings: api([finding({ id: "w", severity: "WARNING", start_line: 1, title: "Warn" }), finding({})]),
    });
    expect(screen.getAllByTestId("finding-line-label").map((e) => e.textContent)).toEqual(["warning", "blocker"]);
    const card = screen.getByText("Finding title");
    const row = screen.getByText("new").closest("div")!;
    expect(row.parentElement!.contains(card)).toBe(true);
    expect(container.querySelectorAll("[data-testid=finding-line-label]")).toHaveLength(2);
    cleanup();

    renderCard({ findings: api([finding({})], false) });
    expect(screen.queryByText("Finding title")).not.toBeInTheDocument();
    expect(screen.getByTestId("finding-line-label")).toHaveTextContent("blocker");
    expect(screen.getByTestId("file-finding-dot")).toBeInTheDocument();
  });

  it("labels a suggestion, lists out-of-patch findings in the unanchored block, also when there is no patch", () => {
    renderCard({ findings: api([finding({ severity: "SUGGESTION", id: "s", title: "Sugg" }), finding({ id: "far", start_line: 99, title: "Far away" })]) });
    expect(screen.getByTestId("finding-line-label")).toHaveTextContent("suggestion");
    expect(screen.getByTestId("unanchored-findings")).toHaveTextContent("Far away");
    expect(screen.getByTestId("unanchored-findings")).not.toHaveTextContent("Sugg");
    cleanup();

    renderCard({ file: { ...FILE, patch: null } as PrFile, findings: api([finding({})]) });
    expect(screen.getByTestId("unanchored-findings")).toHaveTextContent("Finding title");
  });

  it("does not anchor a finding to a deleted-only line that shares its number", () => {
    // old: 1 ctx, 2 gone, 3 tail  |  new: 1 ctx, 2 tail
    const patch = ["@@ -1,3 +1,2 @@", " ctx", "-gone", " tail"].join("\n");
    const file = { ...FILE, patch } as PrFile;
    // new-side line 3 does not exist (old line 3 does) -> unanchored, no line label
    renderCard({ file, findings: api([finding({ id: "x", start_line: 3, title: "Ghost" })]) });
    expect(screen.queryByTestId("finding-line-label")).not.toBeInTheDocument();
    expect(screen.getByTestId("unanchored-findings")).toHaveTextContent("Ghost");
    cleanup();

    // new-side line 2 is "tail", not the deleted "gone" (old line 2)
    renderCard({ file, findings: api([finding({ id: "y", start_line: 2, title: "OnTail" })]) });
    expect(screen.queryByTestId("unanchored-findings")).not.toBeInTheDocument();
    const row = screen.getByText("tail").closest("div")!;
    expect(row.parentElement!.contains(screen.getByText("OnTail"))).toBe(true);
    const gone = screen.getByText("gone").closest("div")!;
    expect(gone.parentElement!.contains(screen.getByText("OnTail")) && gone.contains(screen.getByText("OnTail"))).toBe(false);
  });

  it("shows the suggestion text in the in-diff finding card", () => {
    renderCard({ findings: api([finding({ suggestion: "Use a guard clause" })]) });
    expect(screen.getByText("Use a guard clause")).toBeVisible();
  });
});
