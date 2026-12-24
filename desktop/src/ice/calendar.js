// A calendar over native date inputs. The inputs stay: value, name, min, max, form and events work as usual, only the
// calendar and the text are ours. One input is a date, two are a period. Behaviour follows the date grid of the
// ARIA Authoring Practices; choosing a period with a preview is the way of React DayPicker. See CATALOG.md.
import { mountHighlight } from './highlight.js'
import { easeHeight } from './live.js'
import { enter, mountPopover, wholeField } from './presets.js'
import { words } from './words.js'

/* A day is its ISO text, 2026-12-24: it sorts as text and knows nothing about time zones. */
const iso = date => date.toISOString().slice(0, 10)
const day = (year, month, date) => iso(new Date(Date.UTC(year, month, date)))
const split = text => text.split('-').map(Number)
const shift = (text, days) => { const [y, m, d] = split(text); return day(y, m - 1, d + days) }
/** The same date of another month, or its last day. */
const turn = (text, months) => { const [y, m, d] = split(text); return day(y, m - 1 + months, Math.min(d, new Date(Date.UTC(y, m + months, 0)).getUTCDate())) }
const start = text => text.slice(0, 8) + '01'
const now = () => { const d = new Date(); return day(d.getFullYear(), d.getMonth(), d.getDate()) }

/** Monday is 1, Sunday is 7. */
function firstDay(lang) {
  const locale = /** @type {any} */ (new Intl.Locale(lang)), info = locale.getWeekInfo?.() ?? locale.weekInfo
  return info?.firstDay ?? (/^(en|ja|ko|he|pt|zh|hi)(-(US|CA|AU|BR|IL|JP|KR|TW|IN))?$/.test(lang) ? 7 : 1)
}

/** @type {WeakMap<Element, () => void>} */
const redraw = new WeakMap()
/** Past the setter of the element itself, so React hears the change. */
const put = (input, value) => Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')?.set?.call(input, value)

/** Set a date or a period from code: setDate(field, '2026-12-24'), setDate(field, ['2026-12-01', '2026-12-24']). '' clears it.
 * @param {HTMLElement} field Marked data-ice-date. @param {string|string[]} value */
export function setDate(field, value) {
  const inputs = field.querySelectorAll('input[type=date]'), values = Array.isArray(value) ? value : [...inputs].map(() => value)
  inputs.forEach((input, i) => put(input, values[i] ?? ''))
  redraw.get(field)?.()
}

