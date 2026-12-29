// Charts drawn from a plain table that stays on the page for screen readers. See CATALOG.md.
// The curve is d3-shape's curveMonotoneX (ISC, 48978638). New points glide in from the right and what lies
// after the pointer grows pale like in Liveline (MIT, 06989959). See SOURCES.md.
import { readNumber } from './data.js'
import { follow, motionAllowed, springTo } from './spring.js'

/** @typedef {{name:string, values:(number|null)[], texts?:string[], quiet?:boolean, tint?:string}} Series */
/** @typedef {{labels:string[], series:Series[]}} ChartData */

/* ---------------------------------------------------------------- Shapes */

const f = n => n.toFixed(1)
/** A smooth line that never rises above or falls below its points. @param {[number, number][]} p */
let areas = 0
function curve(p) {
  const n = p.length
  if (n < 2) return n ? `M${f(p[0][0])},${f(p[0][1])}h0` : ''
  const h = [], s = [], t = []
  for (let i = 0; i < n - 1; i++) { h[i] = p[i + 1][0] - p[i][0]; s[i] = (p[i + 1][1] - p[i][1]) / h[i] }
  for (let i = 1; i < n - 1; i++) {
    const mean = (s[i - 1] * h[i] + s[i] * h[i - 1]) / (h[i - 1] + h[i])
    t[i] = (Math.sign(s[i - 1]) + Math.sign(s[i])) * Math.min(Math.abs(s[i - 1]), Math.abs(s[i]), .5 * Math.abs(mean)) || 0
  }
  t[0] = n > 2 ? (3 * s[0] - t[1]) / 2 : s[0]
  t[n - 1] = n > 2 ? (3 * s[n - 2] - t[n - 2]) / 2 : s[0]
  let d = `M${f(p[0][0])},${f(p[0][1])}`
  for (let i = 0; i < n - 1; i++) {
    const third = h[i] / 3
    d += `C${f(p[i][0] + third)},${f(p[i][1] + third * t[i])} ${f(p[i + 1][0] - third)},${f(p[i + 1][1] - third * t[i + 1])} ${f(p[i + 1][0])},${f(p[i + 1][1])}`
  }
  return d
}
/** A bar with a round end, square at the base. */
function bar(x, width, base, end) {
  const r = Math.min(4, width / 2, Math.abs(end - base)), to = end < base ? r : -r
  return `M${f(x)},${f(base)}V${f(end + to)}Q${f(x)},${f(end)} ${f(x + r)},${f(end)}H${f(x + width - r)}Q${f(x + width)},${f(end)} ${f(x + width)},${f(end + to)}V${f(base)}Z`
}
/** Round numbers that cover the values. */
function scale(low, high, count) {
  if (low === high) high = low + 1
  const rough = (high - low) / count, power = 10 ** Math.floor(Math.log10(rough)), step = [1, 2, 2.5, 5, 10].find(m => m * power >= rough) * power
  const from = Math.floor(low / step + 1e-9) * step, to = Math.ceil(high / step - 1e-9) * step, ticks = []
  for (let i = 0; from + i * step <= to + step / 2; i++) ticks.push(Number((from + i * step).toPrecision(12)))
  return {from, to:ticks[ticks.length - 1], ticks}
}

/* ---------------------------------------------------------------- Data */

/** @param {HTMLElement} box @returns {ChartData} */
function readTable(box) {
  const table = box.querySelector('table'), lang = /** @type {HTMLElement|null} */ (box.closest('[lang]'))?.lang || undefined
  const rows = [...table?.tBodies[0]?.rows ?? []], heads = [...table?.tHead?.rows[0]?.cells ?? []].slice(1)
  return {
    labels:rows.map(row => row.cells[0].textContent.trim()),
    series:heads.map((th, i) => ({
      name:th.textContent.trim(), quiet:th.hasAttribute('data-quiet'), tint:th.style.getPropertyValue('--ice-tint').trim(),
      values:rows.map(row => { const cell = row.cells[i + 1]; return cell ? readNumber(cell.dataset.value ?? cell.textContent, lang) : null }),
      texts:rows.map(row => row.cells[i + 1]?.textContent.trim() ?? '')
    }))
  }
}
/** "$1,240" and "38 ms" lend their signs to the axis. */
function signs(texts) {
  const [, before = '', after = ''] = texts.find(text => /\d/.test(text))?.match(/^([^\d.,\u2212-]*)[\u2212-]?[\d.,\s\u00a0\u202f]*\d(.*)$/) ?? []
  return [before, after.length > 5 ? '' : after]
}

