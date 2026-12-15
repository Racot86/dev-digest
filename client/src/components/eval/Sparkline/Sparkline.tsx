/* Sparkline — tiny trend line with an end dot; null points are skipped, auto-scaled to its own range. */
const PAD = 3;

export function Sparkline({
  values,
  color = "var(--accent)",
  width = 84,
  height = 28,
  label,
}: {
  values: (number | null)[];
  color?: string;
  width?: number;
  height?: number;
  label?: string;
}) {
  const pts = values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v != null);
  if (pts.length < 2) return <span style={{ width, height, display: "inline-block" }} aria-hidden="true" />;
  const nums = pts.map((p) => p.v);
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const last = Math.max(values.length - 1, 1);
  const x = (i: number) => PAD + (i / last) * (width - PAD * 2);
  const y = (v: number) => (max === min ? height / 2 : height - PAD - ((v - min) / (max - min)) * (height - PAD * 2));
  const end = pts[pts.length - 1]!;
  return (
    <svg width={width} height={height} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <polyline
        points={pts.map((p) => `${x(p.i)},${y(p.v)}`).join(" ")}
        fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round"
      />
      <circle cx={x(end.i)} cy={y(end.v)} r={2.5} fill={color} />
    </svg>
  );
}
