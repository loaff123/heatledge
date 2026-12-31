// All capacities are integer kW multiplied by the denominator of the probe.
function requireThat(ok, reason) {
  if (!ok) throw new Error(reason)
}
const integer = (x, a, b) => Number.isInteger(x) && a <= x && x <= b
const pair = (h, c) => h + ':' + c
function validate(p) {
  requireThat(p && Object.keys(p).sort().join() === 'at,blocked,budget,cold,hot,max', 'fields')
  const ids = new Set()
  for (const side of ['hot', 'cold']) {
    const rows = p[side]
    requireThat(Array.isArray(rows) && integer(rows.length, 1, 8), 'count')
    for (const row of rows) {
      requireThat(Array.isArray(row) && row.length === 4, 'row')
      const [id, a, b, cp] = row
      requireThat(
        typeof id === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,15}$/.test(id) && !ids.has(id),
        'id',
      )
      ids.add(id)
      requireThat(
        integer(a, -200, 1200) && integer(b, -200, 1200) && (side === 'hot' ? a > b : a < b),
        'temperature',
      )
      requireThat(integer(cp, 1, 1000), 'rate')
    }
  }
  requireThat(Array.isArray(p.blocked) && p.blocked.length <= 64, 'pair')
  const bans = new Set()
  for (const row of p.blocked) {
    requireThat(
      Array.isArray(row) &&
        row.length === 2 &&
        p.hot.some((h) => h[0] === row[0]) &&
        p.cold.some((c) => c[0] === row[1]) &&
        !bans.has(pair(...row)),
      'pair',
    )
    bans.add(pair(...row))
  }
  requireThat(integer(p.max, 1, 100) && integer(p.at, 0, p.max), 'range')
  requireThat(integer(p.budget, 0, 11200000), 'budget')
  return bans
}
export const duty = (rows) => rows.reduce((q, [, a, b, cp]) => q + Math.abs(a - b) * cp, 0)
function fraction(n, d = 1) {
  if (d < 0) {
    n = -n
    d = -d
  }
  let a = Math.abs(n),
    b = d
  while (b) [a, b] = [b, a % b]
  return [n / a, d / a]
}
const label = ([n, d]) => (d === 1 ? String(n) : n + '/' + d)
export function number(s) {
  const [a, b = 1] = s.split('/')
  return a / b
}

// Between endpoint crossings every interval has affine width b + m * approach.
// Cold temperatures are lifted by approach, hot temperatures are unchanged.
function slices(p, x) {
  const ends = new Map()
  for (const [rows, k] of [
    [p.hot, 0],
    [p.cold, 1],
  ])
    for (const [, a, b] of rows) for (const t of [a, b]) ends.set(t + k * x, { t, k })
  const levels = [...ends.keys()].sort((a, b) => a - b)
  const hot = [],
    cold = []
  for (let j = 1; j < levels.length; j++) {
    const l = levels[j - 1],
      r = levels[j],
      a = ends.get(l),
      b = ends.get(r)
    for (const [rows, k, list] of [
      [p.hot, 0, hot],
      [p.cold, 1, cold],
    ]) {
      for (const [id, u, v, cp] of rows) {
        if (Math.min(u, v) + k * x <= l && r <= Math.max(u, v) + k * x)
          list.push({ id, j, lo: l - k * x, hi: r - k * x, m: (b.k - a.k) * cp, b: (b.t - a.t) * cp })
      }
    }
  }
  return { hot, cold }
}

// Dinic. In sweep mode cold nodes relay excess capacity to the next colder
// slice of the same stream. Point reports keep direct transfers for tracing.
function evaluate({ hot, cold }, bans, [n, d], trace = false) {
  const size = hot.length + cold.length + 2,
    sink = size - 1
  const adj = Array.from({ length: size }, () => [])
  function edge(u, v, q) {
    const a = { to: v, left: q },
      b = { to: u, left: 0 }
    a.back = b
    b.back = a
    adj[u].push(a)
    adj[v].push(b)
    return a
  }
  const cap = (s) => s.m * n + s.b * d
  let inf = 1
  hot.forEach((s, i) => {
    edge(0, 1 + i, cap(s))
    inf += cap(s)
  })
  const offset = 1 + hot.length,
    transfers = []
  const byCold = new Map()
  cold.forEach((s, i) => {
    edge(offset + i, sink, cap(s))
    if (!byCold.has(s.id)) byCold.set(s.id, [])
    const group = byCold.get(s.id)
    if (group.length && !trace) edge(offset + i, offset + group.at(-1), inf)
    group.push(i)
  })
  for (const [name, group] of byCold) {
    let k = -1
    hot.forEach((h, i) => {
      while (k + 1 < group.length && cold[group[k + 1]].j <= h.j) k++
      if (k < 0 || bans.has(pair(h.id, name))) return
      if (!trace) edge(1 + i, offset + group[k], inf)
      else
        for (let t = 0; t <= k; t++) {
          const j = group[t]
          transfers.push([h, cold[j], edge(1 + i, offset + j, inf)])
        }
    })
  }
  const level = new Int32Array(size),
    ptr = new Int32Array(size)
  function send(u, q) {
    if (u === sink) return q
    for (; ptr[u] < adj[u].length; ptr[u]++) {
      const e = adj[u][ptr[u]]
      if (!e.left || level[e.to] !== level[u] + 1) continue
      const sent = send(e.to, Math.min(q, e.left))
      if (sent) {
        e.left -= sent
        e.back.left += sent
        return sent
      }
    }
    return 0
  }
  let flow = 0
  while (true) {
    level.fill(-1)
    level[0] = 0
    const queue = [0]
    for (const u of queue)
      for (const e of adj[u])
        if (e.left && level[e.to] < 0) {
          level[e.to] = level[u] + 1
          queue.push(e.to)
        }
    if (level[sink] === -1) break
    ptr.fill(0)
    let delta
    while ((delta = send(0, inf))) flow += delta
  }
  const bound = hot
    .filter((_, i) => level[1 + i] < 0)
    .concat(cold.filter((_, i) => level[offset + i] >= 0))
  const m = bound.reduce((s, r) => s + r.m, 0),
    b = bound.reduce((s, r) => s + r.b, 0)
  requireThat(flow === m * n + b * d && Number.isSafeInteger(flow), 'cut')
  if (!trace) return { m, b, flow }
  const flows = []
  for (const [h, c, e] of transfers)
    if (e.back.left) flows.push([h.id, c.id, h.lo, h.hi, c.lo, c.hi, e.back.left])
  return { recovery: flow, flows, cut: bound.map((s) => [s.id, s.lo, s.hi]) }
}

