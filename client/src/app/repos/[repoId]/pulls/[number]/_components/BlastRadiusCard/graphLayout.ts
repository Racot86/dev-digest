import type { BlastRadius } from "@devdigest/shared";
import {
  GRAPH_COL_GAP,
  GRAPH_LABEL_MAX_CHARS,
  GRAPH_MAX_CALLERS_PER_SYMBOL,
  GRAPH_MAX_SYMBOLS,
  GRAPH_NODE_H,
  GRAPH_NODE_W,
  GRAPH_PAD,
  GRAPH_ROW_GAP,
} from "./constants";

export type GraphNodeKind = "symbol" | "caller" | "endpoint" | "cron";

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  /** Possibly truncated text drawn in the node. */
  label: string;
  /** Full text for the `<title>` tooltip. */
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Callers only: where the link points (resolved to a URL by the component). */
  file?: string;
  line?: number;
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
}

export interface GraphLayout {
  nodes: GraphNode[];
  edges: GraphEdge[];
  width: number;
  height: number;
  /** Symbols + callers left out because of the caps. */
  hidden: number;
}

export function truncateLabel(text: string, max = GRAPH_LABEL_MAX_CHARS): string {
  return text.length <= max ? text : `${text.slice(0, Math.max(1, max - 1))}…`;
}

const COL_X = [0, 1, 2].map((i) => GRAPH_PAD + i * (GRAPH_NODE_W + GRAPH_COL_GAP));
const rowY = (i: number) => GRAPH_PAD + i * (GRAPH_NODE_H + GRAPH_ROW_GAP);

/**
 * Deterministic three-column layout: changed symbols → callers → endpoints/crons.
 * Server order is kept (nothing is re-sorted); an endpoint/cron shared by several
 * symbols is ONE node with several incoming edges.
 */
export function graphLayout(data: BlastRadius): GraphLayout {
  const groups = data.downstream.slice(0, GRAPH_MAX_SYMBOLS);
  let hidden = Math.max(0, data.downstream.length - groups.length);

  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const cols: GraphNode[][] = [[], [], []];
  const sinks = new Map<string, GraphNode>();

  const add = (col: 0 | 1 | 2, node: Omit<GraphNode, "x" | "y" | "w" | "h">): GraphNode => {
    const full: GraphNode = {
      ...node,
      x: COL_X[col]!,
      y: rowY(cols[col]!.length),
      w: GRAPH_NODE_W,
      h: GRAPH_NODE_H,
    };
    cols[col]!.push(full);
    nodes.push(full);
    return full;
  };

  groups.forEach((g, si) => {
    const sym = add(0, { id: `s:${si}`, kind: "symbol", label: truncateLabel(`${g.symbol}()`), title: `${g.symbol}()` });

    const shown = g.callers.slice(0, GRAPH_MAX_CALLERS_PER_SYMBOL);
    hidden += g.callers.length - shown.length;
    shown.forEach((c, ci) => {
      const caller = add(1, {
        id: `c:${si}:${ci}`,
        kind: "caller",
        label: truncateLabel(c.name),
        title: `${c.file}:${c.line}`,
        file: c.file,
        line: c.line,
      });
      edges.push({ id: `${sym.id}>${caller.id}`, from: sym.id, to: caller.id });
    });

    const sinkEdges = (kind: "endpoint" | "cron", names: string[]) => {
      for (const name of names) {
        const key = `${kind}:${name}`;
        let sink = sinks.get(key);
        if (!sink) {
          sink = add(2, { id: key, kind, label: truncateLabel(name), title: name });
          sinks.set(key, sink);
        }
        edges.push({ id: `${sym.id}>${sink.id}`, from: sym.id, to: sink.id });
      }
    };
    sinkEdges("endpoint", g.endpoints_affected);
    sinkEdges("cron", g.crons_affected);
  });

  const tallest = Math.max(0, ...cols.map((c) => c.length));
  return {
    nodes,
    edges,
    hidden,
    width: COL_X[2]! + GRAPH_NODE_W + GRAPH_PAD,
    height: tallest === 0 ? 0 : rowY(tallest - 1) + GRAPH_NODE_H + GRAPH_PAD,
  };
}
