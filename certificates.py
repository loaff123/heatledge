"""Check each benchmark allocation and upper bound, including single relaxations."""
import json
import subprocess
import sys
from pathlib import Path

from reference import check_point, rational, require


def value(curve, at):
    return next(m*at+b for lo, hi, m, b in curve if rational(lo) <= at <= rational(hi))


def run(cases):
    raw = subprocess.run(["node", "cli.mjs", "batch"], input=json.dumps(cases),
                         capture_output=True, check=True, text=True)
    results = json.loads(raw.stdout)
    require(len(cases) == len(results), "missing outputs")
    for case, result in zip(cases, results):
        check_point(case, result["point"], set(map(tuple, case["blocked"])),
                    value(result["curve"], case["at"]))
    return results


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else "evidence/benchmark.json"
    data = json.loads(Path(path).read_text())
    require(data["summary"]["passed"], "invalid benchmark")
    cases = [row["input"] for row in data["rows"] + data["stress"]]
    checked = 0
    for start in range(0, len(cases), 12):
        group = cases[start:start+12]
        solutions = run(group)
        variants, targets = [], []
        for p, result in zip(group, solutions):
            variants.append(dict(p, blocked=[]))
            targets.append(value(result["open"], p["at"]))
            require([row[:2] for row in result["gains"]] == p["blocked"], "pair order")
            for h, c, gain in result["gains"]:
                variants.append(dict(p, blocked=[v for v in p["blocked"] if v != [h, c]]))
                targets.append(result["point"]["recovery"] + gain)
        require([x["point"]["recovery"] for x in run(variants)] == targets, "relaxation mismatch")
        checked += len(group) + len(variants)
    print(json.dumps({"cases": len(cases), "verified_allocations_and_cuts": checked}))


if __name__ == "__main__":
    main()
