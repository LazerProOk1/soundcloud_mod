// Small reactions for any control: tooltips that travel, a pull towards the pointer, a ripple, rolling digits,
// a beam around a busy box, copying. Ported from Animate UI (MIT, 38b91776) and Magic UI (MIT, 1b6ac353): SOURCES.md.
import { words } from './words.js'
import { motionAllowed, speed, springTo, springStop, follow } from './spring.js'
import { busy } from './button.js'

export const liveMotion = {
  /** Animate UI Tooltip. The original waits 700 ms and leaves after 300. */
  tip:{stiffness:300, damping:35, wait:500, leave:120, travel:300, shift:15},
  /** Animate UI Magnetic. The original pulls with strength .5. */
  magnetic:{stiffness:100, damping:10, mass:.5, strength:.25, range:120},
  /** Animate UI Sliding Number. */
  digit:{stiffness:200, damping:20, mass:.4},
  /** Animate UI Ripple Button: a 20 px dot grows ten times while it fades. */
  ripple:{size:20, scale:10, duration:600}
}

/* ---------------------------------------------------------------- Tooltip */

let serial = 0
/** One tooltip for the whole root. Moving along a toolbar it glides from button to button instead of blinking. */
function mountTips(root, signal) {
  const doc = root.ownerDocument, view = doc.defaultView, {wait, leave, travel, shift, ...spring} = liveMotion.tip
  const tip = doc.createElement('div'), text = doc.createElement('span')
  tip.className = 'ice-tip'
  tip.id = 'ice-tip-' + ++serial
  tip.setAttribute('role', 'tooltip')
  tip.hidden = true
  // The top layer keeps it above dialogs and outside every clipped or blurred ancestor.
  if ('popover' in tip) tip.popover = 'manual'
  tip.append(text)
  /** @type {HTMLElement|null} */
  let current = null
  let timer = 0, closed = 0, side = 'top'
  const box = follow(root, {x:0, y:0, w:0, h:0, on:0}, ({x, y, w, h, on}) => {
    const away = (1 - on) * shift * (side === 'top' ? 1 : -1)
    tip.style.width = w.toFixed(1) + 'px'
    tip.style.height = h.toFixed(1) + 'px'
    tip.style.translate = `${x.toFixed(1)}px ${(y + away).toFixed(1)}px`
    tip.style.scale = String(Math.max(0, .5 + on * .5))
    tip.style.opacity = String(Math.min(1, Math.max(0, on * 1.4)))
  }, spring)
  const raise = open => { if (tip.popover && tip.isConnected && tip.matches(':popover-open') !== open) open ? tip.showPopover() : tip.hidePopover() }
  function drop() {
    raise(false)
    tip.hidden = true
  }
  function show(el) {
    view.clearTimeout(timer)
    const moving = current !== null
    if (current && current !== el) forget()
    current = el
    const parent = el.closest('[data-tone]') ?? root
    if (tip.parentElement !== parent) { raise(false); parent.append(tip) }
    const words = el.dataset.iceTip || el.getAttribute('aria-label') || ''
    text.replaceChildren(words)
    if (el.dataset.iceKey) text.append(Object.assign(doc.createElement('kbd'), {textContent:el.dataset.iceKey}))
    tip.hidden = false
    raise(true)
    if (words !== el.getAttribute('aria-label')) el.setAttribute('aria-describedby', tip.id)
    const at = el.getBoundingClientRect(), w = text.offsetWidth, h = text.offsetHeight, gap = 8
    side = el.dataset.iceTipSide === 'bottom' ? 'bottom' : 'top'
    if (side === 'top' && at.top - h - gap < 4) side = 'bottom'
    else if (side === 'bottom' && at.bottom + h + gap > view.innerHeight - 4) side = 'top'
    const x = Math.max(6, Math.min(view.innerWidth - w - 6, at.left + (at.width - w) / 2)), y = side === 'top' ? at.top - h - gap : at.bottom + gap
    tip.style.transformOrigin = `${at.left + at.width / 2 - x}px ${side === 'top' ? '100%' : '0'}`
    if (!moving) box.to({x, y, w, h}, {instant:true})
    else if (motionAllowed(root)) text.animate([{opacity:0}, {opacity:1}], {duration:160 * speed(root)})
    box.to({x, y, w, h, on:1})
  }
  function forget() {
    if (current?.getAttribute('aria-describedby') === tip.id) current.removeAttribute('aria-describedby')
  }
  function hide() {
    view.clearTimeout(timer)
    if (!current) return
    forget()
    current = null
    closed = Date.now()
    box.to({on:0}, {rest:() => { if (!current) drop() }})
  }
  const named = event => /** @type {HTMLElement|null} */ (event.target.closest?.('[data-ice-tip]'))
  root.addEventListener('pointerover', event => {
    if (event.pointerType === 'touch') return
    const el = named(event)
    if (!el) {
      if (current) { view.clearTimeout(timer); timer = view.setTimeout(hide, leave) }
      return
    }
    if (el === current) return view.clearTimeout(timer)
    if (el.contains(event.relatedTarget)) return
    view.clearTimeout(timer)
    timer = view.setTimeout(() => show(el), current ? 0 : Date.now() - closed < travel ? 0 : wait)
  }, {signal, passive:true})
  root.addEventListener('pointerout', event => {
    const el = named(event)
    if (!el || el.contains(event.relatedTarget)) return
    view.clearTimeout(timer)
    timer = view.setTimeout(hide, leave)
  }, {signal, passive:true})
  root.addEventListener('focusin', event => { const el = named(event); if (el && event.target.matches(':focus-visible')) show(el) }, {signal})
  root.addEventListener('focusout', hide, {signal})
  root.addEventListener('pointerdown', hide, {signal, passive:true, capture:true})
  doc.addEventListener('keydown', event => { if (event.key === 'Escape') hide() }, {signal, capture:true})
  doc.addEventListener('scroll', hide, {signal, passive:true, capture:true})
  signal.addEventListener('abort', () => { view.clearTimeout(timer); box.stop(); forget(); tip.remove() })
}

