// Behaviour for app parts: slider fill, sliding sidebar, dialog, command palette, list moves. See CATALOG.md.
import { motionAllowed, springTo } from './spring.js'
import { words } from './words.js'
import { easeHeight } from './live.js'
import { mountHighlight } from './highlight.js'

/** Where the thumb of a slider stands, 0…1. @param {HTMLInputElement} input */
const share = input => { const min = Number(input.min || 0), max = Number(input.max || 100); return String(max > min ? (Number(input.value) - min) / (max - min) : 0) }
/** Set a slider from code and repaint its filled part. Of a pair, one thumb stops at the other; the box takes both at once: setRange(pair, [9, 21]).
 * @param {HTMLElement} slider The input, or the .ice-range-pair around two. @param {number|number[]} [value] */
export function setRange(slider, value) {
  const pair = /** @type {HTMLElement|null} */ (slider.closest('.ice-range-pair'))
  if (pair) return setPair(pair, slider, value)
  const input = /** @type {HTMLInputElement} */ (slider)
  if (value !== undefined) input.value = String(value)
  input.style.setProperty('--ice-at', share(input))
}
function setPair(pair, slider, value) {
  const [from, to] = /** @type {NodeListOf<HTMLInputElement>} */ (pair.querySelectorAll('input.ice-range')), gap = Number(pair.dataset.iceGap) || 0
  if (!to) return
  if (Array.isArray(value)) [from.value, to.value] = value.map(String)
  else if (value !== undefined) slider.value = String(value)
  if (slider === to) correct(to, Math.max(Number(to.value), Number(from.value) + gap))
  else correct(from, Math.min(Number(from.value), Number(to.value) - gap))
  pair.style.setProperty('--ice-from', share(from))
  pair.style.setProperty('--ice-to', share(to))
}
/** Past the setter of the element itself: React watches that one, would take the correction for its own and send no onChange. @param {HTMLInputElement} input @param {number} value */
function correct(input, value) {
  if (Number(input.value) !== value) Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')?.set?.call(input, String(value))
}

/** Open a native modal dialog. parts.css moves it both ways, so Escape, close() and form method=dialog all leave
 * smoothly. A press on the backdrop closes it.
 * @param {HTMLDialogElement} dialog */
export function openDialog(dialog) {
  if (dialog.open) return
  if (!dialog.iceBackdrop && !CSS.supports('overlay', 'auto')) {
    // Safari drops a closed dialog at once. The observer runs before the next frame, so a copy fades in its place.
    new MutationObserver(() => { if (!dialog.open) fadeCopy(dialog) }).observe(dialog, {attributes:true, attributeFilter:['open']})
    dialog.addEventListener('scroll', () => { if (dialog.open) dialog.iceTop = dialog.scrollTop }, {passive:true})
  }
  dialog.showModal()
  if (!dialog.iceBackdrop) {
    dialog.iceBackdrop = true
    dialog.addEventListener('click', event => { if (/** @type {Element} */ (event.target).closest('[data-ice-close]')) dialog.close() })
    dialog.addEventListener('pointerdown', event => {
      if (event.target !== dialog) return
      const box = dialog.getBoundingClientRect()
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close()
    })
  }
}

