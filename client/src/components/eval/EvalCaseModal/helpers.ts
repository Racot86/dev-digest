import type { EvalCaseCreateBody, EvalCaseStatus, EvalExpectationKind, Severity, FindingCategory } from "@devdigest/shared";

export interface CaseFormState {
  name: string;
  expectation_kind: EvalExpectationKind;
  file: string;
  start_line: string;
  end_line: string;
  severity: Severity | "";
  category: FindingCategory | "";
  notes: string;
}

export type FieldKey = keyof CaseFormState;
export type FieldErrors = Partial<Record<FieldKey, string>>;

export interface DiffRow {
  kind: "add" | "del" | "ctx" | "hunk";
  text: string;
  /** New-side line number (add / ctx rows only). */
  newNo: number | null;
}

const HUNK_RE = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

function stripPrefix(p: string): string {
  return p.replace(/^[ab]\//, "").replace(/\t.*$/, "");
}

/** Rows of the hunks of `file` inside a unified diff (empty when the file is absent). */
export function fileRows(diff: string, file: string): DiffRow[] {
  const lines = diff.split("\n");
  const rows: DiffRow[] = [];
  let inFile = false;
  let inHunk = false;
  let newNo = 0;
  for (const line of lines) {
    if (line.startsWith("diff --git ")) {
      inFile = false;
      inHunk = false;
      continue;
    }
    if (!inHunk && line.startsWith("+++ ")) {
      inFile = stripPrefix(line.slice(4)) === file;
      continue;
    }
    if (!inHunk && line.startsWith("--- ")) continue;
    const m = HUNK_RE.exec(line);
    if (m) {
      inHunk = true;
      newNo = Number(m[1]);
      if (inFile) rows.push({ kind: "hunk", text: line, newNo: null });
      continue;
    }
    if (!inFile || !inHunk) continue;
    if (line.startsWith("+")) rows.push({ kind: "add", text: line, newNo: newNo++ });
    else if (line.startsWith("-")) rows.push({ kind: "del", text: line, newNo: null });
    else if (line.startsWith("\\")) continue;
    else rows.push({ kind: "ctx", text: line, newNo: newNo++ });
  }
  return rows;
}

export function inRange(row: DiffRow, start: number, end: number): boolean {
  return row.newNo !== null && row.newNo >= start && row.newNo <= end;
}

export function parseLine(v: string): number | null {
  return /^\d+$/.test(v.trim()) && Number(v) >= 1 ? Number(v) : null;
}

/** Client-side checks mirroring the contract; messages are i18n keys. */
export function validate(f: CaseFormState): FieldErrors {
  const e: FieldErrors = {};
  if (!f.name.trim()) e.name = "errors.nameRequired";
  if (!f.file) e.file = "errors.fileRequired";
  const s = parseLine(f.start_line);
  const en = parseLine(f.end_line);
  if (s === null) e.start_line = "errors.lineInvalid";
  if (en === null) e.end_line = "errors.lineInvalid";
  if (s !== null && en !== null && en < s) e.end_line = "errors.rangeOrder";
  return e;
}

/** Create body for a finding-sourced case. Never carries `input` (the server derives it). */
export function buildCreateBody(
  findingId: string,
  f: CaseFormState,
  status: EvalCaseStatus,
): EvalCaseCreateBody {
  return {
    source: "finding",
    source_finding_id: findingId,
    name: f.name.trim(),
    expectation_kind: f.expectation_kind,
    file: f.file,
    start_line: Number(f.start_line),
    end_line: Number(f.end_line),
    severity: f.severity || null,
    category: f.category || null,
    notes: f.notes || null,
    status,
  };
}

const FIELDS: readonly FieldKey[] = [
  "name", "expectation_kind", "file", "start_line", "end_line", "severity", "category", "notes",
];

/** Best-effort extraction of per-field 422 messages from `ApiError.details`. */
export function fieldErrorsFrom(details: unknown): FieldErrors {
  const out: FieldErrors = {};
  const put = (k: unknown, msg: unknown) => {
    if (typeof k === "string" && (FIELDS as readonly string[]).includes(k) && typeof msg === "string") {
      out[k as FieldKey] ??= msg;
    }
  };
  if (!details || typeof details !== "object") return out;
  const d = details as Record<string, unknown>;
  put(d.field, d.message);
  for (const bag of [d.fields, d.fieldErrors]) {
    if (bag && typeof bag === "object") {
      for (const [k, v] of Object.entries(bag)) put(k, Array.isArray(v) ? v[0] : v);
    }
  }
  const issues = Array.isArray(details) ? details : d.issues;
  if (Array.isArray(issues)) {
    for (const i of issues as Array<{ path?: unknown[]; message?: unknown }>) put(i?.path?.[0], i?.message);
  }
  return out;
}

export function existingCaseIdFrom(details: unknown): string | null {
  const id = (details as { existing_case_id?: unknown } | null)?.existing_case_id;
  return typeof id === "string" ? id : null;
}

export const evalCaseHref = (agentId: string, caseId: string) =>
  `/agents/${agentId}?tab=evals&case=${encodeURIComponent(caseId)}`;

/** Paths touched by a unified diff (from `+++`/`--- ` headers); falls back to `fallback`. */
export function diffFiles(diff: string, fallback: readonly string[] = []): string[] {
  const out: string[] = [];
  let inHunk = false;
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) inHunk = false;
    else if (line.startsWith("@@")) inHunk = true;
    else if (!inHunk && line.startsWith("+++ ")) {
      const p = stripPrefix(line.slice(4));
      if (p && p !== "/dev/null" && !out.includes(p)) out.push(p);
    } else if (!inHunk && line.startsWith("--- ")) {
      const p = stripPrefix(line.slice(4));
      if (p && p !== "/dev/null" && !out.includes(p) && !diff.includes(`+++ b/${p}`)) out.push(p);
    }
  }
  return out.length ? out : [...fallback];
}

/** Live JSON preview of the structured expectation (read-only mirror of the form). */
export function expectedJson(f: CaseFormState, title: string): string {
  if (f.expectation_kind === "must_not_flag") return "[]";
  const item: Record<string, unknown> = {};
  if (f.severity) item.severity = f.severity;
  if (f.category) item.category = f.category;
  item.title = title;
  item.file = f.file;
  item.start_line = parseLine(f.start_line) ?? f.start_line;
  item.end_line = parseLine(f.end_line) ?? f.end_line;
  return JSON.stringify([item], null, 2);
}