/* ---------------------------------------------------------------- Magnetic */

/** A control leans towards a near pointer and springs back. @param {HTMLElement} el */
export function mountMagnetic(el, {strength = Number(el.dataset.iceMagnetic) || liveMotion.magnetic.strength, range = liveMotion.magnetic.range} = {}) {
  const doc = el.ownerDocument, events = new AbortController(), options = {signal:events.signal, passive:true}
  const pull = follow(el, {x:0, y:0}, ({x, y}) => { el.style.translate = x || y ? `${x.toFixed(2)}px ${y.toFixed(2)}px` : '' }, liveMotion.magnetic)
  let away = true
  doc.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || !motionAllowed(el)) return
    const box = el.getBoundingClientRect(), now = pull.values()
    const dx = event.clientX - (box.left + box.width / 2 - now.x), dy = event.clientY - (box.top + box.height / 2 - now.y), far = Math.hypot(dx, dy)
    if (far > range && away) return
    away = far > range
    const force = away ? 0 : (1 - far / range) * strength
    pull.to({x:dx * force, y:dy * force})
  }, options)
  doc.documentElement.addEventListener('pointerleave', () => { away = true; pull.to({x:0, y:0}) }, options)
  return {destroy() { events.abort(); pull.stop(); el.style.translate = '' }}
}

/* ---------------------------------------------------------------- Ripple */

function ripple(button, x, y) {
  if (!motionAllowed(button)) return
  const doc = button.ownerDocument, {size, scale, duration} = liveMotion.ripple
  let layer = button.querySelector(':scope > .ice-ripples')
  if (!layer) button.append(layer = Object.assign(doc.createElement('span'), {className:'ice-ripples ice-layer'}))
  layer.setAttribute('aria-hidden', 'true')
  const dot = doc.createElement('span')
  dot.style.cssText = `left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px`
  layer.append(dot)
  // A wide button needs a bigger circle than the original's 200 px.
  const reach = Math.max(scale, 2 * Math.max(x, button.offsetWidth - x) / size)
  dot.animate([{scale:'0', opacity:.5}, {scale:String(reach), opacity:0}], {duration:duration * speed(button), easing:'ease-out'}).finished.then(() => dot.remove(), () => dot.remove())
}