/** @param {HTMLElement} field Around one or two <input type="date">, marked data-ice-date. Not an .ice-field: the calendar stays open in place. */
export function mountDate(field) {
  const doc = field.ownerDocument, events = new AbortController(), {signal} = events
  const inputs = /** @type {HTMLInputElement[]} */ ([...field.querySelectorAll('input[type=date]')])
  if (!inputs.length) return {destroy() {}}
  const period = inputs.length > 1, inline = !field.matches('.ice-field'), say = words(field)
  const lang = /** @type {HTMLElement|null} */ (field.closest('[lang]'))?.lang || 'en', first = firstDay(lang)
  const format = options => new Intl.DateTimeFormat(lang, {timeZone:'UTC', ...options}), at = text => new Date(text + 'T00:00:00Z')
  const short = format({day:'numeric', month:'short', year:'numeric'}), long = format({weekday:'long', day:'numeric', month:'long', year:'numeric'})
  // Russian ends a year with a letter that a field does not need.
  const trim = text => text.replace(/\s*г\.$/, '')
  const label = inputs[0].getAttribute('aria-label') || field.closest('.ice-label')?.querySelector('span')?.textContent.trim() || (period ? say.choosePeriod : say.chooseDate)

  const panel = doc.createElement('div')
  panel.className = 'ice-calendar'
  panel.setAttribute('role', inline ? 'group' : 'dialog')
  panel.setAttribute('aria-label', label)
  // A calendar opens anywhere on the page. A <header> or a <footer> here would be read out as those of the whole page.
  panel.innerHTML = `<div data-top><button type="button" class="ice-quiet ice-square" data-step="-1"><i data-ice-icon="chevron-left"></i></button>
    <button type="button" class="ice-quiet" data-title aria-live="polite"></button><button type="button" class="ice-quiet ice-square" data-step="1"><i data-ice-icon="chevron-right"></i></button></div>
    <div class="ice-days"><div></div></div><div data-end></div>`
  const title = /** @type {HTMLElement} */ (panel.querySelector('[data-title]')), box = /** @type {HTMLElement} */ (panel.querySelector('.ice-days')), sheet = /** @type {HTMLElement} */ (box.firstElementChild), foot = /** @type {HTMLElement} */ (panel.querySelector('[data-end]'))

  let mode = 'days', aim = now(), draft = '', over = ''
  const values = () => inputs.map(input => input.value)
  const min = () => inputs[0].min, max = () => inputs.at(-1).max
  const closed = text => Boolean((min() && text < min()) || (max() && text > max()))
  const clamp = text => min() && text < min() ? min() : max() && text > max() ? max() : text

  /** What is chosen, or being chosen: the days in between and the ends. */
  function span() {
    if (!period) return [values()[0], values()[0]]
    if (!draft) return values()
    const other = over || draft
    return draft < other ? [draft, other] : [other, draft]
  }
  function paint() {
    const [from, to] = span()
    for (const button of /** @type {NodeListOf<HTMLElement>} */ (sheet.querySelectorAll('[data-day]'))) {
      const text = button.dataset.day, cell = button.parentElement, on = text === from || text === to
      cell.setAttribute('aria-selected', String(on || Boolean(from && to && text > from && text < to)))
      button.toggleAttribute('data-on', on)
      if (!period) continue
      cell.toggleAttribute('data-in', Boolean(from && to && from !== to && text >= from && text <= to))
      cell.toggleAttribute('data-from', text === from)
      cell.toggleAttribute('data-to', text === to)
    }
    panel.toggleAttribute('data-draft', Boolean(draft))
    marker?.sync()
  }
  const reach = () => { for (const button of /** @type {NodeListOf<HTMLElement>} */ (sheet.querySelectorAll('[data-day], [data-month]'))) button.tabIndex = (button.dataset.day ?? button.dataset.month) === (mode === 'days' ? aim : start(aim)) ? 0 : -1 }
  function days() {
    const month = start(aim), [y, m] = split(month), lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() - first + 7) % 7, length = new Date(Date.UTC(y, m, 0)).getUTCDate()
    const begin = shift(month, -lead), rows = Math.ceil((lead + length) / 7), today = now(), names = format({weekday:'short'}), full = format({weekday:'long'}), cell = text => {
      const out = text.slice(0, 7) !== month.slice(0, 7)
      return `<td role="gridcell"${out ? ' data-out' : ''}><button type="button" data-day="${text}" aria-label="${trim(long.format(at(text)))}"${text === today ? ' aria-current="date"' : ''}${closed(text) ? ' aria-disabled="true"' : ''}>${split(text)[2]}</button></td>`
    }
    title.textContent = trim(format({month:'long', year:'numeric'}).format(at(month))).replace(/^./, c => c.toUpperCase())
    sheet.innerHTML = `<table role="grid" aria-label="${title.textContent}"><thead><tr>${[...Array(7).keys()].map(i => { const d = at(shift(begin, i)); return `<th scope="col" abbr="${full.format(d)}">${names.format(d)}</th>` }).join('')}</tr></thead>
      <tbody>${[...Array(rows).keys()].map(row => `<tr>${[...Array(7).keys()].map(i => cell(shift(begin, row * 7 + i))).join('')}</tr>`).join('')}</tbody></table>`
    paint()
  }
  function months() {
    const [y] = split(aim), name = format({month:'short'}), full = format({month:'long', year:'numeric'}), current = now().slice(0, 7), chosen = values().map(text => text.slice(0, 7))
    title.textContent = String(y)
    sheet.innerHTML = `<div class="ice-months" role="group" aria-label="${y}">${[...Array(12).keys()].map(i => { const text = day(y, i, 1), shut = closed(day(y, i + 1, 0)) && closed(text); return `<button type="button" data-month="${text}" aria-label="${trim(full.format(at(text)))}"${chosen.includes(text.slice(0, 7)) ? ' data-on' : ''}${text.slice(0, 7) === current ? ' aria-current="date"' : ''}${shut ? ' aria-disabled="true"' : ''}>${name.format(at(text)).replace('.', '')}</button>` }).join('')}</div>`
    marker?.sync()
  }
  function draw() {
    mode === 'days' ? days() : months()
    const steps = panel.querySelectorAll('[data-step]')
    steps[0].setAttribute('aria-label', mode === 'days' ? say.previousMonth : say.previousYear)
    steps[1].setAttribute('aria-label', mode === 'days' ? say.nextMonth : say.nextYear)
    title.setAttribute('aria-expanded', String(mode === 'months'))
    reach()
  }
  /** Another month comes from the side the time goes to; months and days grow out of each other. */
  function change(update, from) {
    const focused = sheet.contains(doc.activeElement)
    marker?.sync(false)
    easeHeight(box, () => { update(); draw() })
    if (focused) focus()
    enter(sheet, from ? {frames:[{opacity:0, translate:from * 28 + 'px 0'}, {opacity:1, translate:'0 0'}], spring:{stiffness:200, damping:24}} : {frames:[{opacity:0, scale:mode === 'days' ? '1.06' : '.94'}, {opacity:1, scale:'1'}], spring:{stiffness:200, damping:22}})
  }
  const focus = () => /** @type {HTMLElement|null} */ (sheet.querySelector('[tabindex="0"]'))?.focus({preventScroll:true})
  function go(text) {
    const old = aim
    text = clamp(text)
    if (mode === 'days' ? text.slice(0, 7) !== old.slice(0, 7) : text.slice(0, 4) !== old.slice(0, 4)) change(() => { aim = text }, text > old ? 1 : -1)
    else { aim = text; reach() }
  }
  const step = by => go(mode === 'days' ? turn(aim, by) : turn(aim, by * 12))

  // One date: its mark glides from day to day like in every list of the kit. A period paints its days instead.
  const glide = period ? null : mountHighlight(sheet, {mode:'value', items:'[data-day], [data-month]', selected:'[data-on]', spring:{stiffness:350, damping:35}})
  const marker = glide && {sync(on = true) { if (!on) sheet.querySelector('[data-on]')?.removeAttribute('data-on'); glide.sync() }}

  function commit(next) {
    draft = over = ''
    const before = values()
    next.forEach((value, i) => put(inputs[i], value))
    paint()
    show()
    inputs.forEach((input, i) => { if (before[i] !== next[i]) for (const type of ['input', 'change']) input.dispatchEvent(new Event(type, {bubbles:true})) })
    field.dispatchEvent(new CustomEvent('ice-change', {bubbles:true, detail:period ? {from:next[0], to:next[1]} : {value:next[0]}}))
  }
  function choose(text) {
    if (closed(text)) return
    go(text)
    if (!period) { commit([text]); return popover?.close({focus:true}) }
    if (!draft) { draft = text; over = ''; return paint() }
    commit(draft < text ? [draft, text] : [text, draft])
    popover?.close({focus:true})
  }

  /* Quick choices of a period: a number of last days, today, month. */
  const quick = period ? (field.dataset.iceQuick ?? '').split(/\s+/).filter(Boolean) : []
  function fast(token) {
    const today = now()
    if (token === 'today') return [today, today]
    if (token === 'month') return [start(today), shift(turn(start(today), 1), -1)]
    return [shift(today, 1 - Number(token)), today]
  }
  const named = token => token === 'today' ? say.today : token === 'month' ? say.thisMonth : new Intl.NumberFormat(lang, {style:'unit', unit:'day', unitDisplay:'long'}).format(Number(token))
  foot.innerHTML = (quick.length ? quick : period ? [] : ['today']).map(token => `<button type="button" class="ice-quiet" data-quick="${token}">${named(token)}</button>`).join('') + `<button type="button" class="ice-quiet ice-push" data-clear>${say.clear}</button>`

  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'ice-date'
  /** The words in the field, and what may be pressed now. */
  function show() {
    const [from, to] = values(), full = inputs.every(input => input.value)
    const text = !full ? field.dataset.iceDate || (period ? say.choosePeriod : say.chooseDate) : trim(period && from !== to ? short.formatRange(at(from), at(to)) : short.format(at(from)))
    button.textContent = text
    button.toggleAttribute('data-empty', !full)
    button.setAttribute('aria-label', full ? `${label}: ${text}` : label)
    button.disabled = inputs.some(input => input.disabled)
    const clear = /** @type {HTMLElement} */ (foot.querySelector('[data-clear]'))
    clear.hidden = !inputs.some(input => input.value) || inputs.some(input => input.required)
    for (const el of /** @type {NodeListOf<HTMLElement>} */ (foot.querySelectorAll('[data-quick]'))) { const [a, b] = fast(el.dataset.quick); el.hidden = closed(a) || closed(b) }
    foot.hidden = ![...foot.children].some(el => !/** @type {HTMLElement} */ (el).hidden)
  }
  function open() {
    mode = 'days'
    draft = over = ''
    aim = clamp(values().find(Boolean) || now())
    show()
    draw()
  }

  for (const input of inputs) {
    input.classList.add('ice-date-input')
    input.tabIndex = -1
    // A label and a failed check of the form lead to the input: the button takes over.
    input.addEventListener('focus', () => inline ? focus() : button.focus(), {signal})
    for (const type of ['input', 'change']) input.addEventListener(type, () => { show(); if (inline || popover?.isOpen) paint() }, {signal})
    input.addEventListener('click', event => event.preventDefault(), {signal})
  }
  inputs[0].form?.addEventListener('reset', () => setTimeout(open), {signal})
  const watch = new MutationObserver(show)
  for (const input of inputs) watch.observe(input, {attributes:true, attributeFilter:['disabled', 'required', 'min', 'max', 'value']})

  /** @type {ReturnType<typeof mountPopover>|null} */
  let popover = null
  if (inline) field.append(panel)
  else {
    inputs[0].before(button)
    field.setAttribute('data-ice-anchor', '')
    field.after(panel)
    button.setAttribute('aria-haspopup', 'dialog')
    const area = wholeField(button, field, [...button.labels, ...inputs.flatMap(input => [...input.labels])], () => { button.focus({preventScroll:true}); popover.toggle() }, signal)
    popover = mountPopover(button, panel, {area, placement:/** @type {any} */ (field.dataset.icePlacement) || 'bottom-start', onOpen() { open(); queueMicrotask(focus) }})
    button.addEventListener('keydown', event => { if (event.key === 'ArrowDown') { event.preventDefault(); popover.open() } }, {signal})
  }

  panel.addEventListener('click', event => {
    const target = /** @type {HTMLElement} */ (event.target).closest('button')
    if (!target || target.getAttribute('aria-disabled') === 'true') return
    if (target.dataset.day) choose(target.dataset.day)
    else if (target.dataset.month) change(() => { mode = 'days'; aim = clamp(target.dataset.month) }, 0)
    else if (target.dataset.step) step(Number(target.dataset.step))
    else if (target.hasAttribute('data-title')) change(() => { mode = mode === 'days' ? 'months' : 'days' }, 0)
    else if (target.hasAttribute('data-clear')) { commit(inputs.map(() => '')); popover?.close({focus:true}) }
    else if (target.dataset.quick) {
      const next = fast(target.dataset.quick)
      if (mode !== 'days') change(() => { mode = 'days'; aim = next.at(-1) }, 0)
      go(next.at(-1))
      commit(period ? next : [next[0]])
      popover?.close({focus:true})
    }
  }, {signal})
  // The days between the first end and the pointer light up before the second press.
  panel.addEventListener('pointerover', event => {
    const target = /** @type {HTMLElement} */ (event.target).closest?.('[data-day]')
    if (draft && target && /** @type {HTMLElement} */ (target).dataset.day !== over) { over = /** @type {HTMLElement} */ (target).dataset.day; paint() }
  }, {signal, passive:true})
  sheet.addEventListener('keydown', event => {
    const across = mode === 'days' ? {ArrowLeft:-1, ArrowRight:1, ArrowUp:-7, ArrowDown:7}[event.key] : {ArrowLeft:-1, ArrowRight:1, ArrowUp:-3, ArrowDown:3}[event.key]
    const week = (new Date(at(aim)).getUTCDay() - first + 7) % 7, page = {PageUp:-1, PageDown:1}[event.key]
    let next = ''
    if (across) next = mode === 'days' ? shift(aim, across) : turn(aim, across)
    else if (page) next = turn(aim, page * (event.shiftKey || mode === 'months' ? 12 : 1))
    else if (mode === 'days' && event.key === 'Home') next = shift(aim, -week)
    else if (mode === 'days' && event.key === 'End') next = shift(aim, 6 - week)
    if (!next) return
    event.preventDefault()
    go(next)
    focus()
    if (draft) { over = aim; paint() }
  }, {signal})

  open()
  redraw.set(field, () => { inline ? open() : show() })
  return {destroy() {
    events.abort()
    watch.disconnect()
    glide?.destroy()
    popover?.destroy()
    panel.remove()
    button.remove()
    field.removeAttribute('data-ice-anchor')
    redraw.delete(field)
    for (const input of inputs) { input.classList.remove('ice-date-input'); input.removeAttribute('tabindex') }
  }}
}
