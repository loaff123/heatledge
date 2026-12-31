import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { solve, explorer, parseSheet, duty } from './core.mjs'
import { demo, example, split } from './presets.mjs'

test('four streams at 10 K reproduce the published targets after rescaling', () => {
  const { point, limit } = solve(example)
  assert.deepEqual([point.heating / 2, point.cooling / 2, point.recovery / 2], [20, 60, 450])
  assert.equal(limit, '50/3')
})
test('constructed curve includes a fractional boundary inside a topology cell', () => {
  const { curve, limit, point, gains } = solve(demo)
  assert.deepEqual(curve, [
    ['0', '25', 0, 1185],
    ['25', '100/3', -5, 1310],
    ['100/3', '35', -8, 1410],
    ['35', '80', -10, 1480],
  ])
  assert.equal(limit, '33')
  assert.equal(point.recovery, 1185)
  assert.deepEqual(
    gains.map((row) => row[2]),
    [0, 40, 85],
  )
})
test('plateau includes its right endpoint', () => {
  assert.equal(solve({ ...demo, budget: 210 }).limit, '25')
  assert.equal(solve({ ...demo, budget: 209 }).limit, null)
  assert.equal(solve({ ...demo, budget: 715 }).limit, '80')
})
test('two zero-gain permissions can act together', () => {
  assert.deepEqual(
    solve(split).gains.map((row) => row[2]),
    [0, 0, 400],
  )
  assert.equal(solve({ ...split, blocked: [['B', 'Y']] }).point.recovery, 800)
})
test('zero approach, negative temperatures, coincident endpoints', () => {
  const p = {
    hot: [['H', 0, -100, 5]],
    cold: [['C', -100, 0, 5]],
    blocked: [],
    at: 0,
    max: 100,
    budget: 0,
  }
  const r = solve(p)
  assert.deepEqual(r.curve, [['0', '100', -5, 500]])
  assert.equal(r.limit, '0')
  assert.equal(solve({ ...p, at: 100 }).point.recovery, 0)
})
test('complete isolation and ambient imbalance', () => {
  const blocked = demo.hot.flatMap((h) => demo.cold.map((c) => [h[0], c[0]]))
  const { point, curve, limit } = solve({ ...demo, blocked })
  assert.deepEqual(point, {
    recovery: 0,
    flows: [],
    cut: [],
    heating: duty(demo.cold),
    cooling: duty(demo.hot),
  })
  assert.deepEqual(curve, [['0', '80', 0, 0]])
  assert.equal(limit, null)
})
test('permutation does not change the optimum', () => {
  const swapped = solve({ ...demo, hot: demo.hot.toReversed(), cold: demo.cold.toReversed() })
  assert.deepEqual(swapped.curve, solve(demo).curve)
  assert.deepEqual(swapped.gains, solve(demo).gains)
})
test('cached sweeps agree and resist accidental mutation', () => {
  const p = structuredClone(demo),
    query = explorer(p)
  p.hot[0][1] = 0
  assert.throws(() => {
    query(0, 1).curve[0][3] = 0
  }, TypeError)
  for (let at = 0; at <= 80; at++)
    assert.deepEqual(query(at, 215 + at), solve({ ...demo, at, budget: 215 + at }))
})
test('largest capacities in kW', () => {
  const hot = [],
    cold = []
  for (let i = 0; i < 8; i++) {
    hot.push(['H' + i, 1200, -200, 1000])
    cold.push(['C' + i, -200, 1200, 1000])
  }
  const r = solve({ hot, cold, max: 100, at: 0, budget: 799999, blocked: [] })
  assert.equal(r.limit, '799999/8000')
  assert.equal(r.point.recovery, 11200000)
})
test('invalid schemas fail before optimisation', () => {
  for (const patch of [
    { hot: [] },
    { hot: Array(9).fill(demo.hot[0]) },
    { cold: [['Oil', 0, 1, 2]] },
    { extra: 1 },
    { budget: -1 },
    { max: 101 },
    { at: 81 },
    { at: 0.5 },
    { max: 0 },
    { budget: Infinity },
    { hot: [['H', 100, 0, 0]] },
    { hot: [['H', 0, 100, 1]] },
    { hot: [['H', 1201, 1, 1]] },
    { hot: [['<img>', 2, 1, 1]] },
    { blocked: [['X', 'Wash']] },
    { blocked: [...demo.blocked, demo.blocked[0]] },
  ])
    assert.throws(() => solve({ ...demo, ...patch }))
})
test('plain sheet round trip, including restrictions and tabs', () => {
  for (const sep of [',', '\t']) {
    const text = [...demo.hot, ...demo.cold, ...demo.blocked].map((row) => row.join(sep)).join('\r\n')
    assert.deepEqual(parseSheet(text, demo), demo)
  }
  for (const text of ['Oil,44,,4', 'H,2,0,4.2', 'H,0,0,1', 'H,3,2,1\nC,1,3,1\nC,H'])
    assert.throws(() => parseSheet(text, demo))
})
test('CLI and committed input agree, invalid JSON cannot emit a plan', () => {
  const run = (input) => spawnSync(process.execPath, ['cli.mjs', '-'], { input, encoding: 'utf8' })
  const valid = run(readFileSync('example.json'))
  assert.equal(valid.status, 0)
  assert.deepEqual(JSON.parse(valid.stdout), solve(demo))
  const bad = run('{')
  assert.equal(bad.status, 1)
  assert.equal(bad.stdout, '')
})
