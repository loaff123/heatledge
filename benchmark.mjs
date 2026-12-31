// node benchmark.mjs > benchmark.json   (single-threaded, no dependencies)
import { Script } from 'node:vm'
import { solve } from './core.mjs'

const started = performance.now()
const seed = 0x64dec31
const capMs = 5000
const capKiB = 384 * 1024
let state = seed
function integer(lo, hi) {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0
  return lo + Math.floor(((hi - lo + 1) * state) / 2 ** 32)
}

function sample(nHot, nCold, percent, max) {
  const hot = Array.from({ length: nHot }, (_, i) => {
    const out = integer(20, 140)
    return ['H' + (i + 1), out + integer(10, 160), out, integer(1, 20)]
  })
  const cold = Array.from({ length: nCold }, (_, i) => {
    const from = integer(-20, 110)
    return ['C' + (i + 1), from, from + integer(10, 160), integer(1, 20)]
  })
  const blocked = []
  for (const [h] of hot)
    for (const [c] of cold) {
      if (integer(1, 100) <= percent) blocked.push([h, c])
    }
  if (percent && !blocked.length) {
    blocked.push([hot[integer(0, nHot - 1)][0], cold[integer(0, nCold - 1)][0]])
  }
  const demand = cold.reduce((sum, [, a, b, rate]) => sum + (b - a) * rate, 0)
  return { hot, cold, blocked, max, at: integer(0, max), budget: integer(0, demand) }
}

// Split both sides into identical temperature bands after shifting hot streams.
// For each cold slice, start with heat in its own band (matched proportionally),
// then try successively hotter bands. Input order breaks ties on both sides.
// No reallocations, lookahead or splitting below the common band boundaries.
function greedy({ hot, cold, blocked }, delta) {
  const cuts = new Set()
  for (const [, a, b] of hot) cuts.add(a - delta).add(b - delta)
  for (const [, a, b] of cold) cuts.add(a).add(b)
  const levels = [...cuts].sort((a, b) => b - a)
  const allowed = cold.map(([c]) => hot.map(([h]) => !blocked.some(([x, y]) => x === h && y === c)))
  const supply = []
  let recovered = 0
  for (let i = 1; i < levels.length; i++) {
    const top = levels[i - 1],
      bottom = levels[i],
      width = top - bottom
    supply.push(
      hot.map(([, a, b, rate]) => (a - delta >= top && b - delta <= bottom ? rate * width : 0)),
    )
    for (const [j, [, a, b, rate]] of cold.entries()) {
      if (a > bottom || b < top) continue
      let need = rate * width
      for (let k = supply.length - 1; k >= 0 && need; k--) {
        for (let h = 0; h < hot.length && need; h++) {
          if (!allowed[j][h]) continue
          const amount = Math.min(need, supply[k][h])
          recovered += amount
          need -= amount
          supply[k][h] -= amount
        }
      }
    }
  }
  return recovered
}

// Classical unrestricted heat cascade. Sweep signed heat-capacity changes
// from the hottest shifted endpoint down. The worst deficit is external heat.
function cascade({ hot, cold }, delta) {
  const events = []
  let demand = 0
  for (const [, a, b, rate] of hot) events.push([a - delta, rate], [b - delta, -rate])
  for (const [, a, b, rate] of cold) {
    events.push([b, -rate], [a, rate])
    demand += (b - a) * rate
  }
  events.sort(([a], [b]) => b - a)
  let previous = events[0][0],
    net = 0,
    balance = 0,
    low = 0
  for (const [temperature, change] of events) {
    balance += net * (previous - temperature)
    low = Math.min(low, balance)
    net += change
    previous = temperature
  }
  return demand + low
}

function grid(curve, max) {
  const values = Array(max + 1)
  for (const [lo, hi, slope, intercept] of curve) {
    const [a, b = 1n] = lo.split('/').map(BigInt)
    const [c, d = 1n] = hi.split('/').map(BigInt)
    const first = Number((a + b - 1n) / b),
      last = Number(c / d)
    if (first < 0 || last > max) throw Error('out-of-range segment')
    for (let t = first; t <= last; t++) {
      const value = slope * t + intercept
      if (!Number.isSafeInteger(value) || (values[t] !== undefined && values[t] !== value)) {
        throw Error('invalid recovery at ' + t)
      }
      values[t] = value
    }
  }
  if (values.includes(undefined)) throw Error('incomplete curve')
  return values
}

