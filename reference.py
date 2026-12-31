"""Independent small-case oracle and output checks. Run with python3 -B reference.py."""
import json
import random
import subprocess
from collections import Counter
from copy import deepcopy
from fractions import Fraction
from itertools import pairwise, product
from pathlib import Path

SEED = 641937
COUNT = 320


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def rational(s):
    x = Fraction(s)
    require(str(x) == s, "noncanonical rational")
    return x


def duty(streams):
    return sum(abs(a - b) * cp for _, a, b, cp in streams)


def exhaustive(case, approach, blocked):
    """Enumerate cuts on a uniform 1/q degree grid for approach p/q.

    In one hot stream each cooler cell has a subset of a warmer cell's
    neighbours. Including cooler cells on the source side of the cut never
    increases its cost. Thus enumerate every low-temperature prefix for each
    hot stream. All forced cold cells are prefixes too. Costs are in 1/q kW.
    No shifted endpoint sorting or flow solver is used here.
    """
    p, q = approach.numerator, approach.denominator
    hot = case["hot"]
    choices = [[(end if end > lo*q else None, (hi*q-end)*cp)
                for end in range(hi*q, lo*q-1, -1)] for _, hi, lo, cp in hot]
    cold = [(lo*q, (hi-lo)*q, cp, [i for i, (h, *_) in enumerate(hot)
                                 if (h, c) not in blocked])
            for c, lo, hi, cp in case["cold"]]
    best = duty(hot) * q
    for ends in product(*choices):
        cost = sum(cost for _, cost in ends)
        if cost >= best:
            continue
        for lo, length, cp, allowed in cold:
            # An empty hot prefix has no neighbours, even at high temperature.
            end = max((ends[i][0] for i in allowed if ends[i][0] is not None),
                      default=lo+p)
            cost += cp * min(length, max(0, end-p-lo))
            if cost >= best:
                break
        best = min(best, cost)
    return Fraction(best, q)


def check_curve(case, rows, blocked):
    # Between successive integer approaches, the order of shifted endpoints
    # is fixed. Every cut cost is affine, so their minimum is concave there.
    # Agreement at both ends and one strict interior point proves agreement
    # on each proposed linear segment split at integers.
    samples = {}
    prev = Fraction(0)
    for left, right, m, b in rows:
        lo, hi = rational(left), rational(right)
        require(prev == lo < hi <= case["max"], "curve coverage")
        require(type(m) is int and m <= 0 and type(b) is int, "curve coefficients")
        knots = [lo, *(Fraction(i) for i in range(1, case["max"]) if lo < i < hi), hi]
        probes = knots + [(x+y)/2 for x, y in pairwise(knots)]
        probes += [Fraction(i, 2) for i in range(1, 2*case["max"], 2)
                   if lo < Fraction(i, 2) < hi]
        for x in probes:
            if x not in samples:
                samples[x] = exhaustive(case, x, blocked)
            require(m*x + b == samples[x], f"recovery at {x} should be {samples[x]}")
        prev = hi
    require(prev == case["max"], "incomplete curve")
    return samples


def inverse(samples, needed):
    xs = sorted(samples)
    if samples[xs[0]] < needed:
        return None
    for x, y in pairwise(xs):
        if samples[y] < needed:
            return x + (y-x) * (samples[x]-needed) / (samples[x]-samples[y])
    return xs[-1]


def check_point(case, point, blocked, recovered):
    expected = dict(recovery=recovered, heating=duty(case["cold"])-recovered,
                    cooling=duty(case["hot"])-recovered)
    for key, target in expected.items():
        require(type(point[key]) is int and point[key] == target, key)
    at = case["at"]
    bounds = sorted({t+d for side, d in [("hot", 0), ("cold", at)]
                     for _, a, b, _ in case[side] for t in (a, b)})

    def slices(side, d):
        return {(name, x-d, y-d): (y-x)*cp for name, a, b, cp in case[side]
                for x, y in pairwise(bounds) if min(a, b)+d <= x < y <= max(a, b)+d}

    hot, cold = slices("hot", 0), slices("cold", at)
    capacity = hot | cold
    edges = {(h, c) for h in hot for c in cold
             if h[1] >= c[1]+at and (h[0], c[0]) not in blocked}
    residual = {v: set() for v in capacity}
    for h, c in edges:
        residual[h].add(c)
    used = Counter()
    total = 0
    for h, c, a, b, x, y, amount in point["flows"]:
        require(all(type(t) is int for t in (a, b, x, y, amount)) and amount > 0,
                "flow units")
        src, dst = (h, a, b), (c, x, y)
        require((src, dst) in edges, "ineligible flow")
        residual[dst].add(src)
        used[src] += amount
        used[dst] += amount
        total += amount
    require(total == recovered, "flow total")
    require(all(used[v] <= cap for v, cap in capacity.items()), "slice overload")
    cut = set()
    for name, a, b in point["cut"]:
        v = name, a, b
        require(type(a) is type(b) is int and v in capacity and v not in cut,
                "cut membership")
        cut.add(v)
    require(all(h in cut or c in cut for h, c in edges), "cut misses edge")
    require(sum(capacity[v] for v in cut) == recovered, "cut cost")
    # Check the source-side convention even when several minimum cuts exist.
    reached = {v for v in hot if used[v] < hot[v]}
    todo = list(reached)
    while todo:
        new = residual[todo.pop()] - reached
        reached.update(new)
        todo.extend(new)
    require(cut == (hot.keys() - reached) | (cold.keys() & reached), "cut reachability")