/* ---------------------------------------------------------------- Chart */

/** Positions are kept in thousandths of the height, so one spring suits all numbers. Critically damped: a line must not overshoot the truth. */
const motion = {stiffness:110, damping:21, rest:.3}
/** @type {WeakMap<HTMLElement, {update:()=>void, destroy:()=>void}>} */
const charts = new WeakMap()

/** The part that a chart and a sparkline share: points that travel to new values. */
function drawing(el, svg, {bars, inset, spread}) {
  /** @type {{labels:string[], series:Series[], y:(number|null)[][], base:number}|null} */
  let shown = null
  let run = null, gone = 0, width = 0, height = 0
  const paths = []
  const x = (i, shift = 0) => {
    const n = shown.labels.length, step = bars ? width / n : (width - 2 * inset) / Math.max(1, n - 1)
    return bars ? (i - gone + shift + .5) * step : inset + (i - gone + shift) * step
  }
  const y = v => height - v / 1000 * height
  function paint(at) {
    if (!shown || !width) return
    const count = shown.labels.length + gone, base = y(at.base)
    shown.series.forEach((series, s) => {
      const own = paths[s], points = []
      for (let i = 0; i < count; i++) points.push(at[`${s}:${i}`] === undefined ? null : [x(i, at.shift), bars ? y(at[`${s}:${i}`]) : Math.max(1, y(at[`${s}:${i}`]))])
      if (bars) {
        const step = width / shown.labels.length, all = shown.series.length, size = Math.max(1, Math.min(24, (step * .72 - 2 * (all - 1)) / all)), group = size * all + 2 * (all - 1)
        own.bars.forEach((path, i) => path.setAttribute('d', points[i] ? bar(points[i][0] - group / 2 + s * (size + 2), size, base, points[i][1]) : ''))
        return
      }
      // A missing value breaks the line.
      const runs = [[]]
      for (const point of points) point ? runs[runs.length - 1].push(point) : runs.push([])
      const lines = runs.filter(part => part.length)
      own.line.setAttribute('d', lines.map(curve).join(''))
      own.area?.setAttribute('d', lines.map(part => `${curve(part)}L${f(part[part.length - 1][0])},${f(base)}L${f(part[0][0])},${f(base)}Z`).join(''))
    })
    spread?.()
  }
  function build() {
    svg.replaceChildren()
    paths.length = 0
    // An area is strongest under its line and gone at the axis.
    const fade = (path, s) => {
      const id = 'ice-area-' + ++areas, defs = el.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'defs')
      defs.innerHTML = `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".2"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient>`
      paintAs(defs, s)
      svg.prepend(defs)
      path.style.fill = `url(#${id})`
      return path
    }
    const make = (kind, s) => {
      const path = el.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'path')
      path.setAttribute('class', kind)
      paintAs(path, s)
      svg.append(path)
      return path
    }
    const paintAs = (path, s) => {
      const series = shown.series[s]
      path.style.setProperty('--ice-series', color(shown.series, s))
      if (series.quiet) path.setAttribute('data-quiet', '')
    }
    // Quiet series lie under the main ones.
    const order = shown.series.map((_, s) => s).sort((a, b) => Number(!!shown.series[b].quiet) - Number(!!shown.series[a].quiet))
    for (const s of order) {
      if (bars) paths[s] = {bars:Array.from({length:shown.labels.length + gone}, (_, i) => { const path = make('ice-chart-bar', s); path.dataset.at = String(i - gone); return path })}
      else paths[s] = {area:el.dataset.iceChart !== 'line' && !shown.series[s].quiet && shown.series.length < 3 ? fade(make('ice-chart-area', s), s) : null, line:make('ice-chart-stroke', s)}
    }
  }
  return {
    x:i => x(i + gone), y:(s, i) => shown.y[s][i] === null ? null : y(shown.y[s][i]),
    size(w, h) { width = w; height = h; svg.setAttribute('width', w); svg.setAttribute('height', h); if (run) paint(run.values()) },
    /** @param {ChartData} data @param {{from:number, to:number}} range */
    show(data, range) {
      const place = v => v === null || v === undefined ? null : (v - range.from) / (range.to - range.from) * 1000
      const old = shown, now = run?.values(), oldGone = gone
      const next = {...data, y:data.series.map(series => series.values.map(place)), base:Math.min(1000, Math.max(0, place(0)))}
      const n = data.labels.length, before = old?.labels.length ?? 0
      // The same labels a few steps further: the window moved along the data.
      gone = 0
      if (old && before) for (let k = 0; n === before && k <= before / 2; k++) {
        if (old.labels.slice(k).every((label, i) => data.labels[i] === label)) { gone = k; break }
      }
      run?.stop()
      shown = next
      const start = {base:now?.base ?? next.base, shift:gone}, goal = {base:next.base, shift:0}
      next.y.forEach((line, s) => {
        const was = i => now?.[`${s}:${i + oldGone}`]
        for (let i = 0; i < gone; i++) if (was(i) !== undefined) start[`${s}:${i}`] = goal[`${s}:${i}`] = was(i)
        line.forEach((v, i) => {
          if (v === null) return
          const key = `${s}:${i + gone}`, same = old && old.labels[i + gone] === data.labels[i] ? was(i + gone) : old && !gone ? was(Math.round(i * (before - 1) / Math.max(1, n - 1))) : undefined
          goal[key] = v
          start[key] = same ?? (bars ? next.base : v)
        })
      })
      build()
      // What has left the window stays for the first stretch of the line, but not over the axis.
      svg.style.clipPath = gone ? 'inset(-8px -8px -8px 0)' : ''
      run = follow(el, start, paint, motion)
      // At once, or the new paths would stay empty for a frame.
      paint(run.values())
      if (old || bars) run.to(goal)
      else run.to(goal, {instant:true})
    },
    stop() { run?.stop() }
  }
}
const color = (series, s) => series[s].tint || (series[s].quiet ? 'var(--ice-chart-quiet)' : series.filter(one => !one.quiet).length < 2 ? 'var(--ice-chart-1, var(--ice-mark, var(--mark, var(--ice-accent, var(--accent)))))'
  : `var(--ice-series-${series.slice(0, s).filter(one => !one.quiet).length % 6 + 1})`)

