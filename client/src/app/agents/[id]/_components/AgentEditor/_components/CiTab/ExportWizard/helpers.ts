import type { CiFile } from "@devdigest/shared";

/** Only the generated workflow file is editable in Preview (AC-8). */
export function isWorkflowFile(f: CiFile): boolean {
  return f.editable && f.path.startsWith(".github/workflows/");
}

/** The runner bundle is shown as size + SHA-256, never its contents. */
export function isRunnerBundle(f: CiFile): boolean {
  return f.path.startsWith(".devdigest/runner/") && f.path.endsWith("index.js");
}

export function formatBytes(n: number | undefined): string {
  if (n == null) return "—";
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${n} B`;
}