def verify(case, result):
    blocked = set(map(tuple, case["blocked"]))
    samples = check_curve(case, result["curve"], blocked)
    opened = check_curve(case, result["open"], set())
    needed = duty(case["cold"]) - case["budget"]
    limit = None if result["limit"] is None else rational(result["limit"])
    require(limit == inverse(samples, needed), "inverse limit")
    if limit is not None:
        require(exhaustive(case, limit, blocked) >= needed, "infeasible limit")
    at = case["at"]
    recovered = samples[at]
    check_point(case, result["point"], blocked, recovered)
    gains = [[h, c, exhaustive(case, at, blocked-{(h, c)})-recovered]
             for h, c in case["blocked"]]
    require(result["gains"] == gains and all(type(g) is int for _, _, g in result["gains"]),
            "relaxation gains")
    return len(samples) + len(opened)


def random_case(rng):
    def stream(label, hot):
        lo = rng.randint(4, 14) if hot else rng.randint(1, 9)
        hi = lo + rng.randint(1, 5)
        return [label, hi if hot else lo, lo if hot else hi, rng.randint(1, 5)]

    hot = [stream(f"H{i}", True) for i in range(rng.randint(1, 3))]
    cold = [stream(f"C{i}", False) for i in range(rng.randint(1, 3))]
    blocked = [[h[0], c[0]] for h in hot for c in cold if rng.random() < 0.36]
    rng.shuffle(blocked)
    maximum = rng.randint(1, 9)
    return dict(hot=hot, cold=cold, blocked=blocked, max=maximum,
                at=rng.randint(0, maximum), budget=rng.randint(0, duty(cold)+1))


def damaged(result):
    for key in ("curve", "open"):
        bad = deepcopy(result)
        bad[key][0][3] += 1
        yield key, bad
    for key in ("recovery", "heating", "cooling"):
        bad = deepcopy(result)
        bad["point"][key] += 1
        yield key, bad
    for key in ("flows", "cut"):
        bad = deepcopy(result)
        bad["point"][key].clear()
        yield key, bad
    bad = deepcopy(result)
    bad["gains"][0][2] += 1
    yield "gains", bad
    yield "limit", dict(result, limit=None if result["limit"] is not None else "0")


def main():
    rng = random.Random(SEED)
    anchor = dict(hot=[["H1", 9, 3, 2], ["H2", 6, 2, 1]],
                  cold=[["C1", 0, 6, 2], ["C2", 2, 7, 1]],
                  blocked=[["H1", "C1"]], max=10, at=2, budget=9)
    cases = [anchor] + [random_case(rng) for _ in range(COUNT)]
    run = subprocess.run(["node", "cli.mjs", "batch"], cwd=Path(__file__).parent,
                         input=json.dumps(cases), text=True, stdout=subprocess.PIPE, check=True)
    results = json.loads(run.stdout)
    require(len(results) == len(cases), "batch length")
    probes = 0
    for i, (case, result) in enumerate(zip(cases, results)):
        try:
            probes += verify(case, result)
        except Exception as exc:
            raise RuntimeError(json.dumps(dict(seed=SEED, index=i, case=case,
                                               result=result))) from exc
    rejected = []
    for key, bad in damaged(results[0]):
        try:
            verify(anchor, bad)
        except ValueError:
            rejected.append(key)
        else:
            raise RuntimeError(f"accepted corrupted {key}")
    print(json.dumps(dict(seed=SEED, random_cases=COUNT, fixed_cases=1,
                          curve_probes=probes, corruptions_rejected=rejected)))


if __name__ == "__main__":
    main()
