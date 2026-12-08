import { describe, it, expect } from "vitest";
import type { BlastRadius } from "@devdigest/shared";
import { graphLayout, truncateLabel } from "./graphLayout";
import { GRAPH_MAX_CALLERS_PER_SYMBOL, GRAPH_MAX_SYMBOLS } from "./constants";

const base = { changed_symbols: [], summary: "" };
const caller = (name: string, line = 1) => ({ name, file: `src/${name}.ts`, line });

describe("graphLayout", () => {
  it("lays out three columns, shares sinks between symbols and is deterministic", () => {
    const data: BlastRadius = {
      ...base,
      downstream: [
        { symbol: "a", callers: [caller("c1"), caller("c2")], endpoints_affected: ["GET /x"], crons_affected: ["nightly"] },
        { symbol: "b", callers: [caller("c3")], endpoints_affected: ["GET /x"], crons_affected: [] },
      ],
    };
    const l = graphLayout(data);
    expect(graphLayout(data)).toEqual(l);

    const kinds = (k: string) => l.nodes.filter((n) => n.kind === k);
    expect(kinds("symbol")).toHaveLength(2);
    expect(kinds("caller")).toHaveLength(3);
    expect(kinds("endpoint")).toHaveLength(1);
    expect(kinds("cron")).toHaveLength(1);
    // shared endpoint = one node, two edges
    expect(l.edges.filter((e) => e.to === "endpoint:GET /x")).toHaveLength(2);

    const [s, c, e] = [kinds("symbol")[0]!, kinds("caller")[0]!, kinds("endpoint")[0]!];
    expect(s.x).toBeLessThan(c.x);
    expect(c.x).toBeLessThan(e.x);
    // evenly spaced rows, height from the tallest column (3 callers)
    const ys = kinds("caller").map((n) => n.y);
    expect(ys[1]! - ys[0]!).toBe(ys[2]! - ys[1]!);
    expect(l.height).toBe(ys[2]! + c.h + 8);
    expect(kinds("caller")[0]!.title).toBe("src/c1.ts:1");
    expect(l.hidden).toBe(0);
  });

  it("caps symbols and callers per symbol and reports the hidden count", () => {
    const many = Array.from({ length: GRAPH_MAX_CALLERS_PER_SYMBOL + 2 }, (_, i) => caller(`k${i}`));
    const downstream = Array.from({ length: GRAPH_MAX_SYMBOLS + 3 }, (_, i) => ({
      symbol: `s${i}`, callers: many, endpoints_affected: [], crons_affected: [],
    }));
    const l = graphLayout({ ...base, downstream });
    expect(l.nodes.filter((n) => n.kind === "symbol")).toHaveLength(GRAPH_MAX_SYMBOLS);
    expect(l.nodes.filter((n) => n.kind === "caller")).toHaveLength(GRAPH_MAX_SYMBOLS * GRAPH_MAX_CALLERS_PER_SYMBOL);
    expect(l.hidden).toBe(3 + GRAPH_MAX_SYMBOLS * 2);
  });

  it("is empty without downstream and truncates long labels with an ellipsis", () => {
    const l = graphLayout({ ...base, downstream: [] });
    expect(l).toMatchObject({ nodes: [], edges: [], height: 0, hidden: 0 });
    expect(truncateLabel("abcdefghij", 5)).toBe("abcd…");
    expect(truncateLabel("abc", 5)).toBe("abc");
  });

  it("keeps same-named symbols from different files as separate nodes", () => {
    const l = graphLayout({
      ...base,
      downstream: [
        { symbol: "fmt", file: "a.ts", callers: [caller("x")], endpoints_affected: [], crons_affected: [] },
        { symbol: "fmt", file: "b.ts", callers: [caller("y")], endpoints_affected: [], crons_affected: [] },
      ],
    });
    const ids = l.nodes.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(l.nodes.filter((n) => n.kind === "symbol")).toHaveLength(2);
  });
});
