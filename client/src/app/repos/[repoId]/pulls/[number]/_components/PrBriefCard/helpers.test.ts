import { describe, it, expect } from "vitest";
import type { PrFile, ReviewRecord } from "@devdigest/shared";
import { isInPrDiff, latestVerdictReview, missingLabelKey, parseFileRef, severityRank } from "./helpers";

const rev = (id: string, kind: string, verdict: string | null, created_at: string) =>
  ({ id, kind, verdict, created_at }) as unknown as ReviewRecord;

describe("PrBriefCard helpers", () => {
  it("latestVerdictReview picks the newest review-kind record that has a verdict", () => {
    const list = [
      rev("old", "review", "comment", "2024-01-01T00:00:00Z"),
      rev("new", "review", "approve", "2024-03-01T00:00:00Z"),
      rev("newer-no-verdict", "review", null, "2024-04-01T00:00:00Z"),
      rev("newer-other-kind", "ask", "approve", "2024-05-01T00:00:00Z"),
    ];
    expect(latestVerdictReview(list)?.id).toBe("new");
    expect(latestVerdictReview([])).toBeNull();
    expect(latestVerdictReview(undefined)).toBeNull();
  });

  it("isInPrDiff matches exact paths only", () => {
    const files = [{ path: "src/a.ts" }] as PrFile[];
    expect(isInPrDiff(files, "src/a.ts")).toBe(true);
    expect(isInPrDiff(files, "./src/a.ts")).toBe(false);
    expect(isInPrDiff(files, "src/b.ts")).toBe(false);
  });

  it("parseFileRef splits a trailing :line and ignores line 0", () => {
    expect(parseFileRef("src/a.ts:12")).toEqual({ file: "src/a.ts", line: 12 });
    expect(parseFileRef("src/a.ts")).toEqual({ file: "src/a.ts", line: null });
    expect(parseFileRef("src/a.ts:0")).toEqual({ file: "src/a.ts", line: null });
  });

  it("missingLabelKey translates known sources only; severityRank orders high first", () => {
    expect(missingLabelKey("blast")).toBe("blast");
    expect(missingLabelKey("docs/spec.md")).toBeNull();
    expect(severityRank("high")).toBeLessThan(severityRank("medium"));
    expect(severityRank("medium")).toBeLessThan(severityRank("low"));
  });
});
