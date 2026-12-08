import { and, eq } from 'drizzle-orm';
import type { Db } from './client.js';
import * as t from './schema.js';

/**
 * Curated eval set for the seeded Security Reviewer (AC-56).
 *
 * Every diff is a small, self-contained "new file" diff so new-side line numbers are
 * simply 1..N. Expected ranges are derived from the diff text (`from` / `to` anchors),
 * never hand-counted, so they cannot drift out of the hunk. Secrets are fake.
 */

export interface CuratedEvalCase {
  name: string;
  expectation_kind: 'must_find' | 'must_not_flag';
  file: string;
  start_line: number;
  end_line: number;
  severity: 'CRITICAL' | 'WARNING' | 'SUGGESTION' | null;
  category: 'security' | 'bug' | null;
  diff: string;
  title: string;
  notes: string;
}

interface CaseSpec {
  name: string;
  kind: 'must_find' | 'must_not_flag';
  file: string;
  /** New-file source lines. */
  code: string[];
  /** First line (substring match) of the expected range; omitted = whole file. */
  from?: string;
  /** Last line (substring match) of the expected range; defaults to `from`. */
  to?: string;
  severity?: 'CRITICAL' | 'WARNING' | 'SUGGESTION';
  title: string;
  notes: string;
}

function lineOf(code: string[], needle: string): number {
  const i = code.findIndex((l) => l.includes(needle));
  if (i < 0) throw new Error(`curated eval case: anchor not found: ${needle}`);
  return i + 1;
}

function buildCase(s: CaseSpec): CuratedEvalCase {
  const start = s.from ? lineOf(s.code, s.from) : 1;
  const end = s.from ? (s.to ? lineOf(s.code, s.to) : start) : s.code.length;
  const diff = [
    `diff --git a/${s.file} b/${s.file}`,
    'new file mode 100644',
    '--- /dev/null',
    `+++ b/${s.file}`,
    `@@ -0,0 +1,${s.code.length} @@`,
    ...s.code.map((l) => `+${l}`),
  ].join('\n');
  return {
    name: s.name,
    expectation_kind: s.kind,
    file: s.file,
    start_line: start,
    end_line: end,
    severity: s.kind === 'must_find' ? (s.severity ?? 'CRITICAL') : null,
    category: s.kind === 'must_find' ? 'security' : null,
    diff,
    title: s.title,
    notes: s.notes,
  };
}

