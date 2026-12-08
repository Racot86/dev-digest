import { describe, it, expect } from "vitest";
import { BLAST_POLL_MS, blastPollInterval, isCurableDegraded } from "./blast";

describe("blast polling rules", () => {
  it("polls only while curable-degraded and polling is on", () => {
    expect(blastPollInterval({ degraded: true, reason: "index_partial" }, true)).toBe(BLAST_POLL_MS);
    expect(blastPollInterval({ degraded: true }, true)).toBe(BLAST_POLL_MS);
    expect(blastPollInterval({ degraded: true, reason: "index_partial" }, false)).toBe(false);
    expect(blastPollInterval(undefined, true)).toBe(false);
  });

  it("stops once healthy or when a re-index cannot cure the reason", () => {
    expect(blastPollInterval({ degraded: false }, true)).toBe(false);
    for (const reason of ["no_changed_files", "flag_off", "repo_too_large"] as const) {
      expect(isCurableDegraded({ degraded: true, reason })).toBe(false);
      expect(blastPollInterval({ degraded: true, reason }, true)).toBe(false);
    }
  });
});