/* ---------------------------------------------------------------- Burst */

/** Dots fly out of a control: a like, a saved track. Animate UI Particles: 6 dots, 30 px, .8 s, one after another. */
export function burst(el, {count = 10, radius = 26, duration = 800, hold = 12} = {}) {
  if (!motionAllowed(el)) return
  const doc = el.ownerDocument, icon = el.querySelector('[data-ice-icon]') ?? el, box = el.getBoundingClientRect(), at = icon.getBoundingClientRect()
  const layer = Object.assign(doc.createElement('span'), {className:'ice-burst ice-layer'})
  layer.setAttribute('aria-hidden', 'true')
  layer.style.cssText = `left:${at.left + at.width / 2 - box.left}px;top:${at.top + at.height / 2 - box.top}px`
  const last = Array.from({length:count}, (_, i) => {
    const dot = doc.createElement('i'), angle = i * 2 * Math.PI / count, far = radius * (i % 2 ? .72 : 1)
    layer.append(dot)
    return dot.animate([{translate:'0 0', scale:'0', opacity:0}, {scale:'1', opacity:1, offset:.35}, {translate:`${Math.cos(angle) * far}px ${Math.sin(angle) * far}px`, scale:'0', opacity:0}],
      {duration:duration * speed(el), delay:i * hold * speed(el), easing:'cubic-bezier(.16, .8, .3, 1)', fill:'both'})
  }).at(-1)
  el.append(layer)
  last?.finished.then(() => layer.remove(), () => layer.remove())
}

/* ---------------------------------------------------------------- Rolling digits */

/** @type {WeakMap<HTMLElement, {value:number, columns:Map<number, {el:HTMLElement, roll:ReturnType<typeof follow>}>}>} */
const rolls = new WeakMap()
/** A column takes its new width gently, so the digits after it do not jump. @param {HTMLElement} column @param {number} from */
function widen(column, from) {
  if (!column.isConnected || !motionAllowed(column)) return
  for (const animation of column.getAnimations()) if (animation.id === 'ice-width') animation.cancel()
  const to = column.getBoundingClientRect().width
  if (Math.abs(to - from) < .1) return
  // Measured on the screen, set on the element: a scaled parent must not scale it twice.
  const scale = column.offsetWidth ? to / column.offsetWidth : 1
  column.animate([{width:from / scale + 'px', ...(!from && {opacity:0})}, {width:to / scale + 'px', ...(!from && {opacity:1})}], {id:'ice-width', duration:220 * speed(column), easing:'ease-out'})
}

/** Show a number whose changed digits roll into place. @param {HTMLElement} el @param {number} value @param {Intl.NumberFormatOptions} [format] */
export function rollTo(el, value, format) {
  const doc = el.ownerDocument
  let state = rolls.get(el)
  if (!state || !el.querySelector('.ice-digits')) {
    el.innerHTML = '<span class="ice-sr"></span><span class="ice-digits" aria-hidden="true"></span>'
    rolls.set(el, state = {value, columns:new Map()})
  } else if (state.value === value) return
  const first = !state.columns.size, text = value.toLocaleString(doc.documentElement.lang || undefined, format), row = el.lastElementChild
  state.value = value
  el.firstElementChild.textContent = text
  // Places count from the right, so 99 → 100 keeps the units under the units.
  const old = state.columns, next = new Map()
  row.replaceChildren(...[...text].map((char, i) => {
    if (!/\d/.test(char)) return Object.assign(doc.createElement('span'), {textContent:char})
    const place = text.length - i, digit = Number(char), known = old.get(place)
    if (known) {
      next.set(place, known)
      known.show(digit)
      return known.el
    }
    const column = Object.assign(doc.createElement('span'), {className:'ice-digit'})
    // The hidden digit gives the column its width, so 1 does not take the place of 0.
    column.innerHTML = `<b>${digit}</b>` + Array.from({length:10}, (_, n) => `<i>${n}</i>`).join('')
    const holder = /** @type {HTMLElement} */ (column.firstElementChild), faces = /** @type {HTMLElement[]} */ ([...column.querySelectorAll('i')])
    const paint = ({n}) => faces.forEach((face, k) => {
      const off = ((k - n) % 10 + 15) % 10 - 5
      face.style.translate = `0 ${(off * 100).toFixed(1)}%`
      face.style.visibility = Math.abs(off) < 1 ? '' : 'hidden'
    })
    const roll = follow(el, {n:digit}, paint, {...liveMotion.digit, rest:.004})
    const show = digit => {
      const now = roll.values().n, turn = ((digit - now) % 10 + 15) % 10 - 5
      if (holder.textContent !== String(digit)) {
        const from = column.getBoundingClientRect().width
        holder.textContent = String(digit)
        widen(column, from)
      }
      roll.to({n:Math.round(now + turn)})
    }
    paint({n:digit})
    next.set(place, {el:column, roll, show})
    if (!first) queueMicrotask(() => widen(column, 0))
    return column
  }))
  for (const [place, {roll}] of old) if (!next.has(place)) roll.stop()
  state.columns = next
}