/** @param {HTMLElement} box */
function mountChart(box) {
  const doc = box.ownerDocument, view = doc.defaultView, events = new AbortController(), {signal} = events, bars = box.dataset.iceChart === 'bars'
  const add = (tag, name, parent = box) => { const el = doc.createElement(tag); el.className = name; parent.append(el); return el }
  const legend = add('ul', 'ice-chart-legend ice-layer'), body = add('div', 'ice-chart-body ice-layer')
  const rules = add('div', 'ice-chart-rules', body), plot = add('div', 'ice-chart-plot', body), below = add('div', 'ice-chart-below', body)
  plot.innerHTML = '<svg aria-hidden="true"></svg>'
  const svg = plot.querySelector('svg'), line = add('i', 'ice-chart-cursor', plot), tip = add('div', 'ice-chart-tip', plot)
  tip.innerHTML = '<span></span><ul></ul>'
  plot.tabIndex = 0
  plot.setAttribute('role', 'img')
  plot.setAttribute('aria-label', box.getAttribute('aria-label') || box.querySelector('caption')?.textContent.trim() || '')
  if (box.hasAttribute('aria-label') && !box.hasAttribute('role')) box.setAttribute('role', 'group')

  /** @type {ChartData} */
  let data = {labels:[], series:[]}
  let at = -1, dots = []
  const picture = drawing(box, svg, {bars, inset:5})
  const cursor = follow(box, {x:0, on:0, tip:0}, ({x, on, tip:left}) => {
    plot.style.setProperty('--ice-at', x.toFixed(1) + 'px')
    plot.style.setProperty('--ice-pale', (1 - .65 * on).toFixed(3))
    line.style.opacity = tip.style.opacity = Math.min(1, Math.max(0, on)).toFixed(3)
    tip.style.translate = `${left.toFixed(1)}px 0`
    for (const dot of dots) dot.style.scale = Math.max(0, on).toFixed(3)
  }, {stiffness:420, damping:38})

  function layout() {
    const lang = /** @type {HTMLElement|null} */ (box.closest('[lang]'))?.lang || undefined
    const values = data.series.flatMap(series => series.values).filter(v => v !== null), low = Math.min(...values), high = Math.max(...values)
    if (!values.length) return
    // Bars and areas are read by their size, so they stand on zero. A line may start higher.
    const zero = box.dataset.iceChart !== 'line' || low < 0 || low < high * .5
    const range = scale(zero ? Math.min(0, low) : low, zero ? Math.max(0, high) : high, plot.clientHeight < 130 ? 2 : 4)
    const [before, after] = signs(data.series.flatMap(series => series.texts ?? []))
    const format = new Intl.NumberFormat(lang, range.to >= 10000 ? {notation:'compact', maximumFractionDigits:1} : {maximumFractionDigits:6})
    const old = new Map([...rules.children].map(el => [/** @type {HTMLElement} */ (el).dataset.tick, /** @type {HTMLElement} */ (el)]))
    let wide = 0
    for (const tick of range.ticks) {
      const key = String(tick), rule = old.get(key) ?? Object.assign(doc.createElement('div'), {className:'ice-chart-rule'})
      if (!old.delete(key)) { rule.dataset.tick = key; rule.innerHTML = '<span></span>'; rules.append(rule) }
      rule.toggleAttribute('data-zero', tick === 0)
      rule.firstElementChild.textContent = tick < 0 ? '\u2212' + before + format.format(-tick) + after : before + format.format(tick) + after
      rule.style.top = `${100 - (tick - range.from) / (range.to - range.from) * 100}%`
      wide = Math.max(wide, rule.firstElementChild.scrollWidth)
    }
    for (const rule of old.values()) rule.remove()
    body.style.setProperty('--ice-axis', Math.ceil(wide) + 10 + 'px')
    return range
  }
  function names() {
    below.replaceChildren()
    const count = data.labels.length, width = plot.clientWidth
    if (!count || !width) return
    const spans = data.labels.map(text => { const span = add('span', '', below); span.textContent = text; return span })
    const wide = Math.max(...spans.map(span => span.offsetWidth)) + 14, step = Math.max(1, Math.ceil(wide * count / width))
    spans.forEach((span, i) => {
      if ((count - 1 - i) % step) return span.remove()
      const half = span.offsetWidth / 2
      span.style.left = Math.max(half, Math.min(width - half, picture.x(i))) + 'px'
    })
  }
  function update() {
    data = readTable(box)
    const range = layout()
    if (!range) return
    const first = !dots.length
    legend.hidden = data.series.length < 2
    legend.replaceChildren(...data.series.map((series, s) => {
      const item = doc.createElement('li')
      item.style.setProperty('--ice-series', color(data.series, s))
      item.toggleAttribute('data-quiet', !!series.quiet)
      item.textContent = series.name
      return item
    }))
    for (const dot of dots) dot.remove()
    dots = data.series.map((_, s) => { const dot = add('b', 'ice-chart-dot', plot); dot.style.setProperty('--ice-series', color(data.series, s)); return dot })
    plot.append(tip)
    picture.size(plot.clientWidth, plot.clientHeight)
    picture.show(data, range)
    names()
    if (at >= 0) point(Math.min(at, data.labels.length - 1), true)
    if (first && !bars) springTo(svg, 1, p => ({clipPath:`inset(-8px ${((1 - Math.min(1, p)) * 100).toFixed(2)}% -8px -8px)`}), {stiffness:26, damping:11, slot:'reveal', rest:.004})
  }
  function point(i, still = false) {
    const fresh = at < 0
    at = i
    svg.querySelectorAll('[data-on]').forEach(el => el.removeAttribute('data-on'))
    svg.toggleAttribute('data-chosen', bars && i >= 0)
    if (i < 0) return cursor.to({on:0})
    svg.querySelectorAll(`[data-at="${i}"]`).forEach(el => el.setAttribute('data-on', ''))
    tip.firstElementChild.textContent = data.labels[i]
    tip.lastElementChild.replaceChildren(...data.series.map((series, s) => {
      const row = doc.createElement('li')
      row.style.setProperty('--ice-series', color(data.series, s))
      row.toggleAttribute('data-quiet', !!series.quiet)
      row.append(Object.assign(doc.createElement('b'), {textContent:series.texts?.[i] || '\u2013'}))
      if (data.series.length > 1) row.append(Object.assign(doc.createElement('span'), {textContent:series.name}))
      return row
    }))
    const x = picture.x(i), width = tip.offsetWidth, left = x + 14 + width > plot.clientWidth ? x - 14 - width : x + 14
    dots.forEach((dot, s) => { const y = picture.y(s, i); dot.hidden = bars || y === null; if (y !== null) { dot.style.left = x + 'px'; dot.style.top = y + 'px' } })
    // The readout appears in its place and travels from there.
    const to = {x, tip:Math.max(-8, left)}
    if (fresh) cursor.to(to, {instant:true})
    cursor.to({...to, on:1}, {instant:still && !motionAllowed(box)})
  }
  const nearest = event => {
    const x = event.clientX - plot.getBoundingClientRect().left
    let best = 0
    for (let i = 1; i < data.labels.length; i++) if (Math.abs(picture.x(i) - x) < Math.abs(picture.x(best) - x)) best = i
    return best
  }
  plot.addEventListener('pointermove', event => { const i = nearest(event); if (i !== at && data.labels.length) point(i) }, {signal})
  plot.addEventListener('pointerdown', event => { if (data.labels.length) point(nearest(event)) }, {signal})
  // A lifted finger leaves the readout: it is read afterwards. The next touch elsewhere puts it away.
  plot.addEventListener('pointerleave', event => { if (event.pointerType !== 'touch') point(-1) }, {signal})
  doc.addEventListener('pointerdown', event => { if (at >= 0 && !plot.contains(/** @type {Node} */ (event.target))) point(-1) }, {signal})
  plot.addEventListener('focus', () => { if (plot.matches(':focus-visible') && at < 0 && data.labels.length) point(data.labels.length - 1) }, {signal})
  plot.addEventListener('blur', () => point(-1), {signal})
  plot.addEventListener('keydown', event => {
    const last = data.labels.length - 1, to = {ArrowLeft:Math.max(0, at - 1), ArrowRight:Math.min(last, at + 1), Home:0, End:last}[event.key]
    if (to !== undefined && last >= 0) { event.preventDefault(); point(to) }
    if (event.key === 'Escape' && at >= 0) { event.preventDefault(); point(-1) }
    if (event.key === 'Enter' && at >= 0) tell()
  }, {signal})
  plot.addEventListener('click', () => { if (at >= 0) tell() }, {signal})
  const tell = () => box.dispatchEvent(new CustomEvent('ice-point', {bubbles:true, detail:{index:at, label:data.labels[at]}}))

  // React or a timer may touch every cell: one drawing per frame is enough.
  let frame = 0
  const later = () => { view.cancelAnimationFrame(frame); frame = view.requestAnimationFrame(update) }
  const changes = new view.MutationObserver(records => { if (records.some(({target}) => (target.nodeType === 1 ? /** @type {Element} */ (target) : target.parentElement)?.closest('table'))) later() })
  changes.observe(box, {subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:['data-value', 'data-quiet']})
  let size = ''
  const sizes = new view.ResizeObserver(() => {
    const next = plot.clientWidth + ' ' + plot.clientHeight
    if (next === size || !plot.clientWidth) return
    size = next
    if (!dots.length) return update()
    picture.size(plot.clientWidth, plot.clientHeight)
    names()
    if (at >= 0) point(at, true)
  })
  update()
  size = plot.clientWidth + ' ' + plot.clientHeight
  sizes.observe(plot)
  return {update, destroy() {
    events.abort(); changes.disconnect(); sizes.disconnect(); view.cancelAnimationFrame(frame)
    picture.stop(); cursor.stop()
    legend.remove(); body.remove()
  }}
}

