import { describe, it, expect } from "vitest";
import type { FindingRecord, PrFile, ReviewRecord, SmartDiff } from "@devdigest/shared";
import { groupFiles, hasReview, latestReviewFindings } from "./helpers";

const finding = (id: string): FindingRecord => ({ id }) as FindingRecord;
function review(over: Partial<ReviewRecord> & { id: string }): ReviewRecord {
  return { agent_id: "a1", kind: "review", created_at: "2024-01-01T00:00:00Z", findings: [], ...over } as ReviewRecord;
}
const file = (path: string) => ({ path, additions: 1, deletions: 0, patch: "" }) as PrFile;
const sdFile = (path: string, lines: number[] = []) => ({ path, additions: 1, deletions: 0, finding_lines: lines });
const diff = (groups: SmartDiff["groups"]): SmartDiff => ({
  groups,
  split_suggestion: { too_big: false, total_lines: 0, proposed_splits: [] },
});

describe("smart diff helpers", () => {
  it("latestReviewFindings keeps the newest review per agent and ignores summaries", () => {
    const out = latestReviewFindings([
      review({ id: "old", created_at: "2024-01-01T00:00:00Z", findings: [finding("old")] }),
      review({ id: "new", created_at: "2024-01-02T00:00:00Z", findings: [finding("new")] }),
      review({ id: "b", agent_id: "a2", findings: [finding("b")] }),
      review({ id: "s", agent_id: "a3", kind: "summary", findings: [finding("s")] }),
    ]);
    expect(out.map((f) => f.id).sort()).toEqual(["b", "new"]);
    expect(hasReview([review({ id: "s", kind: "summary" })])).toBe(false);
    expect(hasReview([review({ id: "r" })])).toBe(true);
  });

  it("latestReviewFindings breaks timestamp ties on id, whatever the input order", () => {
    const a = review({ id: "r1", findings: [finding("a")] });
    const b = review({ id: "r2", findings: [finding("b")] });
    expect(latestReviewFindings([a, b]).map((f) => f.id)).toEqual(["b"]);
    expect(latestReviewFindings([b, a]).map((f) => f.id)).toEqual(["b"]);
  });

  it("groupFiles keeps group order, drops empty groups, counts files not lines, orders by prFiles", () => {
    const prFiles = [file("a.ts"), file("b.test.ts"), file("c.ts"), file("pnpm-lock.yaml")];
    const groups = groupFiles(
      prFiles,
      diff([
        { role: "core", files: [sdFile("c.ts", [1, 2, 3]), sdFile("a.ts")] },
        { role: "tests", files: [sdFile("b.test.ts")] },
        { role: "wiring", files: [] },
        { role: "docs", files: [] },
        { role: "boilerplate", files: [sdFile("pnpm-lock.yaml")] },
      ]),
    )!;
    expect(groups.map((g) => g.role)).toEqual(["core", "tests", "boilerplate"]);
    expect(groups[0]!.files.map((f) => f.path)).toEqual(["a.ts", "c.ts"]);
    expect(groups[0]!.filesWithFindings).toBe(1);
    expect(groups[1]!.filesWithFindings).toBe(0);
  });

  it("groupFiles returns null for undefined or incomplete coverage", () => {
    const prFiles = [file("a.ts"), file("b.ts")];
    expect(groupFiles(prFiles, undefined)).toBeNull();
    expect(groupFiles(prFiles, diff([{ role: "core", files: [sdFile("a.ts")] }]))).toBeNull();
    expect(
      groupFiles(prFiles, diff([{ role: "core", files: [sdFile("a.ts"), sdFile("b.ts"), sdFile("zzz.ts")] }])),
    ).toBeNull();
  });
});
