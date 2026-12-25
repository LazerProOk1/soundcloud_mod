// Numbers and tables: progress bars and rings, a table that sorts, selects and lets its rows travel. See CATALOG.md.
// Progress: Animate UI's spring (MIT, 38b91776) and the two circles of Magic UI's Animated Circular Progress Bar (MIT, 1b6ac353).
import { follow, motionAllowed, speed, springEase, springTo } from './spring.js'
import { icon, playIcon } from './icons.js'
import { rollTo } from './live.js'
import { moveList } from './parts.js'

/* ---------------------------------------------------------------- Progress */

/** @type {WeakMap<HTMLElement, {run:ReturnType<typeof follow>, face:HTMLElement|null, voice:Element, state:string}>} */
const meters = new WeakMap()

function build(el) {
  const ring = el.classList.contains('ice-ring'), doc = el.ownerDocument
  let paint, face = null
  /** Who tells the value: a button inside the ring would be lost in a progressbar, so there the drawing speaks. @type {Element} */
  let voice = el
  if (ring) {
    const own = el.childElementCount > 0
    el.insertAdjacentHTML('afterbegin', '<svg class="ice-layer" viewBox="0 0 100 100" aria-hidden="true"><circle class="ice-ring-rest" cx="50" cy="50" r="47.5" pathLength="100"/><circle class="ice-ring-now" cx="50" cy="50" r="47.5" pathLength="100"/></svg>')
    const now = /** @type {SVGCircleElement} */ (el.querySelector('.ice-ring-now'))
    paint = ({n}) => {
      const done = Math.min(100, Math.max(0, n * 100))
      now.style.strokeDasharray = `${done.toFixed(2)} 200`
      // A round cap would leave a dot on an empty ring.
      now.style.opacity = done < .3 ? '0' : '1'
    }
    if (own) {
      voice = /** @type {Element} */ (el.querySelector('svg'))
      voice.removeAttribute('aria-hidden')
      voice.setAttribute('aria-label', el.getAttribute('aria-label') ?? '')
      el.setAttribute('role', 'group')
    } else if (!el.matches('[data-small], .ice-tag > *')) {
      face = Object.assign(doc.createElement('span'), {className:'ice-ring-face'})
      face.setAttribute('aria-hidden', 'true')
      el.append(face)
    }
  } else {
    const fill = Object.assign(doc.createElement('i'), {className:'ice-progress-now'})
    el.replaceChildren(fill)
    paint = ({n}) => { fill.style.translate = `${((Math.min(1, Math.max(0, n)) - 1) * 100).toFixed(2)}% 0` }
  }
  paint({n:0})
  return {face, voice, state:'', run:follow(el, {n:0}, paint, {stiffness:100, damping:22, rest:.0005})}
}

/** Draw what the attributes say: data-ice-value (none: unknown), data-ice-max, data-ice-state (done, error). @param {HTMLElement} el */
function meter(el) {
  let now = meters.get(el)
  const first = !now
  if (!now) meters.set(el, now = build(el))
  const raw = el.dataset.iceValue, known = raw !== undefined && raw !== '', max = Number(el.dataset.iceMax ?? 100) || 100
  const part = known ? Math.min(1, Math.max(0, Number(raw) / max)) : 0
  const {voice} = now
  voice.setAttribute('role', 'progressbar')
  voice.setAttribute('aria-valuemin', '0')
  voice.setAttribute('aria-valuemax', String(max))
  if (known) voice.setAttribute('aria-valuenow', raw)
  else voice.removeAttribute('aria-valuenow')
  el.toggleAttribute('data-ice-unknown', !known)
  if (known) now.run.to({n:part})
  const {face} = now, state = el.dataset.iceState ?? ''
  if (!face) return
  const answer = {done:'check', error:'x'}[state]
  const show = () => {
    if (answer) {
      face.innerHTML = icon(answer)
      playIcon(face.firstElementChild)
    } else if (known) {
      if (!face.querySelector('b')) face.innerHTML = '<b></b><small>%</small>'
      rollTo(face.querySelector('b'), Math.round(part * 100))
    } else face.replaceChildren()
  }
  if (state === now.state || first) {
    now.state = state
    if (!answer || first) show()
    return
  }
  now.state = state
  if (!motionAllowed(el)) return show()
  face.animate([{scale:'1', opacity:1}, {scale:'.7', opacity:0}], {duration:140 * speed(el), easing:'ease-in'}).finished.then(() => {
    show()
    const {duration, easing} = springEase({stiffness:220, damping:23})
    face.animate([{scale:'.7', opacity:0}, {scale:'1', opacity:1}], {duration:duration * speed(el), easing})
  }, show)
}