/** A line the size of a word. @param {HTMLElement} el .ice-spark with data-ice-values */
function mountSpark(el) {
  const view = el.ownerDocument.defaultView
  el.insertAdjacentHTML('beforeend', '<svg aria-hidden="true"></svg><b></b>')
  const svg = /** @type {SVGSVGElement} */ (el.querySelector('svg')), dot = /** @type {HTMLElement} */ (el.lastElementChild)
  if (!el.hasAttribute('aria-label')) el.setAttribute('aria-hidden', 'true')
  const picture = drawing(el, svg, {bars:false, inset:4})
  let count = 0
  function end() { const y = count ? picture.y(0, count - 1) : null; if (y !== null) { dot.style.left = picture.x(count - 1) + 'px'; dot.style.top = y + 'px' } }
  function update() {
    const values = (el.dataset.iceValues ?? '').split(/[\s;]+/).filter(Boolean).map(Number).filter(Number.isFinite), first = !count
    count = values.length
    if (!count) return
    const low = Math.min(...values), high = Math.max(...values), room = (high - low) * .12 || 1
    picture.size(el.clientWidth, el.clientHeight)
    // The values name themselves: a new one at the end moves the line along.
    picture.show({labels:values.map(String), series:[{name:'', values}]}, {from:low - room, to:high + room})
    end()
    if (first) springTo(svg, 1, p => ({clipPath:`inset(-4px ${((1 - Math.min(1, p)) * 100).toFixed(2)}% -4px -4px)`}), {stiffness:26, damping:11, slot:'reveal', rest:.004})
  }
  const sizes = new view.ResizeObserver(() => { picture.size(el.clientWidth, el.clientHeight); end() })
  update()
  sizes.observe(el)
  return {update, destroy() { sizes.disconnect(); picture.stop(); svg.remove(); dot.remove() }}
}