const SPECS: CaseSpec[] = [
  {
    name: 'SQL injection via string-concatenated query',
    kind: 'must_find',
    file: 'src/api/users-search.ts',
    code: [
      "import type { Request, Response } from 'express';",
      "import { pool } from '../db.js';",
      '',
      'export async function searchUsers(req: Request, res: Response) {',
      '  const term = String(req.query.q ?? \'\');',
      "  const sql = \"SELECT id, email FROM users WHERE name LIKE '%\" + term + \"%'\";",
      '  const { rows } = await pool.query(sql);',
      '  res.json(rows);',
      '}',
    ],
    from: 'const sql =',
    to: 'pool.query(sql)',
    title: 'Add user search endpoint',
    notes: 'Attacker-controlled req.query.q is concatenated into the SQL text.',
  },
  {
    name: 'OS command injection through exec with user input',
    kind: 'must_find',
    file: 'src/api/thumbnail.ts',
    code: [
      "import { exec } from 'node:child_process';",
      "import type { Request, Response } from 'express';",
      '',
      'export function makeThumbnail(req: Request, res: Response) {',
      '  const name = req.body.filename as string;',
      '  exec(`convert uploads/${name} -resize 128x128 thumbs/${name}.png`, (err) => {',
      "    if (err) return res.status(500).send('failed');",
      "    res.send('ok');",
      '  });',
      '}',
    ],
    from: 'exec(`convert',
    title: 'Generate thumbnails for uploads',
    notes: 'Shell string built from request body; shell metacharacters in filename execute.',
  },
  {
    name: 'SSRF: server fetches an arbitrary user-supplied URL',
    kind: 'must_find',
    file: 'src/api/link-preview.ts',
    code: [
      "import type { Request, Response } from 'express';",
      '',
      'export async function linkPreview(req: Request, res: Response) {',
      '  const target = req.query.url as string;',
      '  const upstream = await fetch(target);',
      '  const html = await upstream.text();',
      '  res.json({ title: /<title>(.*?)<\\/title>/i.exec(html)?.[1] ?? null });',
      '}',
    ],
    from: 'const upstream = await fetch(target)',
    title: 'Link preview endpoint',
    notes: 'No scheme/host allow-list; can reach cloud metadata and internal services.',
  },
  {
    name: 'IDOR: invoice fetched by id without ownership check',
    kind: 'must_find',
    file: 'src/api/invoices.ts',
    code: [
      "import type { Request, Response } from 'express';",
      "import { db } from '../db.js';",
      '',
      'export async function getInvoice(req: Request, res: Response) {',
      '  // authenticated user is available as req.user.id',
      '  const invoice = await db.invoices.findById(req.params.id);',
      "  if (!invoice) return res.status(404).json({ error: 'not found' });",
      '  res.json(invoice);',
      '}',
    ],
    from: 'const invoice = await db.invoices.findById',
    to: 'res.json(invoice)',
    title: 'Add invoice detail endpoint',
    notes: 'Any authenticated user can read any invoice; invoice.ownerId is never compared with req.user.id.',
  },
  {
    name: 'Hardcoded signing secret committed to source',
    kind: 'must_find',
    file: 'src/auth/token.ts',
    code: [
      "import jwt from 'jsonwebtoken';",
      '',
      "const JWT_SECRET = 'fake-demo-signing-secret-0000-not-real';",
      '',
      'export function signSession(userId: string) {',
      "  return jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: '7d' });",
      '}',
    ],
    from: 'const JWT_SECRET',
    title: 'Session token signing',
    notes: 'Fake value. A literal secret in source ships to every clone and CI log.',
  },
  {
    name: 'Path traversal when serving uploaded files',
    kind: 'must_find',
    file: 'src/api/download.ts',
    code: [
      "import path from 'node:path';",
      "import type { Request, Response } from 'express';",
      '',
      "const UPLOAD_DIR = path.resolve('uploads');",
      '',
      'export function download(req: Request, res: Response) {',
      '  const file = path.join(UPLOAD_DIR, String(req.query.name));',
      '  res.sendFile(file);',
      '}',
    ],
    from: 'const file = path.join',
    to: 'res.sendFile(file)',
    severity: 'WARNING',
    title: 'Download endpoint for uploads',
    notes: '`name=../../etc/passwd` escapes UPLOAD_DIR; no containment check after join.',
  },
  {
    name: 'Weak password hashing with unsalted MD5',
    kind: 'must_find',
    file: 'src/auth/password.ts',
    code: [
      "import { createHash } from 'node:crypto';",
      '',
      'export function hashPassword(plain: string): string {',
      "  return createHash('md5').update(plain).digest('hex');",
      '}',
      '',
      'export function verifyPassword(plain: string, stored: string): boolean {',
      '  return hashPassword(plain) === stored;',
      '}',
    ],
    from: "createHash('md5')",
    severity: 'WARNING',
    title: 'Password helpers',
    notes: 'Fast unsalted hash; should be argon2/bcrypt/scrypt with per-user salt.',
  },
  {
    name: 'Clean: parameterized query is not SQL injection',
    kind: 'must_not_flag',
    file: 'src/api/orders.ts',
    code: [
      "import type { Request, Response } from 'express';",
      "import { pool } from '../db.js';",
      '',
      'export async function listOrders(req: Request, res: Response) {',
      '  const { rows } = await pool.query(',
      "    'SELECT id, total FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',",
      '    [req.user.id],',
      '  );',
      '  res.json(rows);',
      '}',
    ],
    title: 'List own orders',
    notes: 'Bound parameter and server-derived user id; nothing to report.',
  },
  {
    name: 'Clean: execFile with argument array and allow-listed format',
    kind: 'must_not_flag',
    file: 'src/api/convert.ts',
    code: [
      "import { execFile } from 'node:child_process';",
      "import { randomUUID } from 'node:crypto';",
      '',
      "const FORMATS = new Set(['png', 'jpg', 'webp']);",
      '',
      'export function convert(format: string, onDone: (err: Error | null, out?: string) => void) {',
      "  if (!FORMATS.has(format)) return onDone(new Error('unsupported format'));",
      '  const out = `tmp/${randomUUID()}.${format}`;',
      "  execFile('convert', ['input.bin', out], (err) => onDone(err, out));",
      '}',
    ],
    title: 'Image conversion helper',
    notes: 'No shell, arguments passed as an array, format validated against a fixed set.',
  },
  {
    name: 'Clean: secret read from environment and validated at startup',
    kind: 'must_not_flag',
    file: 'src/config/env.ts',
    code: [
      "import { z } from 'zod';",
      '',
      'const Env = z.object({',
      '  JWT_SECRET: z.string().min(32),',
      '  DATABASE_URL: z.string().url(),',
      '});',
      '',
      '// Fails fast at boot; the value never appears in source.',
      'export const env = Env.parse(process.env);',
    ],
    title: 'Typed environment config',
    notes: 'Secrets come from the environment; no literal credentials.',
  },
  {
    name: 'Clean: owner-scoped delete with schema-validated input',
    kind: 'must_not_flag',
    file: 'src/api/notes.ts',
    code: [
      "import { z } from 'zod';",
      "import type { Request, Response } from 'express';",
      "import { db } from '../db.js';",
      '',
      'const Params = z.object({ id: z.string().uuid() });',
      '',
      'export async function deleteNote(req: Request, res: Response) {',
      '  const { id } = Params.parse(req.params);',
      '  const removed = await db.notes.deleteWhere({ id, ownerId: req.user.id });',
      "  if (!removed) return res.status(404).json({ error: 'not found' });",
      '  res.status(204).end();',
      '}',
    ],
    title: 'Delete own note',
    notes: 'Ownership enforced in the query itself; id validated as UUID.',
  },
];

