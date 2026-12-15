import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { AppError } from '../../platform/errors.js';

export const RUNNER_BUNDLE_MISSING_MESSAGE =
  'Runner bundle not built — run `cd agent-runner && pnpm install && pnpm build`';

/** The ncc output is ESM; shipped next to a `package.json` declaring it (`.devdigest/runner/`). */
export const RUNNER_PACKAGE_JSON = '{"type":"module"}\n';

const DEFAULT_BUNDLE_PATH = fileURLToPath(
  new URL('../../../../agent-runner/dist/index.js', import.meta.url),
);

export interface RunnerBundle {
  contents: string;
  size_bytes: number;
  sha256: string;
}

export function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/** Read the locally built runner bundle; a missing file is `runner_bundle_missing` (AC-20). */
export async function loadRunnerBundle(path: string = DEFAULT_BUNDLE_PATH): Promise<RunnerBundle> {
  let buf: Buffer;
  try {
    buf = await readFile(path);
  } catch {
    throw new AppError('runner_bundle_missing', RUNNER_BUNDLE_MISSING_MESSAGE, 500);
  }
  return { contents: buf.toString('utf8'), size_bytes: buf.byteLength, sha256: sha256Hex(buf) };
}
