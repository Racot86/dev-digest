#!/usr/bin/env python3
"""Mechanical (regex) graders for the unit-testing skill test cases.

Usage: grade_mechanical.py <run_dir> <case_name>
Reads the *.test.ts file in <run_dir>/outputs and prints JSON
[{"id","text","passed","evidence"}] for every grader that code can settle.
Semantic graders (06/07 on repo-stars and review-summary) stay with the LLM judge.
"""
import json
import pathlib
import re
import sys

run_dir = pathlib.Path(sys.argv[1])
case = sys.argv[2]
files = sorted((run_dir / "outputs").glob("*.test.ts"))
src = files[0].read_text() if files else ""
lines = src.splitlines()


def line_of(pattern):
    m = re.search(pattern, src)
    if not m:
        return None
    return src[: m.start()].count("\n") + 1


def check_fake_timers():
    a, b = line_of(r"vi\.useFakeTimers\("), line_of(r"vi\.setSystemTime\(")
    return bool(a and b), f"useFakeTimers line {a}, setSystemTime line {b}"


def check_restores():
    m = re.search(r"afterEach\(\s*(?:async\s*)?\(\)\s*=>\s*\{(.*?)\n\s*\}\s*\)", src, re.S)
    body = m.group(1) if m else ""
    ok = bool(re.search(r"vi\.(useRealTimers|restoreAllMocks|unstubAllGlobals|resetAllMocks)\(", body))
    return ok, ("afterEach: " + " ".join(body.split())[:120]) if m else "no afterEach block"


def check_no_snapshots():
    n = line_of(r"toMatch(Inline)?Snapshot\(")
    return n is None, f"snapshot at line {n}" if n else "no snapshot matchers"


def check_comment_before_expect():
    missing = []
    total = 0
    for i, ln in enumerate(lines):
        if re.match(r"\s*(await\s+)?expect\(", ln):
            total += 1
            j = i - 1
            while j >= 0 and lines[j].strip() == "":
                j -= 1
            # allow a run of consecutive expects to share one comment
            k = j
            while k >= 0 and re.match(r"\s*(await\s+)?expect\(|\s*\)|\s*\.\w+\(", lines[k]):
                k -= 1
            prev = lines[k].strip() if k >= 0 else ""
            if not (lines[j].strip().startswith("//") or prev.startswith("//")):
                missing.append(i + 1)
    return total > 0 and not missing, f"{total} expects, uncommented at lines {missing[:8]}"


def check_no_raw_clock():
    hits = [i + 1 for i, ln in enumerate(lines)
            if re.search(r"Date\.now\(\)|new Date\(\)|Math\.random\(\)", ln) and "//" not in ln.split("Date")[0]]
    return not hits, f"raw clock/random at lines {hits}" if hits else "none"


def check_unit_not_mocked():
    hit = line_of(r"vi\.(mock|spyOn)\([^)]*stale-review|vi\.spyOn\([^)]*isReviewStale")
    return hit is None, f"mock of unit at line {hit}" if hit else "isReviewStale not mocked"


checks = [
    ("01-fake-timers", check_fake_timers),
    ("02-restores-timers", check_restores),
    ("03-no-dynamic-snapshots", check_no_snapshots),
    ("04-comment-before-every-expect", check_comment_before_expect),
    ("05-no-raw-clock", check_no_raw_clock),
]
if case == "stale-review-fixed-clock":
    checks.append(("06-unit-not-mocked", check_unit_not_mocked))

case_dir = pathlib.Path(__file__).parent / case / "graders"
out = []
for gid, fn in checks:
    text = (case_dir / f"{gid}.md").read_text().split("---", 2)[2].strip()
    passed, evidence = fn() if src else (False, "no test file produced")
    out.append({"id": gid, "text": text, "passed": passed, "evidence": evidence, "grader": "regex"})
print(json.dumps(out, indent=2))
