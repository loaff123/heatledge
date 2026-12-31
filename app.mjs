import { explorer, number, duty, parseSheet } from './core.mjs'
import { demo, example, split } from './presets.mjs'
const $ = (id) => document.getElementById(id)
const words = {
  brand: ['Process energy lab', '过程能源实验室'],
  title: ['Heat recovery targets', '余热回收目标'],
  desc: [
    'Test which stream restrictions cost the most heat at a given temperature gap.',
    '调整最小换热温差，找出损失最大的配对限制。',
  ],
  edit: ['Edit streams', '编辑物流'],
  inputs: ['Stream data', '物流参数'],
  current: ['Allowed pairs', '当前配对'],
  open: ['All pairs allowed', '全部开放'],
  curve: ['Recovery across temperature gaps', '回收量与最小温差'],
  approach: ['Minimum approach · ΔT', '最小换热温差 · ΔT'],
  budget: ['Heating ceiling (kW)', '外供热上限 (kW)'],
  pairs: ['Heat transfers', '换热分配'],
  help: [
    'Rows supply heat. Columns receive it. Select a cell to block or allow it. Values show one optimal allocation in kW.',
    '行供热，列受热。点击格子切换禁配，数字为一种最优分配，单位 kW。',
  ],
  review: ['Heat gained by lifting one restriction', '单独解除一项禁配的增量'],
  caution: [
    'Each change starts from the current case. Gains can overlap or depend on another change.',
    '各项均从当前状态单独重算，增量可能重叠或依赖其他改动。',
  ],
  proof: ['Check the target', '核对计算依据'],
  explain: [
    'Every possible transfer touches a listed slice in the minimum cut. Their combined capacity bounds recovery from above. The allocation below reaches that bound. Temperatures are unshifted °C.',
    '任一允许的换热路径至少经过最小割中的一个温段。所列温段的总容量给出上界，下方分配达到这一上界。温度均为未平移的摄氏度。',
  ],
  cuts: ['Minimum cut', '最小割'],
  pieces: ['Exact segments · Q = m ΔT + b', '精确分段 · Q = m ΔT + b'],
  allocation: ['Transfer ledger', '温段分配明细'],
  csv: ['Allocation CSV', '分配 CSV'],
  save: ['Input JSON', '输入 JSON'],
  result: ['Results JSON', '结果 JSON'],
  reset: ['Reset example', '重置示例'],
  scope: [
    'Steady state · constant heat capacity rates · unrestricted splitting · energy targets only. Check physical feasibility separately.',
    '稳态、恒定热容流率、允许任意分流。仅计算热量目标，需另行核验工程可行性。',
  ],
  paste: ['Spreadsheet', '表格粘贴'],
  sheetHelp: [
    'Paste rows without headers, separated by tabs or commas. Use ID, inlet °C, outlet °C, kW/K. Cooling rows supply heat. Add a two-column row for each blocked pair (hot ID, cold ID). This replaces all streams and restrictions.',
    '粘贴表格，不含表头，制表符或逗号分隔。四列为编号、入口 °C、出口 °C、热容流率 kW/K，降温行供热。每个禁配另写两列（热流编号、冷流编号）。整表替换物流和限制。',
  ],
  schema: [
    'Use 1–8 rows per side as [ID, inlet °C, outlet °C, kW/K]. List forbidden pairs in blocked. Set max and at in K and budget in kW. Use integers.',
    '每侧 1 至 8 行，依次填编号、入口与出口温度 (°C)、热容流率 (kW/K)。blocked 为禁配清单。max 和 at 单位 K，budget 单位 kW，数值均为整数。',
  ],
  use: ['Apply', '应用'],
  cancel: ['Cancel', '取消'],
  fields: [
    'Expected hot, cold, blocked, max, at, budget only.',
    '请仅提供 hot、cold、blocked、max、at、budget 六项。',
  ],
  row: ['Use an ID and three integers for each stream.', '每行物流需填编号和三个整数。'],
  id: [
    'Use unique IDs starting with a letter, then letters, digits, _ or - (16 ASCII characters max).',
    '编号限 16 位，以英文字母开头，可含英文字母、数字、_ 或 -，不得重复。',
  ],
  temperature: [
    'Use −200 to 1200 °C integers. Hot streams cool, cold streams warm.',
    '温度须为 −200 至 1200 °C 整数，热流降温，冷流升温。',
  ],
  rate: ['Rate must be an integer from 1 to 1000 kW/K.', '热容流率须为 1 至 1000 的整数。'],
  pair: ['Check blocked for duplicate or unknown hot–cold pairs.', '请检查禁配中重复或无效的冷热流对。'],
  range: [
    'Use integer max from 1 to 100 and at from 0 to max.',
    'max 限 1 至 100，at 限 0 至 max，均为整数。',
  ],
  count: ['Use 1–8 streams per side.', '每侧限 1 至 8 股物流。'],
  invalid: ['Enter an integer from 0 to 11200000 kW.', '请输入 0 至 11200000 的整数。'],
}
let zh = 0,
  p,
  atPoint,
  r