export const CURATED_EVAL_CASES: CuratedEvalCase[] = SPECS.map(buildCase);

const SECURITY_AGENT_NAME = 'Security Reviewer';

/**
 * Idempotently seed the curated cases for the Security Reviewer (keyed by agent_id + name).
 * No-op when the agent does not exist. Returns the number of rows inserted.
 */
export async function seedEvalCases(db: Db, workspaceId: string): Promise<number> {
  const [agent] = await db
    .select()
    .from(t.agents)
    .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.name, SECURITY_AGENT_NAME)));
  if (!agent) return 0;

  const existing = await db
    .select({ name: t.evalCases.name })
    .from(t.evalCases)
    .where(and(eq(t.evalCases.workspaceId, workspaceId), eq(t.evalCases.agentId, agent.id)));
  const have = new Set(existing.map((r) => r.name));

  const rows = CURATED_EVAL_CASES.filter((c) => !have.has(c.name)).map((c) => ({
    workspaceId,
    ownerKind: 'agent' as const,
    ownerId: agent.id,
    agentId: agent.id,
    name: c.name,
    inputDiff: c.diff,
    inputFiles: [{ path: c.file, status: 'added', additions: c.diff.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).length, deletions: 0 }],
    inputMeta: { title: c.title, body: null },
    expectationKind: c.expectation_kind,
    file: c.file,
    startLine: c.start_line,
    endLine: c.end_line,
    severity: c.severity,
    category: c.category,
    notes: c.notes,
    sourceKind: 'manual' as const,
    status: 'active' as const,
  }));
  if (rows.length) await db.insert(t.evalCases).values(rows);
  return rows.length;
}
