# Recovery under pair restrictions

## Decision and scope

A conventional problem table combines all available heat at a temperature level. This loses the identity of a source that cannot serve a particular sink. [Energy integration of industrial sites with heat exchange restrictions](https://doi.org/10.1016/S1570-7946(10)28191-9) describes the industrial penalty and a richer optimisation setting. HeatLedge takes fixed direct permissions and a common approach temperature. It excludes intermediate circuits, heat pumps, area, cost and equipment layout. The practical question is how much heat an individual restriction prevents recovering, and whether that answer changes with approach. There is no claim of novelty for heat cascades or max flow.

For a public check use the [four-stream table](https://pinch.stream/) example 1 and the [Kemp example targets](https://calc.firecad.com/chemical/process-heat-exchangers/pinch-problem-table). The integer preset doubles all rates. At 10 K the test gives 40 kW heating and 120 kW cooling, or 20 and 60 after rescaling. Other scenarios are constructed. The showcase deliberately has distinct single-pair gains and a fractional switch. Its results are separate from benchmark statistics.

## From temperature slices to a proof

1. In core.mjs raise cold temperatures by x K and keep hot temperatures fixed. Partition at the union of endpoints. Each stream slice has capacity equal to its width times its heat capacity rate. A hot slice may serve any allowed cold slice in the same or a lower band. Within a shared band distribute a matched duty uniformly over temperature so paired parts have exactly the required approach. Unequal bands are ordered throughout. Conversely no positive duty can cross from a lower band to a higher one. This establishes the model under unrestricted fractional splitting.
2. Source arcs feed hot slices and cold slices feed the sink. Transfer capacity exceeds total supply. Dinic's algorithm gives a feasible flow. Removing the unreachable hot slices and reachable cold slices cuts every possible transfer. Their combined capacity equals the flow, proving the upper bound. The point ledger uses direct arcs and original temperatures. The sweep links each hot slice to the hottest eligible slice per cold stream and permits downward relay inside that stream. This preserves exactly the allowed destinations. Relay is bookkeeping, not a physical connection.
3. Temperature ordering changes only at hot endpoint minus cold endpoint. On each intervening interval every cut is affine in x. The least of those lines is concave there. Use the same topology at both ends with vanishing bands assigned zero capacity. For two endpoint cuts, evaluate their intersection. If attained, chords from the endpoints to the intersection coincide with the upper bounds. Otherwise a strictly lower cut there splits the search. This also handles endpoint ties and identical lines. No uniform sample spacing is assumed. The global curve need not be concave across topology changes. It cannot increase as the gap grows because feasible transfers can only be lost.
4. Return maximal equal-line segments [left, right, slope, intercept] with exact rational endpoint strings. Search backwards for the last recovery at least cold duty minus the heating ceiling. Invert a descending line or take a plateau's right end. Only the plot converts fractions to decimal coordinates. Recompute each single permission against the same point. Several allocations can attain the target.

There are at most 32 endpoints and 496 slices. Each cut coefficient has absolute slope at most 496,000 and intercept magnitude at most 694,400,000. A probe denominator is at most 992,000 and its numerator at most 100 times that. Scaled affine products and sums stay below 2^53. Max flow uses scaled integers. The sweep is output-sensitive and can query many cuts. No bound on interactive latency outside the measured cases is promised.

## Checks and counterexamples

Measured on one logical CPU of AMD EPYC 9V74, Linux x86-64, Node 24.22.3 for the paired benchmark. Same stream tables and 5 s watchdog per method per case. One measured pass, fixed execution order. Time excludes VM setup. Peak process RSS 148,644 KiB, budget 393,216 KiB. Seed 105770033. Full inputs, times and witnesses in [benchmark.json](evidence/benchmark.json).

| Test | Result |
|---|---|
|220 restricted cases, 0–60 K at 1 K spacing|13,420 points, no violations of greedy ≤ restricted ≤ unrestricted. Open curve always matched cascade.|
|Greedy from hottest demand, nearest eligible heat first, ties by input order|Lower at 2,120 points in 58 cases.|
|Unrestricted problem table|Overstated at 7,074 points in 138 cases. All three agreed throughout 70 cases.|
|10 open controls|610 points all tied.|
|6, 7 and 8 streams per side, 0–100 K|303 checks. Full solve took 108.0, 38.7 and 153.7 ms.|
|Total call time, 233 inputs|Exact 1,206.7 ms, greedy 169.7 ms, cascade 31.8 ms. The exact call also returns both continuous curves, the inverse and allocation evidence. Baselines only evaluate integer grids.|

B144 at zero gap gives 3,785 kW greedy, 4,685 optimum and 6,258 unrestricted. The two baselines err in opposite directions. The allocation matrix alone cannot prove a required pairing. In the synthetic two-change example a pair with zero gain can matter jointly. No improvement in runtime or universal energy benefit is claimed.

The Python reference uses seed 641937, 320 random cases with 1–3 streams per side and one fixed control. It enumerates low-temperature hot prefixes on an independent uniform grid of width 1/q for a rational p/q. Including cooler cells adds no neighbours beyond those of a hotter included cell. Every necessary cold prefix follows. It checks 7,425 probes including endpoints and midpoints after cutting at integers. Within a fixed-order cell the true concave function agreeing with a line at both ends and an interior point must equal that line. It also checks inverse limits, allowed edges, capacities, residual reachability and gains. Nine damaged outputs were rejected. The separate certificates.py command verifies 1,462 allocation and cut pairs at selected approaches across the benchmark inputs, their open versions and each relaxed pair.

Review found a mutable curve cache, rounded axis collisions and a stale budget highlight on invalid input. The cache is frozen, ticks are exact integers and invalid ceilings disable exports and suppress the band. A transient zero-width plot during accessibility checks also needed a guard. Four emulated Chromium viewports (320, 390, 768, 1366 px), two languages, keyboard, subpath refresh, invalid inputs, table paste and three downloads were checked. Twelve axe scans plus targeted contrast checks do not cover physical phones, every browser or assistive technology.

## Reproduce

From the source root with the versions in runtime.lock. Node runs the solver and Python uses only its standard library for numerical checks. For CPU affinity use an available CPU index on Linux. Timings can vary.

```sh
node cli.mjs demo | cmp - evidence/demo.json
node --test test.mjs
python3 -B reference.py | cmp - evidence/reference.json
taskset -c 0 node benchmark.mjs > ../rerun.json
python3 -B certificates.py ../rerun.json | cmp - evidence/certificates.json
python3 -B release.py ../dist
```

For browser QA place Chromium on PATH. Install optional test tools in a separate environment. qa/wheels.sha256 covers the tested Linux x86-64 Python 3.12 wheels.

```sh
python3 -m venv ../qa-env
../qa-env/bin/python -m pip install -r requirements.txt
npm ci --prefix qa --ignore-scripts --no-audit --no-fund
../qa-env/bin/python -B browser.py ../shots --axe qa/node_modules/axe-core/axe.min.js
```

The release script requires a clean tree in Git. Run it before generating local files or from a freshly extracted archive. The seven-file web bundle contains original source, SVG and MIT notice. No third-party scripts are shipped. Test tools include Playwright (Apache-2.0), greenlet (MIT/PSF), pyee (MIT), typing_extensions (PSF) and axe-core (MPL-2.0). See requirements.txt and qa/package-lock.json.