const t = (en, cn) => (zh ? cn : en)
const word = (k) => words[k][zh]
const table = (cols, rows) =>
  '<table><thead><tr>' +
  cols.map((x) => '<th scope="col">' + x + '</th>').join('') +
  '</tr></thead><tbody>' +
  rows.map((row) => '<tr>' + row.map((x) => '<td>' + x + '</td>').join('') + '</tr>').join('') +
  '</tbody></table>'
const label = (a, b) => a + ' → ' + b
const value = (curve, x) => {
  const [, , m, b] = curve.find(([, end]) => number(end) >= x)
  return m * x + b
}
const models = [demo, example, split]
function install(model) {
  const query = explorer(model)
  p = structuredClone(model)
  atPoint = query
  $('at').max = p.max
  $('at').value = p.at
  $('budget').value = p.budget
  render()
}
function translate() {
  document.documentElement.lang = zh ? 'zh-CN' : 'en'
  document.title = 'HeatLedge · ' + word('title')
  $('lang').textContent = t('简体中文', 'English')
  document.querySelectorAll('[data-i]').forEach((e) => (e.textContent = word(e.dataset.i)))
  const idx = $('sample').selectedIndex
  $('sample').setAttribute('aria-label', t('Load preset', '载入示例'))
  $('sample').replaceChildren(
    ...[
      t('Plant · simulated', '模拟工厂'),
      t('Four streams · 2× CP', '四物流 · 双倍热容流率'),
      t('Two linked changes', '两项联动'),
    ].map((s, i) => new Option(s, i)),
  )
  $('sample').selectedIndex = Math.max(0, idx)
}
function draw() {
  const width = $('plot').clientWidth,
    left = 68,
    right = width - 18,
    bottom = 222
  if (width < 120) return
  const yMax = Math.max(1, r.open[0][3]),
    yMin = Math.min(yMax - 1, value(r.curve, p.max))
  const x = (a) => left + ((right - left) * a) / p.max,
    y = (q) => bottom - (185 * (q - yMin)) / (yMax - yMin)
  const tick = (q) => String(q)
  const line = (a, b, c, d, color = '#d8e1dd') =>
    '<line x1="' + a + '" y1="' + b + '" x2="' + c + '" y2="' + d + '" stroke="' + color + '"/>'
  const text = (a, b, s, anchor = 'middle') =>
    '<text x="' + a + '" y="' + b + '" text-anchor="' + anchor + '">' + s + '</text>'
  const coords = (curve) =>
    curve
      .map(([l, , m, b]) => [x(number(l)), y(m * number(l) + b)])
      .concat([[right, y(value(curve, p.max))]])
  const plan = coords(r.curve),
    free = coords(r.open)
  let svg =
    '<svg height="256" role="img" aria-label="' +
    word('curve') +
    ' · ' +
    r.point.recovery +
    ' kW / ' +
    value(r.open, p.at) +
    ' kW" fill="#405b60" font-size="12">' +
    text(left, 17, 'kW', 'start') +
    text(right, 17, 'ΔT (K)', 'end')
  const ny = Math.min(4, yMax - yMin)
  for (let i = 0; i <= ny; i++) {
    const q = Math.round(yMin + ((yMax - yMin) * i) / ny)
    svg += line(left, y(q), right, y(q)) + text(left - 7, y(q) + 4, tick(q), 'end')
  }
  const nx = Math.min(width < 410 ? 4 : 8, p.max)
  for (let i = 0; i <= nx; i++) {
    const a = Math.round((p.max * i) / nx)
    svg += line(x(a), 37, x(a), bottom, '#e7ede8') + text(x(a), 244, a)
  }
  if (r.limit !== null && $('budget').value !== '' && $('budget').validity.valid)
    svg +=
      '<rect x="' +
      left +
      '" y="37" width="' +
      (x(number(r.limit)) - left) +
      '" height="185" fill="#00886c" opacity=".06"/>'
  svg +=
    '<polygon points="' +
    [...plan, ...free.toReversed()].join(' ') +
    '" fill="#f6c5a7" opacity=".56"/>' +
    '<polyline points="' +
    plan.join(' ') +
    '" fill="none" stroke="#006856" stroke-width="3"/>' +
    '<polyline points="' +
    free.join(' ') +
    '" fill="none" stroke="#a73d15" stroke-dasharray="6 4" stroke-width="2"/>' +
    line(x(p.at), 28, x(p.at), bottom, '#132f36')
  for (const [q, color] of [
    [value(r.open, p.at), '#a73d15'],
    [r.point.recovery, '#006856'],
  ])
    svg +=
      '<circle cx="' +
      x(p.at) +
      '" cy="' +
      y(q) +
      '" r="5.5" stroke="white" stroke-width="2" fill="' +
      color +
      '"/>'
  $('plot').innerHTML = svg + '</svg>'
  $('at').style.width = right - left + 16 + 'px'
  $('at').style.marginLeft = left - 8 + 'px'
  $('plot').onclick = (e) => {
    const dx = e.clientX - $('plot').getBoundingClientRect().left
    $('at').value = Math.round(((dx - left) * p.max) / (right - left))
    render()
  }
}
function render() {
  const valid = $('budget').value !== '' && $('budget').validity.valid
  if (valid) p.budget = Number($('budget').value)
  for (const id of ['save', 'csv', 'result', 'edit']) $(id).disabled = !valid
  p.at = Number($('at').value)
  r = atPoint(p.at, p.budget)
  const { flows, cut, recovery, heating, cooling } = r.point
  $('degree').textContent = p.at + ' K'
  $('stats').innerHTML = [
    t('Recovered', '回收热量'),
    t('External heating', '外供热'),
    t('External cooling', '外供冷'),
    t('Loss vs open', '禁配损失'),
  ]
    .map(
      (name, i) =>
        '<div>' +
        name +
        '<br><strong>' +
        [recovery, heating, cooling, value(r.open, p.at) - recovery][i] +
        '</strong> kW</div>',
    )
    .join('')
  $('answer').textContent = !valid
    ? word('invalid')
    : r.limit === null
      ? t('Ceiling unreachable across this range.', '整个范围内均超出上限。')
      : t('Within ceiling at ', '预算内温差为 ') +
        (r.limit === '0' ? '' : '0–') +
        r.limit +
        ' K · ' +
        (heating <= p.budget ? t('On budget', '当前符合') : t('Over budget', '当前超限'))
  draw()
  const focus = document.activeElement.id
  $('matrix').innerHTML = table(
    ['kW', ...p.cold.map((c) => c[0])],
    p.hot.map(([h], i) => [
      h,
      ...p.cold.map(([c], j) => {
        const locked = p.blocked.some(([a, b]) => a === h && b === c)
        const q = flows.reduce((s, [a, b, , , , , v]) => s + (a === h && b === c ? v : 0), 0)
        return (
          '<button id="pair' +
          i +
          '_' +
          j +
          '" aria-pressed="' +
          locked +
          '" aria-label="' +
          t('Block ', '禁配 ') +
          label(h, c) +
          ' · ' +
          q +
          ' kW">' +
          (locked ? '×' : q) +
          '</button>'
        )
      }),
    ]),
  )
  if (focus.startsWith('pair') && $(focus)) $(focus).focus({ preventScroll: true })
  $('gain').innerHTML =
    r.gains
      .toSorted((a, b) => b[2] - a[2])
      .map(([h, c, q]) => '<div class="gain"><span>' + label(h, c) + '</span><b>+' + q + ' kW</b></div>')
      .join('') || t('All pairs allowed.', '当前全部开放。')
  $('streams').innerHTML = [p.hot, p.cold]
    .map(
      (side, i) =>
        '<div>' +
        table(
          [
            i ? t('Cold', '冷流') : t('Hot', '热流'),
            t('In °C', '入口 °C'),
            t('Out °C', '出口 °C'),
            'kW/K',
            'kW',
          ],
          side.map((s) => [...s, duty([s])]),
        ) +
        '</div>',
    )
    .join('')
  const rates = new Map([...p.hot, ...p.cold].map(([name, , , k]) => [name, k]))
  $('cut').innerHTML = table(
    [t('Stream', '物流'), '°C', 'kW'],
    [...cut.map(([id, l, h]) => [id, label(l, h), (h - l) * rates.get(id)]), ['Σ', '', recovery]],
  )
  $('lines').innerHTML = table(
    ['ΔT (K)', 'm', 'b'],
    r.curve.map(([a, b, m, z]) => [label(a, b), m, z]),
  )
  $('flow').innerHTML = table(
    [t('Hot', '热流'), '°C', t('Cold', '冷流'), '°C', 'kW'],
    flows.map(([h, c, a, b, l, u, q]) => [h, label(a, b), c, label(l, u), q]),
  )
}
$('matrix').onclick = (e) => {
  if (!e.target.id.startsWith('pair')) return
  const [i, j] = e.target.id.slice(4).split('_'),
    h = p.hot[i][0],
    c = p.cold[j][0]
  const blocked = p.blocked.filter(([a, b]) => a !== h || b !== c)
  if (blocked.length === p.blocked.length) blocked.push([h, c])
  atPoint = explorer({ ...p, blocked })
  p.blocked = blocked
  render()
}
$('at').oninput = $('budget').oninput = render
$('sample').onchange = $('reset').onclick = () => install(models[$('sample').value])
$('lang').onclick = () => {
  zh = 1 - zh
  translate()
  render()
}
$('edit').onclick = () => {
  $('error').textContent = ''
  const drafts = {
    sheet: [...p.hot, ...p.cold, ...p.blocked].map((row) => row.join('\t')).join('\n'),
    asjson: JSON.stringify(p, null, 2),
  }
  let active
  for (const mode of Object.keys(drafts))
    $(mode).onclick = () => {
      if (active) drafts[active] = $('json').value
      active = mode
      for (const id of Object.keys(drafts)) $(id).setAttribute('aria-pressed', String(mode === id))
      $('json').value = drafts[mode]
      document.querySelector('label[for=json]').textContent = word(
        mode === 'sheet' ? 'sheetHelp' : 'schema',
      )
      $('error').textContent = ''
    }
  $('sheet').click()
  document.querySelector('dialog').showModal()
}
$('cancel').onclick = () => document.querySelector('dialog').close()
$('use').onclick = () => {
  try {
    install(
      $('sheet').getAttribute('aria-pressed') === 'true'
        ? parseSheet($('json').value, p)
        : JSON.parse($('json').value),
    )
    $('cancel').click()
  } catch (err) {
    $('error').textContent = word(
      err.message === 'budget' ? 'invalid' : Object.hasOwn(words, err.message) ? err.message : 'fields',
    )
    if (err instanceof SyntaxError) $('error').textContent = t('Invalid JSON', 'JSON 语法错误')
  }
}
function save(name, content) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([content], { type: name.endsWith('csv') ? 'text/csv' : 'application/json' }),
  )
  a.download = 'heatledge-' + name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
$('save').onclick = () => save('input.json', JSON.stringify(p, null, 2) + '\n')
$('result').onclick = () => save('results.json', JSON.stringify(r, null, 2) + '\n')
$('csv').onclick = () =>
  save(
    'flows.csv',
    [
      'hot,cold,hot_low_C,hot_high_C,cold_low_C,cold_high_C,kW',
      ...r.point.flows.map((row) => row.join(',')),
    ].join('\n') + '\n',
  )
translate()
install(demo)
new ResizeObserver(draw).observe($('plot'))