/* ---------------------------------------------------------------- Growing and shrinking panels */

/** Open or close a side panel (.ice-aside). It pushes the content next to it on Animate UI's Sheet spring. */
export function togglePanel(panel, open = panel.hidden) {
  if (open === !panel.hidden && panel.dataset.closing === undefined) return
  const last = panel.hidden
  panel.hidden = false
  const width = panel.offsetWidth
  if (open) delete panel.dataset.closing
  else panel.dataset.closing = ''
  springTo(panel, open ? 1 : 0, p => ({marginInlineEnd:-(1 - Math.min(p, 1)) * width + 'px', opacity:Math.min(1, Math.max(0, p * 1.6))}),
    {stiffness:150, damping:22, from:open && last ? 0 : undefined, rest:.004, slot:'panel', done() {
      if (!open) { panel.hidden = true; delete panel.dataset.closing }
    }})
}
/** Let a box take its new height on Animate UI's Auto Height spring. `update` changes the content. */
export function easeHeight(box, update) {
  const from = box.offsetHeight
  springStop(box, 'height')
  update()
  const to = box.offsetHeight
  if (from && to !== from) springTo(box, 1, p => ({height:from + (to - from) * p + 'px'}), {stiffness:300, damping:30, from:0, rest:.004, slot:'height'})
}

/* ---------------------------------------------------------------- Mount */

/** @typedef {string | (() => string | Promise<string>)} CopySource */
/** @type {WeakMap<Element, CopySource>} */
const sources = new WeakMap()
/**
 * What a copy button copies when it is not what the page shows: the whole key behind “sk-••••4f2a”. A function is asked at
 * the press and may return a promise, so a secret does not have to be in the page. `null` brings the usual text back.
 * @param {Element} el A button with data-ice-copy, or a whole .ice-source. @param {CopySource|null} source
 */
export function setCopy(el, source) {
  if (source === null) sources.delete(el)
  else sources.set(el, source)
}
/** The text of a press, and its way to the clipboard. @returns {{text:string|Promise<string>, write:Promise<void>}} */
function clip(button) {
  const doc = button.ownerDocument, view = doc.defaultView, attribute = button.dataset.iceCopy
  // Of a source only the button of the kit: one of yours next to it may copy the name of the file.
  const own = sources.get(button) ?? (button.matches('.ice-source-copy') ? sources.get(button.closest('.ice-source')) : undefined)
  const target = own === undefined && /^#[\w-]+$/.test(attribute) ? doc.querySelector(attribute) : null
  const text = own === undefined ? target ? /** @type {any} */ (target).value ?? target.textContent : attribute : typeof own === 'function' ? own() : own
  if (typeof text === 'string') return {text, write:view.navigator.clipboard.writeText(text)}
  // Safari lets a page write only during the press: it takes the promise itself. Others may wait for the text.
  const later = view.ClipboardItem?.supports?.('text/plain') || /Apple/.test(view.navigator.vendor)
  return {text, write:later ? view.navigator.clipboard.write([new view.ClipboardItem({'text/plain':text.then(words => new view.Blob([words], {type:'text/plain'}))})]) : text.then(words => view.navigator.clipboard.writeText(words))}
}
/** Copy icons that show their tick now, and when it goes. A second press in that time finds the same icon. @type {WeakMap<HTMLElement, number>} */
const ticks = new WeakMap()
/** Copy text; the copy icon turns into a tick, a button without one shows the tick itself. */
async function copy(button) {
  let made
  // A source that throws at once is a copy that failed, like one whose promise did.
  try { made = clip(button) } catch (error) { made = {text:'', write:Promise.reject(error)} }
  const {text, write} = made
  const mark = [.../** @type {NodeListOf<HTMLElement>} */ (button.querySelectorAll('[data-ice-icon]'))].find(el => el.dataset.iceIcon === 'copy' || ticks.has(el))
  const said = async () => button.dispatchEvent(new CustomEvent('ice-copy', {bubbles:true, detail:{text:await text}}))
  if (!mark) write.then(said, () => {})
  if (!mark) return busy(button, write, {busy:words(button).copying, done:words(button).copied, error:words(button).notCopied}).catch(() => {})
  try {
    await write
    mark.dataset.iceIcon = 'check'
    clearTimeout(ticks.get(mark))
    ticks.set(mark, setTimeout(() => { ticks.delete(mark); mark.dataset.iceIcon = 'copy' }, 1600))
    await said()
  } catch {
    if (motionAllowed(button)) button.animate({translate:['0', '-4px', '4px', '-2px', '0']}, {duration:260, easing:'ease-out'})
  }
}

