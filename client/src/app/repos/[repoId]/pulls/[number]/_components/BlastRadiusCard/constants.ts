/* UI timings and drawing sizes for the blast card (NOT domain limits — those come from the API). */

/** Max time to keep polling after a re-sync while the answer is still degraded. */
export const BLAST_POLL_MAX_MS = 90_000;

/** Graph view: what is drawn at most (the rest is reachable in the tree view). */
export const GRAPH_MAX_SYMBOLS = 8;
export const GRAPH_MAX_CALLERS_PER_SYMBOL = 6;

/** Graph geometry (SVG user units). */
export const GRAPH_NODE_W = 188;
export const GRAPH_NODE_H = 26;
export const GRAPH_ROW_GAP = 10;
export const GRAPH_COL_GAP = 84;
export const GRAPH_PAD = 8;
/** Longest label (chars) that fits a node at 11px mono before it is cut with an ellipsis. */
export const GRAPH_LABEL_MAX_CHARS = 24;
