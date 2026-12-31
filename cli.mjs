import { readFileSync } from 'node:fs'
import { solve } from './core.mjs'
import { demo } from './presets.mjs'
try {
  const [cmd, flag, ...rest] = process.argv.slice(2)
  if (!cmd || rest.length || (flag && (flag !== '--csv' || cmd === 'batch'))) throw Error('usage')
  const p =
    cmd === 'demo' ? demo : JSON.parse(readFileSync(cmd === 'batch' || cmd === '-' ? 0 : cmd, 'utf8'))
  if (cmd === 'batch') console.log(JSON.stringify(p.map(solve)))
  else {
    const result = solve(p)
    if (flag)
      console.log(
        [
          'hot,cold,hot_low_C,hot_high_C,cold_low_C,cold_high_C,kW',
          ...result.point.flows.map((r) => r.join(',')),
        ].join('\n'),
      )
    else console.log(JSON.stringify(result, null, 2))
  }
} catch (e) {
  console.error(
    'HeatLedge · ' +
      (e instanceof SyntaxError ? 'invalid JSON' : e.code || e.message) +
      ' · node cli.mjs demo|FILE|- [--csv] or batch',
  )
  process.exitCode = 1
}