/**
 * Fill a chart from code: writes the table and lets the picture travel to it. Call it again with new data.
 * @param {HTMLElement} box .ice-chart @param {{labels:(string|number)[], series:{name:string, values:(number|null)[], quiet?:boolean, tint?:string}[], format?:(value:number)=>string}} data
 */
export function setChart(box, {labels, series, format}) {
  const doc = box.ownerDocument, lang = /** @type {HTMLElement|null} */ (box.closest('[lang]'))?.lang || undefined, plain = new Intl.NumberFormat(lang)
  const table = box.querySelector('table') ?? box.insertBefore(doc.createElement('table'), box.firstChild), caption = table.querySelector('caption')
  const row = (cells, tag) => { const tr = doc.createElement('tr'); tr.append(...cells.map(text => Object.assign(doc.createElement(tag), {textContent:text}))); return tr }
  const head = doc.createElement('thead'), body = doc.createElement('tbody'), top = row(['', ...series.map(one => one.name)], 'th')
  series.forEach((one, s) => { if (one.quiet) top.cells[s + 1].dataset.quiet = ''; if (one.tint) top.cells[s + 1].style.setProperty('--ice-tint', one.tint) })
  head.append(top)
  labels.forEach((label, i) => {
    const values = series.map(one => one.values[i] ?? null), tr = row([String(label), ...values.map(v => v === null ? '' : format ? format(v) : plain.format(v))], 'td')
    values.forEach((v, s) => { if (v !== null) tr.cells[s + 1].dataset.value = String(v) })
    body.append(tr)
  })
  table.replaceChildren(...caption ? [caption] : [], head, body)
}

/** Mounted by mountIce. @param {HTMLElement} root */
export function mountCharts(root) {
  /** @type {Set<HTMLElement>} */
  const mounted = new Set()
  function scan() {
    for (const el of mounted) if (!root.contains(el)) { charts.get(el)?.destroy(); charts.delete(el); mounted.delete(el) }
    for (const el of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('.ice-chart, .ice-spark'))) {
      if (charts.has(el)) continue
      charts.set(el, el.classList.contains('ice-chart') ? mountChart(el) : mountSpark(el))
      mounted.add(el)
    }
  }
  const values = new MutationObserver(records => { for (const el of new Set(records.map(({target}) => /** @type {HTMLElement} */ (target)))) if (el.classList.contains('ice-spark')) charts.get(el)?.update() })
  values.observe(root, {subtree:true, attributes:true, attributeFilter:['data-ice-values']})
  scan()
  return Object.assign(() => {
    values.disconnect()
    for (const el of mounted) { charts.get(el)?.destroy(); charts.delete(el) }
  }, {scan})
}
