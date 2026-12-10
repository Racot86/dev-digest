/** Size bucket of a pull request, shown as a label in the PR list. */
export type PrSizeLabel = 'XS' | 'S' | 'M' | 'L' | 'XL';

export interface PrSizeInput {
  additions: number;
  deletions: number;
  filesCount: number;
  /** Generated files (lockfiles, snapshots) are not counted towards the size. */
  generatedLines?: number;
}

/**
 * Bucket a PR by the lines it really changes. A PR that touches many files is
 * bumped one bucket up, because spread is harder to review than volume.
 */
export function prSizeLabel(input: PrSizeInput): PrSizeLabel {
  const lines = input.additions + input.deletions - (input.generatedLines ?? 0);
  if (lines < 0) throw new RangeError('generatedLines exceeds the changed lines');

  const buckets: PrSizeLabel[] = ['XS', 'S', 'M', 'L', 'XL'];
  let idx: number;
  if (lines <= 10) idx = 0;
  else if (lines <= 50) idx = 1;
  else if (lines <= 250) idx = 2;
  else if (lines <= 1000) idx = 3;
  else idx = 4;

  if (input.filesCount > 20 && idx < buckets.length - 1) idx += 1;
  return buckets[idx]!;
}