/** @param {HTMLDialogElement} dialog */
function fadeCopy(dialog) {
  if (!dialog.isConnected || !motionAllowed(dialog) || !dialog.showPopover) return
  const copy = /** @type {HTMLDialogElement} */ (dialog.cloneNode(true)), fields = dialog.querySelectorAll('input, textarea, select')
  copy.querySelectorAll('input, textarea, select').forEach((field, i) => { /** @type {any} */ (field).value = /** @type {any} */ (fields[i]).value })
  for (const el of [copy, ...copy.querySelectorAll('[id]')]) el.removeAttribute('id')
  copy.classList.add('ice-dialog-copy')
  copy.inert = true
  copy.setAttribute('aria-hidden', 'true')
  copy.popover = 'manual';
  (dialog.parentElement.closest('[data-ice-theme], .ice-ui') ?? dialog.parentElement).append(copy)
  copy.showPopover()
  // A long form fades from where it was read. A closed dialog has no scroll any more, so its place was kept.
  copy.scrollTop = dialog.iceTop ?? 0
  const time = {duration:200, easing:'ease-in'}, scrim = getComputedStyle(copy).getPropertyValue('--ice-scrim').trim() || '#0000007a'
  copy.animate([{backgroundColor:scrim}, {backgroundColor:'#0000'}], {...time, pseudoElement:'::backdrop'})
  // It ends in the look of a closed dialog, which is the plain style of the copy.
  copy.animate([{opacity:1, filter:'blur(0)', transform:'none'}, {}], time).finished.catch(() => {}).then(() => copy.remove())
}

/**
 * Run an update that re-renders a list. Items that remain travel to their new place on the spring of Animate UI's
 * Pinned List, the one that goes furthest is lifted above the others; new items grow in and removed ones shrink
 * away like in Magic UI's Animated List.
 * @param {HTMLElement} container @param {string} selector Items inside the container.
 * @param {(el:HTMLElement)=>string} key Stable id of an item. @param {()=>void} update
 */
export function moveList(container, selector, key, update) {
  const items = () => /** @type {HTMLElement[]} */ ([...container.querySelectorAll(selector)]).filter(el => !el.closest('.ice-ghost'))
  if (!motionAllowed(container)) return update()
  const view = container.ownerDocument.defaultView, before = new Map(items().map(el => [key(el), {el, box:el.getBoundingClientRect(), cells:el.tagName === 'TR' ? [.../** @type {any} */ (el).cells].map(cell => cell.getBoundingClientRect().width) : null}]))
  const seen = box => box.bottom > -80 && box.top < view.innerHeight + 80
  update()
  const now = items(), moves = []
  for (const el of now) {
    const old = before.get(key(el)), box = el.getBoundingClientRect()
    before.delete(key(el))
    if (!old) {
      if (seen(box)) springTo(el, 1, p => ({opacity:Math.min(1, Math.max(0, p)), scale:String(.86 + .14 * p), transformOrigin:'50% 0'}), {stiffness:350, damping:40, from:0, slot:'grow'})
    } else if (seen(old.box) || seen(box)) {
      const x = old.box.left - box.left, y = old.box.top - box.top
      if (Math.abs(x) > 1 || Math.abs(y) > 1) moves.push({el, x, y, far:Math.hypot(x, y), size:box.height})
    }
  }
  const lead = moves.reduce((a, b) => b.far > a.far ? b : a, {far:0, size:Infinity})
  for (const {el, x, y, far, size} of moves) {
    const lifted = moves.length > 1 && far === lead.far && far > size * 1.5
    if (lifted) el.setAttribute('data-ice-lifted', '')
    springTo(el, 1, p => ({translate:`${x * (1 - p)}px ${y * (1 - p)}px`, ...(lifted ? {scale:String(1 + .02 * Math.sin(Math.PI * Math.min(1, Math.max(0, p))))} : {})}),
      {stiffness:320, damping:25, mass:.8, from:0, slot:'move', done:() => el.removeAttribute('data-ice-lifted')})
  }
  // A table body cannot hold a loose row, so a leaving row gets a table of its own next to the real one.
  const body = container.tagName === 'TBODY', host = /** @type {HTMLElement} */ (body ? container.closest('.ice-table') ?? container.closest('table').parentElement : container)
  const home = host.getBoundingClientRect(), position = view.getComputedStyle(host).position
  for (const {el, box, cells} of [...before.values()].filter(({box}) => box.height && seen(box)).slice(0, 12)) {
    if (position === 'static') host.style.position = 'relative'
    // A copy leaves, so the page may put the original back a moment later.
    let ghost = /** @type {HTMLElement} */ (el.cloneNode(true))
    if (cells) {
      const sheet = /** @type {HTMLElement} */ (container.closest('table').cloneNode(false)), part = container.ownerDocument.createElement('tbody')
      const row = /** @type {HTMLTableRowElement} */ (ghost)
      cells.forEach((width, i) => { if (row.cells[i]) row.cells[i].style.cssText += `;box-sizing:border-box;width:${width}px;min-width:${width}px;max-width:${width}px` })
      part.append(row)
      sheet.append(part)
      ghost = sheet
    }
    ghost.classList.add('ice-ghost')
    ghost.inert = true
    for (const part of [ghost, ...ghost.querySelectorAll('[id]')]) part.removeAttribute('id')
    ghost.style.cssText += `;position:absolute;margin:0;box-sizing:border-box;list-style:none;width:${box.width}px;height:${box.height}px;left:${box.left - home.left - host.clientLeft + host.scrollLeft}px;top:${box.top - home.top - host.clientTop + host.scrollTop}px`
    host.append(ghost)
    springTo(ghost, 0, p => ({opacity:Math.max(0, p), scale:String(.86 + .14 * p)}), {stiffness:350, damping:40, rest:.02, done:() => ghost.remove()})
  }
}

