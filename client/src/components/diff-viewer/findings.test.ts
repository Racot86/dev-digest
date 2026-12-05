import { describe, it, expect } from "vitest";
import type { FindingRecord } from "@devdigest/shared";
import { parsePatch } from "./helpers";
import { keysForLine } from "./comments";
import { findingsForFile, partitionFindings, topSeverity } from "./findings";

const PATCH = ["@@ -1,3 +1,3 @@", " ctx", "-old", "+new", " tail"].join("\n");

function finding(over: Partial<FindingRecord>): FindingRecord {
  return {
    id: "f",
    severity: "WARNING",
    category: "bug",
    title: "t",
    file: "a.ts",
    start_line: 1,
    end_line: 1,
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

function renderedKeys(patch: string | null): Set<string> {
  const keys = new Set<string>();
  for (const ln of parsePatch(patch)) for (const k of keysForLine(ln)) keys.add(k);
  return keys;
}

describe("diff-viewer finding anchoring", () => {
  it("anchors to add and ctx lines by new line number, not to del lines", () => {
    // new numbering: ctx=1, add(new)=2, tail=3; del(old)=2 must not match RIGHT:2 twice
    const ctx = finding({ id: "c", start_line: 1 });
    const add = finding({ id: "a", start_line: 2 });
    const { matched, unanchored } = partitionFindings([ctx, add], renderedKeys(PATCH));
    expect(matched.get("RIGHT:1")).toEqual([ctx]);
    expect(matched.get("RIGHT:2")).toEqual([add]);
    expect(unanchored).toEqual([]);
    // a del-only line number (old side) yields no RIGHT key
    const del = parsePatch(PATCH).find((l) => l.kind === "del")!;
    expect(keysForLine(del)).toEqual(["LEFT:2"]);
  });

  it("puts out-of-patch and patch-less findings in unanchored", () => {
    const far = finding({ id: "x", start_line: 99 });
    expect(partitionFindings([far], renderedKeys(PATCH)).unanchored).toEqual([far]);
    expect(partitionFindings([far, finding({ id: "y" })], renderedKeys(null)).unanchored).toHaveLength(2);
  });

  it("groups two findings on one line, picks the top severity, filters by file", () => {
    const w = finding({ id: "w", severity: "WARNING", start_line: 2 });
    const c = finding({ id: "c", severity: "CRITICAL", start_line: 2 });
    const other = finding({ id: "o", file: "b.ts", start_line: 2 });
    const mine = findingsForFile([w, c, other], "a.ts");
    expect(mine).toEqual([w, c]);
    const { matched } = partitionFindings(mine, renderedKeys(PATCH));
    expect(matched.get("RIGHT:2")).toHaveLength(2);
    expect(topSeverity(matched.get("RIGHT:2")!)).toBe("CRITICAL");
  });
});
