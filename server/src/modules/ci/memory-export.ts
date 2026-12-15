export interface MemoryExportRow {
  kind: string;
  content: string;
  confidence: number | null;
  createdAt: Date;
}

/** `.devdigest/memory.jsonl` — only {kind, content, confidence, created_at} per line (AC-62). */
export function buildMemoryJsonl(rows: readonly MemoryExportRow[]): string {
  if (rows.length === 0) return '';
  return (
    rows
      .map((r) =>
        JSON.stringify({
          kind: r.kind,
          content: r.content,
          confidence: r.confidence,
          created_at: r.createdAt.toISOString(),
        }),
      )
      .join('\n') + '\n'
  );
}