/* ---------------------------------------------------------------- Table */

/** The number in a text like "$1,280" or "−3.5 %", or null. @param {string} text @param {string} [lang] */
export function readNumber(text, lang) {
  // 1,280 is a thousand in English and one with a fraction in Russian: the page's language decides.
  const group = new Intl.NumberFormat(lang).formatToParts(1234567).find(part => part.type === 'group')?.value ?? ','
  const n = Number(text.replaceAll(group, '').replace('\u2212', '-').replace(',', '.').replace(/[^\d.-]/g, '') || NaN)
  return Number.isNaN(n) ? null : n
}

/** `sort()` without a column repeats the current order, for rows that were added or changed.
 * @typedef {{sort:(column?:number, order?:'ascending'|'descending'|'none')=>void, put:(rows:HTMLTableRowElement[])=>void, picked:()=>HTMLTableRowElement[], pick:(rows:HTMLTableRowElement[])=>void, destroy:()=>void}} Table */
/** @type {WeakMap<Element, Table>} */
const tables = new WeakMap()
/** The handle of a mounted .ice-table. @param {Element} box */
export const tableOf = box => tables.get(box)

/** @param {HTMLElement} box .ice-table with a <table> inside. @returns {Table} */
function mountTable(box) {
  const doc = box.ownerDocument, events = new AbortController(), signal = events.signal
  const table = () => /** @type {HTMLTableElement} */ (box.querySelector('table'))
  const rows = () => [...table().tBodies[0].rows]
  const heads = () => /** @type {HTMLTableCellElement[]} */ ([...table().tHead?.rows[0]?.cells ?? []])
  // The order in which the rows came, to go back to it.
  const born = new WeakMap(), ids = new WeakMap()
  let serial = 0
  function note() {
    const all = rows(), plain = !heads().some(th => !['none', null].includes(th.getAttribute('aria-sort')))
    all.forEach((row, i) => {
      if (ids.has(row)) return
      ids.set(row, String(serial++))
      // A row put between two others belongs there in the first order too; into a sorted table it comes last.
      const before = plain && i ? born.get(all[i - 1]) : undefined, after = plain ? all.slice(i + 1).map(next => born.get(next)).find(place => place !== undefined) : undefined
      born.set(row, after === undefined ? serial : before === undefined ? after - 1 : (before + after) / 2)
    })
  }

  function prepare() {
    note()
    for (const th of heads()) {
      if (th.dataset.iceSort === undefined || th.querySelector('.ice-sort')) continue
      const button = Object.assign(doc.createElement('button'), {type:'button', className:'ice-sort'})
      const label = doc.createElement('span')
      label.append(...th.childNodes)
      button.append(label)
      button.insertAdjacentHTML('beforeend', icon('arrow-up'))
      th.append(button)
      if (!th.hasAttribute('aria-sort')) th.setAttribute('aria-sort', 'none')
    }
    sync(false)
  }

  /* Sorting */
  const lang = doc.documentElement.lang || undefined, collator = new Intl.Collator(lang, {numeric:true, sensitivity:'base'})
  function read(row, column, type) {
    const cell = row.cells[column], text = cell?.dataset.value ?? cell?.textContent.trim() ?? ''
    if (!text) return null
    if (type === 'number') return readNumber(text, lang)
    if (type === 'date') { const n = Date.parse(text); return Number.isNaN(n) ? null : n }
    return text
  }
  const sorted = () => heads().findIndex(th => !['none', null].includes(th.getAttribute('aria-sort')))
  /** The rows in the order a column asks for; in the first one without a column. */
  function arrange(column, order) {
    const side = order === 'descending' ? -1 : 1, type = heads()[column]?.dataset.iceSort || 'text'
    const list = rows().map(row => ({row, value:column < 0 || order === 'none' ? born.get(row) : read(row, column, type)}))
    list.sort((a, b) => {
      // Empty cells stay at the end in both directions.
      if (a.value === null || b.value === null) return Number(a.value === null) - Number(b.value === null) || born.get(a.row) - born.get(b.row)
      const diff = typeof a.value === 'string' ? collator.compare(a.value, b.value) : a.value - b.value
      return diff * side || born.get(a.row) - born.get(b.row)
    })
    return list.map(({row}) => row)
  }
  const move = update => moveList(table().tBodies[0], ':scope > tr', row => ids.get(row), update)
  /** New rows, or removed ones that come back, each at its place in the current order. */
  function put(list) {
    move(() => {
      const body = table().tBodies[0], column = sorted()
      body.append(...list)
      note()
      body.append(...arrange(column, heads()[column]?.getAttribute('aria-sort')))
    })
  }
  function sort(column, order) {
    const all = heads()
    if (column === undefined) {
      column = sorted()
      if (column < 0) return
      order = /** @type {any} */ (all[column].getAttribute('aria-sort'))
    }
    const th = all[column], type = th.dataset.iceSort || 'text', now = th.getAttribute('aria-sort')
    // Words start from A, numbers and dates from the largest; the third press brings the first order back.
    const steps = type === 'text' ? ['ascending', 'descending', 'none'] : ['descending', 'ascending', 'none']
    order ??= /** @type {any} */ (steps[(steps.indexOf(now ?? 'none') + 1) % 3])
    for (const other of all) if (other !== th && other.hasAttribute('aria-sort')) other.setAttribute('aria-sort', 'none')
    th.setAttribute('aria-sort', order)
    const mark = /** @type {HTMLElement|null} */ (th.querySelector('.ice-sort [data-ice-icon]'))
    if (mark && order !== 'none') mark.dataset.iceIcon = order === 'ascending' ? 'arrow-up' : 'arrow-down'
    if (!box.dispatchEvent(new CustomEvent('ice-sort', {bubbles:true, cancelable:true, detail:{key:th.dataset.key ?? String(column), order}}))) return
    note()
    const list = arrange(column, order)
    move(() => table().tBodies[0].append(...list))
  }

  /* Choosing rows */
  const check = row => /** @type {HTMLElement|null} */ (row.querySelector('.ice-pick [role=checkbox]'))
  const isOn = row => check(row)?.getAttribute('aria-checked') === 'true'
  // Rows hidden by a search cannot be chosen: an action must not touch what nobody sees.
  const free = row => !row.hidden && check(row) && !check(row).matches(':disabled, [aria-disabled=true]')
  const picked = () => rows().filter(row => !row.hidden && isOn(row))
  let last = null, shift = false
  function sync(tell = true) {
    const all = rows().filter(free), on = picked(), head = /** @type {HTMLElement|null} */ (box.querySelector('thead .ice-pick [role=checkbox]')), bar = /** @type {HTMLElement|null} */ (box.querySelector('.ice-picked'))
    for (const row of rows()) row.toggleAttribute('data-picked', isOn(row))
    head?.setAttribute('aria-checked', !on.length ? 'false' : on.length >= all.length ? 'true' : 'mixed')
    if (bar) {
      const number = /** @type {HTMLElement|null} */ (bar.querySelector('[data-ice-number]'))
      // While it leaves it keeps the last number instead of showing 0.
      if (number && on.length) number.dataset.iceNumber = String(on.length)
      if (bar.hidden === !!on.length || (bar.dataset.leaving !== undefined && on.length)) toggle(bar, !!on.length)
    }
    if (tell) box.dispatchEvent(new CustomEvent('ice-select', {bubbles:true, detail:{rows:on}}))
  }
  function toggle(bar, open) {
    const from = bar.hidden ? 0 : undefined
    bar.hidden = false
    bar.toggleAttribute('data-leaving', !open)
    springTo(bar, open ? 1 : 0, p => ({opacity:Math.min(1, Math.max(0, p)), translate:`0 ${((1 - p) * -8).toFixed(2)}px`}),
      {stiffness:260, damping:24, rest:.01, from, slot:'picked', done() { if (!open) { bar.hidden = true; bar.removeAttribute('data-leaving') } }})
  }
  const set = (row, on) => { if (free(row)) check(row).setAttribute('aria-checked', String(on)) }
  function pick(list) {
    for (const row of rows()) set(row, list.includes(row))
    sync()
  }

  box.addEventListener('click', event => {
    shift = event.shiftKey
    const button = event.target.closest('.ice-sort')
    if (button) sort(heads().indexOf(button.closest('th')))
    else if (event.target.closest('[data-ice-unpick]')) pick([])
  }, {signal, capture:true})
  box.addEventListener('ice-change', event => {
    const target = /** @type {HTMLElement} */ (event.target)
    if (!target.closest('.ice-pick')) return
    const on = event.detail.checked
    if (target.closest('thead')) for (const row of rows()) set(row, on)
    else {
      const all = rows(), row = /** @type {HTMLTableRowElement} */ (target.closest('tr')), at = all.indexOf(row), from = all.indexOf(last)
      if (shift && from >= 0) for (const between of all.slice(Math.min(at, from), Math.max(at, from) + 1)) set(between, on)
      last = row
    }
    sync()
  }, {signal})
  box.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || !picked().length) return
    event.preventDefault()
    pick([])
  }, {signal})
  // The rows belong to the page: when it adds or removes some, the count follows.
  const observer = new doc.defaultView.MutationObserver(() => { note(); sync(false) })
  observer.observe(table().tBodies[0], {childList:true, subtree:true, attributes:true, attributeFilter:['hidden']})

  prepare()
  return {sort, put, picked, pick, destroy() { events.abort(); observer.disconnect() }}
}

