import { AppError } from '../../platform/errors.js';

/** In-process guard: one refresh per workspace at a time (AC-45). */
const inFlight = new Set<string>();

/** Acquire the workspace's refresh slot or throw 409 `refresh_in_progress`. Returns the release fn. */
export function acquireRefresh(workspaceId: string): () => void {
  if (inFlight.has(workspaceId)) {
    throw new AppError('refresh_in_progress', 'A CI refresh is already running for this workspace', 409);
  }
  inFlight.add(workspaceId);
  return () => {
    inFlight.delete(workspaceId);
  };
}
