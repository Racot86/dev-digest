import { describe, it, expect } from "vitest";
import messages from "../../../../../../../../messages/en/blast.json";
import { callerHref, callerLabel, canResync, formatMergedDate, reasonKey, statItems, statsOf } from "./helpers";

describe("blast helpers", () => {
  it("builds a head-pinned GitHub link to the caller line", () => {
    expect(callerHref("o/r", "abc123", { file: "src/x.ts", line: 12 })).toBe(
      "https://github.com/o/r/blob/abc123/src/x.ts#L12",
    );
    expect(callerHref("o/r", "abc", { file: "src/my dir/x.ts", line: 3 })).toBe(
      "https://github.com/o/r/blob/abc/src/my%20dir/x.ts#L3",
    );
  });

  it("returns null without a repo or sha", () => {
    expect(callerHref(null, "abc", { file: "a.ts", line: 1 })).toBeNull();
    expect(callerHref("o/r", null, { file: "a.ts", line: 1 })).toBeNull();
  });

  it("labels callers as file:line", () => {
    expect(callerLabel({ file: "src/x.ts", line: 12 })).toBe("src/x.ts:12");
  });

  it("orders stats symbols, callers, endpoints, crons", () => {
    const items = statItems({ symbols: 2, callers: 14, endpoints: 3, crons: 1 });
    expect(items.map((i) => i.key)).toEqual(["symbols", "callers", "endpoints", "crons"]);
    expect(items.map((i) => i.value)).toEqual([2, 14, 3, 1]);
  });

  it("reads a missing stats object as zeros (no derivation)", () => {
    expect(statsOf({})).toEqual({ symbols: 0, callers: 0, endpoints: 0, crons: 0 });
    expect(statsOf({ stats: { symbols: 1, callers: 2, endpoints: 3, crons: 4 } }).callers).toBe(2);
  });

  it("only offers re-sync when a re-index can help", () => {
    expect(canResync("no_changed_files")).toBe(false);
    expect(canResync("flag_off")).toBe(false);
    expect(canResync("repo_too_large")).toBe(false);
    expect(canResync("index_partial")).toBe(true);
    expect(canResync(undefined)).toBe(true);
  });

  it("formats merge dates per locale and tolerates garbage", () => {
    expect(formatMergedDate("2026-03-05T10:00:00Z", "en")).toBe("Mar 5, 2026");
    expect(formatMergedDate("nope", "en")).toBe("");
  });

  it("keeps stat keys in step with the stat.* messages", () => {
    expect(Object.keys(messages.stat).sort()).toEqual(statItems(statsOf({})).map((i) => i.key).sort());
  });

  it("maps reasons to message keys with a no_data fallback", () => {
    expect(reasonKey("index_partial")).toBe("reason.index_partial");
    expect(reasonKey(undefined)).toBe("reason.no_data");
  });
});
