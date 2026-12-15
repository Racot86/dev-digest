import { describe, it, expect } from "vitest";
import { parseDiffFiles } from "./helpers";

describe("parseDiffFiles", () => {
  it("reads git headers, counts +/- lines and detects added / deleted / renamed files", () => {
    const diff = [
      "diff --git a/a.ts b/a.ts", "--- a/a.ts", "+++ b/a.ts", "@@ -1,2 +1,2 @@", "-old", "+new", " ctx",
      "diff --git a/n.ts b/n.ts", "new file mode 100644", "--- /dev/null", "+++ b/n.ts", "@@ -0,0 +1,2 @@", "+x", "+y",
      "diff --git a/d.ts b/d.ts", "deleted file mode 100644", "--- a/d.ts", "+++ /dev/null", "@@ -1 +0,0 @@", "-gone",
      "diff --git a/o.ts b/p.ts", "similarity index 90%", "rename from o.ts", "rename to p.ts",
    ].join("\n");
    // Contract: one entry per file with status and counts; hunk lines starting with "--" still count as deletions.
    expect(parseDiffFiles(diff)).toEqual([
      { path: "a.ts", previous_path: null, status: "modified", additions: 1, deletions: 1 },
      { path: "n.ts", previous_path: null, status: "added", additions: 2, deletions: 0 },
      { path: "d.ts", previous_path: null, status: "deleted", additions: 0, deletions: 1 },
      { path: "p.ts", previous_path: "o.ts", status: "renamed", additions: 0, deletions: 0 },
    ]);
    expect(parseDiffFiles("not a diff")).toEqual([]);
  });

  it("splits a plain multi-file unified diff (no `diff --git` headers) by its hunk line counts", () => {
    const diff = [
      "--- a/one.ts", "+++ b/one.ts", "@@ -1,2 +1,2 @@", "-a", "+b", " c",
      "--- a/two.ts", "+++ b/two.ts", "@@ -3 +3,2 @@", " d", "+e", "\\ No newline at end of file",
    ].join("\n");
    // Contract: the second `---` header starts a new file instead of counting as a deletion of the first.
    expect(parseDiffFiles(diff)).toEqual([
      { path: "one.ts", previous_path: null, status: "modified", additions: 1, deletions: 1 },
      { path: "two.ts", previous_path: null, status: "modified", additions: 1, deletions: 0 },
    ]);
  });
});
