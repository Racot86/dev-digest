/**
 * devdigest_get_blast_radius — read-only tool.
 *
 * Resolves (repo, pr#) to a pull id and returns the same blast-radius map the
 * PR page shows (GET /pulls/:id/blast), compacted. Order is the server's.
 * A degraded answer is NOT an error: it is returned with `degraded` + `reason`.
 *
 * Layer: presentation/transport — I/O via `client`, id resolution and shaping
 * via injected application-core functions.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ApiError, type DevDigestClient } from '../http/client.js';
import type { resolvePullId as ResolvePullIdFn } from '../core/resolve.js';
import type { compactBlast as CompactBlastFn } from '../core/blast.js';
import { toolOk, toolError } from '../format.js';

const inputSchema = {
  repo: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .describe("Repository as 'owner/name' (or bare name if unambiguous)."),
  pr: z.number().int().positive().describe('Pull request number, e.g. 42.'),
};

export type GetBlastRadiusDeps = {
  resolvePullId: typeof ResolvePullIdFn;
  compactBlast: typeof CompactBlastFn;
};

export function registerGetBlastRadius(
  server: McpServer,
  client: DevDigestClient,
  deps: GetBlastRadiusDeps,
): void {
  server.registerTool(
    'devdigest_get_blast_radius',
    {
      description:
        "Map what a PR's changed symbols can affect: callers (file:line), HTTP endpoints and cron jobs, from the repo index. Call before judging the risk of a change or when a finding claims wider impact.",
      inputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ repo, pr }) => {
      try {
        const resolved = await deps.resolvePullId(client, repo, pr);
        if ('error' in resolved) {
          return toolError(resolved.error);
        }
        const blast = await client.getBlastRadius(resolved.pullId);
        return toolOk(deps.compactBlast(blast));
      } catch (err) {
        if (err instanceof ApiError) {
          return toolError(
            `DevDigest API error (HTTP ${err.status}) from ${err.url}. Ensure the API is running (./scripts/dev.sh) and the PR exists.`,
          );
        }
        const message = err instanceof Error ? err.message : String(err);
        return toolError(
          `DevDigest API error: ${message}. Ensure the API is running at http://localhost:3001 (run ./scripts/dev.sh).`,
        );
      }
    },
  );
}