/** @typedef {{name:string, run:()=>void, group?:string, hint?:string, icon?:string}} Command `icon` is trusted markup; the rest is text. */
let serial = 0
/**
 * Command palette in a <dialog>. ⌘K or Ctrl+K toggles it (layout independent); arrows, Enter and the pointer choose.
 * @param {HTMLDialogElement} dialog
 * @param {{items:(query:string)=>Command[], placeholder?:string, empty?:string, hotkey?:boolean}} options
 */
export function mountPalette(dialog, {items, placeholder = words(dialog).ask, empty = words(dialog).nothing, hotkey = true}) {
  const doc = dialog.ownerDocument
  const id = 'ice-palette-' + ++serial
  dialog.classList.add('ice-dialog', 'ice-palette', 'ice-material')
  dialog.innerHTML = `<div class="ice-ask"><svg class="ice-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>
    <input role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="${id}" autocomplete="off" spellcheck="false"><kbd>Esc</kbd></div>
    <div class="ice-found" id="${id}" role="listbox"></div>`
  const field = dialog.querySelector('input'), box = /** @type {HTMLElement} */ (dialog.querySelector('.ice-found'))
  field.placeholder = placeholder
  field.setAttribute('aria-label', placeholder)
  box.setAttribute('aria-label', placeholder)
  if (!dialog.hasAttribute('aria-label')) dialog.setAttribute('aria-label', placeholder)
  /** @type {Command[]} */
  let found = []
  let at = 0
  const options = () => [...box.querySelectorAll('[role=option]')]
  function aim(index, scroll = false) {
    at = index
    options().forEach((el, i) => el.setAttribute('aria-selected', String(i === at)))
    const el = options()[at]
    if (el) field.setAttribute('aria-activedescendant', el.id)
    else field.removeAttribute('aria-activedescendant')
    if (scroll) el?.scrollIntoView({block:'nearest'})
  }
  const search = () => easeHeight(box, fill)
  function fill() {
    found = items(field.value.trim())
    box.replaceChildren(...box.querySelectorAll(':scope > .ice-highlight'))
    let group
    found.forEach((command, i) => {
      if (command.group && command.group !== group) {
        group = command.group
        const title = doc.createElement('h3')
        title.textContent = group
        box.append(title)
      }
      const option = doc.createElement('div')
      option.id = id + '-' + i
      option.setAttribute('role', 'option')
      option.innerHTML = '<i aria-hidden="true"></i><span></span>'
      option.firstElementChild.innerHTML = command.icon || ''
      option.children[1].textContent = command.name
      if (command.hint) option.append(Object.assign(doc.createElement('kbd'), {textContent:command.hint}))
      box.append(option)
    })
    if (!found.length) box.append(Object.assign(doc.createElement('div'), {className:'ice-empty', textContent:empty}))
    box.scrollTop = 0
    aim(0)
  }
  // The marker slides between commands on Animate UI's Highlight spring.
  const marker = mountHighlight(box, {mode:'value', items:'[role=option]', selected:'[aria-selected=true]', spring:{stiffness:350, damping:35}})
  function open() {
    if (dialog.open || doc.querySelector('dialog[open]')) return
    field.value = ''
    fill()
    openDialog(dialog)
    field.focus()
  }
  function run(index) {
    const command = found[index]
    if (!command) return
    dialog.close()
    command.run()
  }
  const events = new AbortController()
  const on = (target, type, handler) => target.addEventListener(type, handler, {signal:events.signal})
  on(field, 'input', search)
  on(field, 'keydown', event => {
    if (event.isComposing) return
    const step = {ArrowDown:1, ArrowUp:-1}[event.key]
    if (step && found.length) { event.preventDefault(); aim((at + step + found.length) % found.length, true) }
    if (event.key === 'Enter') { event.preventDefault(); run(at) }
  })
  const index = event => options().indexOf(event.target.closest('[role=option]'))
  on(box, 'pointermove', event => { const i = index(event); if (i >= 0 && i !== at) aim(i) })
  on(box, 'click', event => { const i = index(event); if (i >= 0) run(i) })
  if (hotkey) on(doc, 'keydown', event => {
    if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.code !== 'KeyK') return
    event.preventDefault()
    if (dialog.open) dialog.close()
    else open()
  })
  return {open, close:() => dialog.close(), destroy() { events.abort(); marker.destroy() }}
}

