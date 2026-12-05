import { describe, it, expect, vi } from 'vitest';
import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { SmartDiff } from '@devdigest/shared';
import { createSmartDiffRoutes, type SmartDiffLoader } from '../src/modules/smart-diff/routes.js';
import type { Container } from '../src/platform/container.js';

const PR_ID = '11111111-1111-4111-8111-111111111111';
const ORDER = ['core', 'tests', 'wiring', 'docs', 'boilerplate'];

async function appWith(loader: SmartDiffLoader) {
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorate('container', {
    db: {},
    auth: {
      currentUser: async () => ({ id: 'u' }),
      currentWorkspace: async () => ({ id: 'ws' }),
    },
  } as unknown as Container);
  await app.register(createSmartDiffRoutes({ loadInputs: loader }));
  return app;
}

const file = (path: string) => ({ path, additions: 2, deletions: 1 });

describe('GET /pulls/:id/smart-diff', () => {
  it('returns five ordered groups and no finding lines without findings', async () => {
    const app = await appWith(async () => ({
      files: [file('pnpm-lock.yaml'), file('src/a.ts'), file('src/a.test.ts')],
      findings: [],
    }));
    const res = await app.inject({ method: 'GET', url: `/pulls/${PR_ID}/smart-diff` });
    expect(res.statusCode).toBe(200);
    const body = SmartDiff.parse(res.json());
    expect(body.groups.map((g) => g.role)).toEqual(ORDER);
    expect(body.groups.flatMap((g) => g.files).every((f) => f.finding_lines.length === 0)).toBe(true);
    await app.close();
  });

  it('attaches finding lines to the right file', async () => {
    const app = await appWith(async () => ({
      files: [file('src/a.ts'), file('src/b.ts')],
      findings: [
        { file: 'src/b.ts', start_line: 9 },
        { file: 'src/b.ts', start_line: 4 },
      ],
    }));
    const body = SmartDiff.parse(
      (await app.inject({ method: 'GET', url: `/pulls/${PR_ID}/smart-diff` })).json(),
    );
    const files = body.groups[0]!.files;
    expect(files.find((f) => f.path === 'src/a.ts')!.finding_lines).toEqual([]);
    expect(files.find((f) => f.path === 'src/b.ts')!.finding_lines).toEqual([4, 9]);
    await app.close();
  });

  it('passes the workspace id and the path id to the loader', async () => {
    const loader = vi.fn(async () => ({ files: [], findings: [] }));
    const app = await appWith(loader as unknown as SmartDiffLoader);
    await app.inject({ method: 'GET', url: `/pulls/${PR_ID}/smart-diff` });
    expect(loader).toHaveBeenCalledWith(expect.anything(), 'ws', PR_ID);
    await app.close();
  });

  it('404s when the PR is not found', async () => {
    const app = await appWith(async () => null);
    const res = await app.inject({ method: 'GET', url: `/pulls/${PR_ID}/smart-diff` });
    expect(res.statusCode).toBe(404);
    await app.close();
  });

  it('rejects a non-uuid id with a validation error', async () => {
    const loader = vi.fn(async () => ({ files: [], findings: [] }));
    const app = await appWith(loader as unknown as SmartDiffLoader);
    const res = await app.inject({ method: 'GET', url: '/pulls/not-a-uuid/smart-diff' });
    expect(res.statusCode).toBe(400);
    expect(loader).not.toHaveBeenCalled();
    await app.close();
  });
});
