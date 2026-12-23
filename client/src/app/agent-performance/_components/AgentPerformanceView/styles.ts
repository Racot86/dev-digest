import type { CSSProperties } from "react";

export const s = {
  page: { padding: "20px 28px 40px", display: "flex", flexDirection: "column", gap: 16 } satisfies CSSProperties,
  title: { fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em", margin: 0 } satisfies CSSProperties,
  subtitle: { fontSize: 13, color: "var(--text-secondary)", marginTop: 3 } satisfies CSSProperties,
} as const;
