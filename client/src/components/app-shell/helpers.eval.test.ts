import { describe, it, expect } from "vitest";
import { activeKeyFor } from "./helpers";
import { NAV } from "../../vendor/ui/nav";

describe("Eval Dashboard nav", () => {
  it("has a /eval entry that stays highlighted on the dashboard and per-agent pages", () => {
    // Contract: the sidebar links to /eval and both eval routes resolve to the `eval` key.
    expect(JSON.stringify(NAV)).toContain('"href":"/eval"');
    expect(activeKeyFor("/eval")).toBe("eval");
    expect(activeKeyFor("/eval/agent-1")).toBe("eval");
  });
});