/** Mounted by mountIce: sliders, the marker of the current item in .ice-nav and .ice-tabbar and the sidebar button (data-ice-side="id of .ice-side"). @param {HTMLElement} root */
export function mountParts(root) {
  const doc = root.ownerDocument
  const events = new AbortController()
  /** @type {Map<Element, {destroy:()=>void}>} */
  const navs = new Map()
  function scan() {
    for (const input of root.querySelectorAll('input.ice-range')) setRange(/** @type {HTMLInputElement} */ (input))
    for (const area of /** @type {NodeListOf<HTMLTextAreaElement>} */ (root.querySelectorAll('.ice-field textarea[rows]'))) area.style.setProperty('--ice-rows', String(area.rows))
    for (const [nav, handle] of navs) if (!root.contains(nav)) { handle.destroy(); navs.delete(nav) }
    for (const nav of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('.ice-nav, .ice-tabbar'))) {
      if (!navs.has(nav)) navs.set(nav, mountHighlight(nav, {mode:'value', items:':is(button, a)', selected:'[aria-current]:not([aria-current=false])', spring:{stiffness:350, damping:35}}))
    }
  }
  scan()
  // On the way down, so a listener of the page already finds a thumb that was stopped by the other one.
  root.addEventListener('input', event => { if (event.target.matches?.('input.ice-range')) setRange(event.target) }, {signal:events.signal, capture:true})
  // The first values come back after this event.
  root.addEventListener('reset', event => setTimeout(() => { for (const field of event.target.elements) if (field.matches('input.ice-range')) setRange(field) }), {signal:events.signal})

  // The field inside takes the files by itself; what is left is to show that they can be let go here.
  const over = (event, on) => { const drop = event.target.closest?.('.ice-drop'); if (drop && (on || !drop.contains(event.relatedTarget))) drop.toggleAttribute('data-over', on) }
  root.addEventListener('dragenter', event => over(event, true), {signal:events.signal})
  for (const type of ['dragleave', 'drop']) root.addEventListener(type, event => over(event, false), {signal:events.signal})

  const button = side => root.querySelector(`[data-ice-side="${side.id}"]`)
  // Animate UI Sheet, spring 150/22. The spring starts where the finger or an earlier move left it.
  function toggle(side, open, start = {}) {
    if (sliding(side)) {
      const width = side.offsetWidth
      springTo(side, open ? 1 : 0, p => ({translate:(Math.min(p, 1) - 1) * width + 'px 0', visibility:'visible'}), {stiffness:150, damping:22, rest:.004, slot:'side', ...start})
    }
    side.toggleAttribute('data-open', open)
    button(side)?.setAttribute('aria-expanded', String(open))
  }
  for (const side of root.querySelectorAll('.ice-side[id]')) button(side)?.setAttribute('aria-expanded', String(side.hasAttribute('data-open')))
  const openSide = () => /** @type {HTMLElement|null} */ (root.querySelector('.ice-side[data-open]'))
  const sliding = side => root.ownerDocument.defaultView.getComputedStyle(side).position === 'fixed'
  root.addEventListener('click', event => {
    const trigger = event.target.closest('[data-ice-side]')
    if (trigger) {
      const side = doc.getElementById(trigger.dataset.iceSide)
      if (side) toggle(side, !side.hasAttribute('data-open'))
      return
    }
    const side = openSide()
    if (!side || !sliding(side)) return
    if (!side.contains(event.target)) {
      // A tap on the dimmed page only closes the sidebar; it does not press what is underneath.
      if (event.target.closest('.ice-app')) { event.preventDefault(); event.stopPropagation(); toggle(side, false) }
    } else if (event.target.closest('.ice-nav :is(button, a), [data-ice-side-close]')) toggle(side, false)
  }, {signal:events.signal, capture:true})
  doc.addEventListener('keydown', event => {
    const side = openSide()
    if (event.key !== 'Escape' || !side || !sliding(side) || doc.querySelector('dialog[open]')) return
    toggle(side, false)
    button(side)?.focus()
  }, {signal:events.signal})
  // On touch the open sidebar follows the finger and keeps its speed when let go.
  /** @type {{side:HTMLElement, x:number, y:number, dx:number, width:number, moving:boolean, trail:[number, number][]}|null} */
  let drag = null
  root.addEventListener('pointerdown', event => {
    const side = openSide()
    drag = null
    if (event.pointerType === 'mouse' || !event.isPrimary || !side || !sliding(side) || event.target.closest?.('input, textarea, .ice-dock')) return
    drag = {side, x:event.clientX, y:event.clientY, dx:0, width:side.offsetWidth, moving:false, trail:[]}
  }, {signal:events.signal, passive:true})
  doc.addEventListener('pointermove', event => {
    if (!drag || !event.isPrimary) return
    const dx = event.clientX - drag.x
    if (!drag.moving) {
      if (Math.abs(dx) < 8 && Math.abs(event.clientY - drag.y) < 8) return
      if (Math.abs(dx) < Math.abs(event.clientY - drag.y)) return void (drag = null)
      drag.moving = true
      drag.x += Math.sign(dx) * 8
    }
    drag.dx = Math.max(-drag.width, Math.min(0, event.clientX - drag.x))
    drag.trail = [...drag.trail.slice(-4), [event.timeStamp, drag.dx]]
    drag.side.style.translate = drag.dx + 'px 0'
  }, {signal:events.signal, passive:true})
  const release = () => {
    if (!drag?.moving) return void (drag = null)
    const {side, dx, width, trail} = drag, [t0, x0] = trail[0], [t1, x1] = trail.at(-1)
    drag = null
    const velocity = t1 > t0 ? (x1 - x0) / (t1 - t0) * 1000 / width : 0, at = 1 + dx / width
    side.style.translate = ''
    toggle(side, at + velocity * .15 > .5, {from:at, velocity})
    // The press that ended the drag is not a tap.
    doc.addEventListener('click', event => { event.preventDefault(); event.stopPropagation() }, {capture:true, once:true, signal:AbortSignal.timeout(80)})
  }
  for (const type of ['pointerup', 'pointercancel']) doc.addEventListener(type, release, {signal:events.signal})
  return Object.assign(() => { events.abort(); for (const handle of navs.values()) handle.destroy() }, {scan})
}
