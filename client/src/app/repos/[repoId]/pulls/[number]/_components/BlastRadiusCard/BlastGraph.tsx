"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { BlastRadius } from "@devdigest/shared";
import { callerHref } from "./helpers";
import { graphLayout, type GraphNode } from "./graphLayout";
import { GRAPH_NODE_H } from "./constants";
import { graphPaint, s } from "./styles";

interface BlastGraphProps {
  data: BlastRadius;
  repoFullName: string | null;
  headSha: string | null;
}

function NodeBox({ node }: { node: GraphNode }) {
  const p = graphPaint[node.kind];
  return (
    <>
      <title>{node.title}</title>
      <rect
        x={node.x}
        y={node.y}
        width={node.w}
        height={node.h}
        rx={node.kind === "endpoint" || node.kind === "cron" ? GRAPH_NODE_H / 2 : 6}
        fill={p.fill}
        stroke={p.stroke}
        strokeWidth={p.strokeWidth}
      />
      <text
        className="mono"
        x={node.x + 10}
        y={node.y + node.h / 2}
        dominantBaseline="central"
        fontSize={11}
        fontWeight={p.weight}
        fill={p.text}
      >
        {node.label}
      </text>
    </>
  );
}

/** Inline-SVG graph: changed symbols → callers → endpoints / crons. Layout comes from `graphLayout`. */
export function BlastGraph({ data, repoFullName, headSha }: BlastGraphProps) {
  const t = useTranslations("blast");
  const layout = React.useMemo(() => graphLayout(data), [data]);

  if (layout.nodes.length === 0) return <p style={s.text}>{t("graph.empty")}</p>;

  const byId = new Map(layout.nodes.map((n) => [n.id, n]));

  return (
    <div>
      <div style={s.graphWrap}>
        <svg
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          role="group"
          aria-label={t("graph.ariaLabel")}
        >
          <g aria-hidden="true">
            {layout.edges.map((e) => {
              const a = byId.get(e.from);
              const b = byId.get(e.to);
              if (!a || !b) return null;
              const x1 = a.x + a.w;
              const y1 = a.y + a.h / 2;
              const x2 = b.x;
              const y2 = b.y + b.h / 2;
              const mx = (x1 + x2) / 2;
              return <path key={e.id} d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`} {...graphPaint.edge} />;
            })}
          </g>
          {layout.nodes.map((n) => {
            const href =
              n.kind === "caller" && n.file != null && n.line != null
                ? callerHref(repoFullName, headSha, { file: n.file, line: n.line })
                : null;
            return href ? (
              <a key={n.id} href={href} target="_blank" rel="noopener noreferrer">
                <NodeBox node={n} />
              </a>
            ) : (
              <g key={n.id}>
                <NodeBox node={n} />
              </g>
            );
          })}
        </svg>
      </div>
      {layout.hidden > 0 && <p style={s.graphNote}>{t("graph.moreInTree", { count: layout.hidden })}</p>}
    </div>
  );
}
