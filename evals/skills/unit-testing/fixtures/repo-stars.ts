export interface StarsResult {
  repo: string;
  stars: number;
  fetchedAt: string;
}

const MAX_ATTEMPTS = 3;
const BASE_DELAY_MS = 500;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchRepoStars(owner: string, name: string): Promise<StarsResult> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(`https://api.github.com/repos/${owner}/${name}`);
      if (res.status >= 500) throw new Error(`GitHub ${res.status}`);
      if (!res.ok) throw Object.assign(new Error(`GitHub ${res.status}`), { fatal: true });
      const body = (await res.json()) as { stargazers_count: number };
      return { repo: `${owner}/${name}`, stars: body.stargazers_count, fetchedAt: new Date().toISOString() };
    } catch (err) {
      if ((err as { fatal?: boolean }).fatal) throw err;
      lastError = err;
      if (attempt < MAX_ATTEMPTS) await sleep(BASE_DELAY_MS * 2 ** (attempt - 1));
    }
  }
  throw lastError;
}