/** Mounted by mountIce. @param {HTMLElement} root */
export function mountData(root) {
  /** @type {Set<Element>} */
  const boxes = new Set()
  function scan() {
    // A bar that came with its filled part is drawn by the page (--ice-at) and stays as it is.
    for (const el of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('.ice-progress:not(:where(:not([data-ice-value], [data-ice-unknown])):has(> .ice-progress-now)), .ice-ring'))) if (!meters.has(el)) meter(el)
    for (const box of boxes) if (!root.contains(box)) { tables.get(box)?.destroy(); tables.delete(box); boxes.delete(box) }
    for (const box of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('.ice-table'))) {
      if (tables.has(box) || !box.querySelector('table')?.tBodies[0]) continue
      tables.set(box, mountTable(box))
      boxes.add(box)
    }
  }
  const observer = new MutationObserver(records => { for (const el of new Set(records.map(({target}) => /** @type {HTMLElement} */ (target)))) if (meters.has(el)) meter(el) })
  observer.observe(root, {subtree:true, attributes:true, attributeFilter:['data-ice-value', 'data-ice-max', 'data-ice-state']})
  scan()
  return Object.assign(() => {
    observer.disconnect()
    for (const box of boxes) { tables.get(box)?.destroy(); tables.delete(box) }
  }, {scan})
}
