import { describe, it, expect } from "vitest";
import { callerHref, callerLabel, reasonKey, statItems, statsOf } from "./helpers";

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

  it("derives stats when the payload has none", () => {
    const stats = statsOf({
      changed_symbols: [{ name: "a", file: "a.ts", kind: "function" }],
      downstream: [
        {
          symbol: "a",
          callers: [{ name: "b", file: "b.ts", line: 1 }],
          endpoints_affected: ["GET /x"],
          crons_affected: [],
        },
      ],
      summary: "",
      unattributed_endpoints: ["GET /x", "GET /y"],
    });
    expect(stats).toEqual({ symbols: 1, callers: 1, endpoints: 2, crons: 0 });
  });

  it("maps reasons to message keys with a no_data fallback", () => {
    expect(reasonKey("index_partial")).toBe("reason.index_partial");
    expect(reasonKey(undefined)).toBe("reason.no_data");
  });
});