function envelope(p, bans) {
  const breaks = new Set([0, p.max])
  for (const [, a, b] of p.hot)
    for (const [, c, d] of p.cold)
      for (const x of [a - c, a - d, b - c, b - d]) if (x > 0 && x < p.max) breaks.add(x)
  const grid = [...breaks].sort((a, b) => a - b),
    out = []
  function add(l, r, { m, b }) {
    const a = label(l),
      z = label(r),
      last = out.at(-1)
    if (a === z) return
    if (last && last[2] === m && last[3] === b) last[1] = z
    else out.push([a, z, m, b])
  }
  for (let i = 1; i < grid.length; i++) {
    const l = grid[i - 1],
      r = grid[i],
      graph = slices(p, (l + r) / 2)
    const probe = (x) => evaluate(graph, bans, x)
    // Each cut is an affine upper bound. If its intersection with the
    // other endpoint cut is attained, both pieces are certified by concavity.
    const tasks = [[[l, 1], [r, 1], probe([l, 1]), probe([r, 1])]]
    while (tasks.length) {
      const [a, z, u, v] = tasks.pop()
      if (u.m === v.m) {
        add(a, z, u)
        continue
      }
      const x = fraction(v.b - u.b, u.m - v.m)
      const w = probe(x)
      if (w.flow === u.m * x[0] + u.b * x[1]) {
        add(a, x, u)
        add(x, z, v)
      } else tasks.push([x, z, w, v], [a, x, u, w])
    }
  }
  return out
}

function inverse(curve, need) {
  for (let i = curve.length - 1; i >= 0; i--) {
    const [lo, hi, m, b] = curve[i]
    const enough = (s) => {
      const [n, d = 1] = s.split('/').map(Number)
      return m * n + b * d >= need * d
    }
    if (enough(hi)) return hi
    if (enough(lo)) return label(fraction(need - b, m))
  }
  return null
}
export function solve(p) {
  const bans = validate(p)
  const curve = envelope(p, bans),
    open = bans.size ? envelope(p, new Set()) : curve
  return { curve, open, ...details(p, bans, curve) }
}

// Reuse the envelope for repeated integer readouts on an unchanged model.
export function explorer(model) {
  const p = structuredClone(model),
    bans = validate(p)
  const freeze = (rows) => Object.freeze(rows.map((row) => Object.freeze(row)))
  const curve = freeze(envelope(p, bans))
  const open = bans.size ? freeze(envelope(p, new Set())) : curve
  return (at, budget) => {
    const q = { ...p, at, budget }
    validate(q)
    return { curve, open, ...details(q, bans, curve) }
  }
}
function details(p, bans, curve) {
  const graph = slices(p, p.at),
    x = [p.at, 1],
    point = evaluate(graph, bans, x, true)
  point.heating = duty(p.cold) - point.recovery
  point.cooling = duty(p.hot) - point.recovery
  const gains = p.blocked.map(([h, c]) => {
    const remaining = new Set(bans)
    remaining.delete(pair(h, c))
    return [h, c, evaluate(graph, remaining, x).flow - point.recovery]
  })
  return { limit: inverse(curve, duty(p.cold) - p.budget), point, gains }
}

// Paste a complete stream sheet. A hot row runs downhill, a cold one uphill.
// Two-cell rows carry the explicitly blocked hot and cold stream IDs.
export function parseSheet(text, settings) {
  const { max, at, budget } = settings
  const p = { hot: [], cold: [], blocked: [], max, at, budget }
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    const cells = line.split(/[,\t]/).map((s) => s.trim())
    if (cells.length === 2) {
      p.blocked.push(cells)
    } else {
      requireThat(cells.length === 4 && cells.slice(1).every((s) => /^-?\d+$/.test(s)), 'row')
      const [a, b, k] = cells.slice(1).map(Number)
      p[a > b ? 'hot' : 'cold'].push([cells[0], a, b, k])
    }
  }
  validate(p)
  return p
}
