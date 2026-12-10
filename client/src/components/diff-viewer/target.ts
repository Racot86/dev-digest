/* DiffTarget — a file (and optionally a new-side line) the Files changed tab
   should expand and scroll to. Addressed from the URL: ?tab=diff&file=&line= */
export interface DiffTarget {
  /** Path of the target file, exactly as in PrFile.path. */
  file: string;
  /** New-side line number (integer >= 1), or null to land on the file header. */
  line: number | null;
}