/** Mounted by mountIce. @param {HTMLElement} root */
export function mountLive(root) {
  const events = new AbortController(), signal = events.signal, doc = root.ownerDocument
  /** @type {Map<Element, {destroy:()=>void}>} */
  const mounted = new Map()
  mountTips(root, signal)
  const rippled = target => target.closest?.('.ice-button[data-main]:not(:disabled), [data-ice-ripple]:not(:disabled)')
  root.addEventListener('pointerdown', event => {
    const button = rippled(event.target)
    if (!button || event.button || button.dataset.iceState) return
    const box = button.getBoundingClientRect()
    ripple(button, event.clientX - box.left, event.clientY - box.top)
  }, {signal, passive:true})
  root.addEventListener('click', event => {
    const button = rippled(event.target)
    if (button && event.detail === 0 && !button.dataset.iceState) ripple(button, button.offsetWidth / 2, button.offsetHeight / 2)
    // The app changes aria-pressed in its own handler, so look a frame later; switching off is quiet.
    const spark = event.target.closest?.('[data-ice-burst]')
    if (spark) doc.defaultView.requestAnimationFrame(() => { if (spark.getAttribute('aria-pressed') !== 'false') burst(spark) })
    const source = event.target.closest?.('[data-ice-copy]:not(.ice-source)')
    if (source) copy(source)
  }, {signal})
  const number = el => { if (el.dataset.iceNumber !== '') rollTo(el, Number(el.dataset.iceNumber)) }
  function scan() {
    for (const [el, handle] of mounted) if (!root.contains(el)) { handle.destroy(); mounted.delete(el) }
    for (const el of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-ice-magnetic]'))) if (!mounted.has(el)) mounted.set(el, mountMagnetic(el))
    for (const el of root.querySelectorAll('[data-ice-number]')) if (!el.querySelector('.ice-digits')) number(el)
    for (const el of root.querySelectorAll('[data-ice-beam]')) if (!el.querySelector(':scope > .ice-beam')) {
      const beam = Object.assign(doc.createElement('span'), {className:'ice-beam ice-layer', innerHTML:'<i></i>'})
      beam.setAttribute('aria-hidden', 'true')
      el.append(beam)
    }
    for (const el of root.querySelectorAll('[data-ice-tip]')) {
      if (!el.hasAttribute('aria-label') && !el.textContent.trim()) el.setAttribute('aria-label', /** @type {HTMLElement} */ (el).dataset.iceTip)
    }
  }
  const observer = new MutationObserver(records => { for (const {target} of records) number(target) })
  observer.observe(root, {subtree:true, attributes:true, attributeFilter:['data-ice-number']})
  scan()
  return Object.assign(() => {
    events.abort()
    observer.disconnect()
    for (const handle of mounted.values()) handle.destroy()
  }, {scan})
}