// Each call has a hard watchdog. Measure the function inside the wrapper to
// exclude VM setup. Exact builds both full curves, the inverse and witnesses.
const watchdog = new Script('run()')
function trial(id, input) {
  const row = { id, input, time: {} }
  function timed(name, fn) {
    let start
    try {
      return watchdog.runInNewContext(
        {
          run() {
            start = performance.now()
            const result = fn()
            row.time[name] = performance.now() - start
            return result
          },
        },
        { timeout: capMs },
      )
    } catch (error) {
      row.time[name] = start === undefined ? 0 : performance.now() - start
      throw Error(name + ' ' + error.message)
    }
  }
  try {
    const range = Array.from({ length: input.max + 1 }, (_, t) => t)
    const exactInput = structuredClone(input)
    const solution = timed('exact', () => solve(exactInput))
    const g = timed('greedy', () => range.map((t) => greedy(input, t)))
    const c = timed('cascade', () => range.map((t) => cascade(input, t)))
    const r = grid(solution.curve, input.max),
      open = grid(solution.open, input.max)
    if (solution.point.recovery !== r[input.at]) throw Error('point and curve disagree')
    Object.assign(row, {
      pieces: solution.curve.length,
      points: range.length,
      greedyLosses: 0,
      cascadeExcesses: 0,
      ties: 0,
      worstGreedy: null,
      worstCascade: null,
      tie: null,
    })
    let loss = 0,
      excess = 0
    for (const t of range) {
      const example = [t, g[t], r[t], c[t]]
      if (
        !(0 <= g[t] && g[t] <= r[t] && r[t] <= c[t] && open[t] === c[t]) ||
        (!input.blocked.length && r[t] !== c[t])
      ) {
        throw Error(JSON.stringify({ example, open: open[t] }))
      }
      if (g[t] < r[t]) row.greedyLosses++
      if (r[t] < c[t]) row.cascadeExcesses++
      if (g[t] === c[t]) {
        row.ties++
        row.tie ??= example
      }
      if (r[t] - g[t] > loss) {
        loss = r[t] - g[t]
        row.worstGreedy = example
      }
      if (c[t] - r[t] > excess) {
        excess = c[t] - r[t]
        row.worstCascade = example
      }
    }
    if (Object.values(row.time).some((t) => t > capMs)) throw Error('time cap exceeded')
  } catch (error) {
    row.error = error.message
  }
  return row
}

function stats(rows) {
  const good = rows.filter((row) => !row.error)
  const sum = (field) => good.reduce((total, row) => total + row[field], 0)
  return {
    cases: rows.length,
    failed: rows.length - good.length,
    points: sum('points'),
    greedyLossCases: good.filter((r) => r.greedyLosses).length,
    greedyLosses: sum('greedyLosses'),
    cascadeExcessCases: good.filter((r) => r.cascadeExcesses).length,
    cascadeExcesses: sum('cascadeExcesses'),
    tieCases: good.filter((r) => r.ties).length,
    ties: sum('ties'),
    allTied: good.filter((r) => r.ties === r.points).length,
  }
}

const blocked = Array.from({ length: 220 }, (_, i) =>
  trial('B' + (i + 1), sample(integer(2, 5), integer(2, 5), [10, 25, 45, 65][i % 4], 60)),
)
const open = Array.from({ length: 10 }, (_, i) =>
  trial('O' + (i + 1), sample(integer(1, 5), integer(1, 5), 0, 60)),
)
const rows = [...blocked, ...open]
const stress = [6, 7, 8].map((n) => trial('S' + n, sample(n, n, 35, 100)))
const all = [...rows, ...stress]
const timeMs = {}
for (const method of ['exact', 'greedy', 'cascade']) {
  const times = all
    .map((r) => r.time[method])
    .filter(Number.isFinite)
    .sort((a, b) => a - b)
  const mid = Math.floor(times.length / 2)
  timeMs[method] = {
    total: times.reduce((a, b) => a + b, 0),
    median: times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2,
    max: times.at(-1),
  }
}
const peakKiB = process.resourceUsage().maxRSS
const passed =
  all.every((r) => !r.error) &&
  peakKiB < capKiB &&
  blocked.some((r) => r.greedyLosses) &&
  blocked.some((r) => r.ties)
const summary = {
  passed,
  seed,
  capMs,
  capKiB,
  timeMs,
  wallMs: performance.now() - started,
  peakKiB,
  blocked: stats(blocked),
  open: stats(open),
  stress: stats(stress),
  exampleFields: ['delta', 'greedy', 'exact', 'cascade'],
}
console.log(JSON.stringify({ summary, rows, stress }))
if (!passed) process.exitCode = 1
