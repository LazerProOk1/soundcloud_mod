// Ice motion presets. Framework-free building blocks for any page that loads ice.css.
// Parameters follow Animate UI (MIT, 38b91776) for popover, menu and tabs and Magic UI (MIT, 1b6ac353)
// for Blur Fade and Number Ticker. See CATALOG.md, ANIMATE-LICENSE.txt and MAGIC-LICENSE.txt.
import { mountHighlight } from './highlight.js'
import { motionAllowed, speed as scale, springEase, springStop, springTo } from './spring.js'
import { words } from './words.js'
export { motionAllowed }

export const easing = {
  out: 'cubic-bezier(.16, 1, .3, 1)',
  in: 'cubic-bezier(.4, 0, 1, 1)',
  inOut: 'cubic-bezier(.65, 0, .35, 1)',
  standard: 'cubic-bezier(.4, 0, .2, 1)'
}

/** @typedef {{frames:Keyframe[], spring?:import('./spring.js').Spring, duration?:number, easing?:string}} Preset */
/* Appearances run on springs, like the Slide, Zoom and Blur effects of Animate UI (all 200/20). Ice makes them softer,
   so the eye sees where a thing comes from, and shorter in distance: 24-40 px instead of 100. */
const soft = {stiffness:110, damping:15}
/** Keyframes for enter(). exit() plays them backwards, shorter. @type {Record<string, Preset>} */
export const presets = {
  fade: {frames:[{opacity:0}, {opacity:1}], duration:650, easing:'cubic-bezier(.33, 0, .2, 1)'},
  'fade-up': {frames:[{opacity:0, translate:'0 24px'}, {opacity:1, translate:'0 0'}], spring:soft},
  'fade-down': {frames:[{opacity:0, translate:'0 -24px'}, {opacity:1, translate:'0 0'}], spring:soft},
  'slide-left': {frames:[{opacity:0, translate:'40px 0'}, {opacity:1, translate:'0 0'}], spring:soft},
  'slide-right': {frames:[{opacity:0, translate:'-40px 0'}, {opacity:1, translate:'0 0'}], spring:soft},
  scale: {frames:[{opacity:0, scale:'.8'}, {opacity:1, scale:'1'}], spring:{stiffness:120, damping:17}},
  /* Frosted panels: the fill arrives early and the scale settles afterwards. A slow fade would show the page sharp
     through a half-transparent blur, so the text under a panel would flicker into view. */
  surface: {frames:[{opacity:0, scale:'.9', translate:'0 10px'}, {opacity:1, scale:'.96', translate:'0 4px', offset:.4}, {opacity:1, scale:'1', translate:'0 0'}], spring:{stiffness:130, damping:18}},
  pop: {frames:[{opacity:0, scale:'.9'}, {opacity:1, scale:'1'}], spring:{stiffness:170, damping:19}},
  // Magic UI Blur Fade, slower and deeper: 16 px and 10 px of blur in 900 ms instead of 6, 6 and 400.
  blur: {frames:[{opacity:0, translate:'0 16px', filter:'blur(10px)'}, {opacity:1, translate:'0 0', filter:'blur(0)'}], duration:900, easing:'cubic-bezier(.22, .8, .2, 1)'}
}

const views = /** @param {Element} el */ el => el.ownerDocument.defaultView
function stop(el) {
  for (const animation of el.getAnimations()) if (animation.id === 'ice-preset') animation.cancel()
}
const presetOf = name => typeof name === 'string' ? presets[name] ?? presets.fade : name

/** @param {HTMLElement} el @param {keyof presets | Preset} [name] @param {{delay?:number, duration?:number}} [options] */
export function enter(el, name = 'fade-up', {delay = 0, duration} = {}) {
  const {frames, spring, ...plain} = presetOf(name)
  stop(el)
  if (!motionAllowed(el)) return Promise.resolve()
  const timing = spring ? springEase(spring) : {duration:plain.duration ?? 400, easing:plain.easing ?? easing.out}
  const animation = el.animate(frames, {id:'ice-preset', duration:(duration ?? timing.duration) * scale(el), delay:delay * scale(el), easing:timing.easing, fill:'backwards'})
  return animation.finished.catch(() => {})
}
/** @param {HTMLElement} el @param {keyof presets | Preset} [name] @param {{duration?:number}} [options] */
export function exit(el, name = 'fade', {duration = 340} = {}) {
  stop(el)
  if (!motionAllowed(el)) return Promise.resolve()
  const frames = [...presetOf(name).frames].reverse().map(({offset, ...frame}) => frame)
  const animation = el.animate(frames, {id:'ice-preset', duration:duration * scale(el), easing:'cubic-bezier(.5, 0, .75, .3)', fill:'forwards'})
  return animation.finished.then(() => animation.cancel(), () => {})
}

/* ---------------------------------------------------------------- Popover and menu */

const openPopovers = new Set()
/* Animate UI Popover: grows out of its trigger on a 300/25 spring. Unlike the original, the fill is opaque within the
   first third, so a frosted menu never shows the page sharp through itself, and it starts at .7 instead of .5. */
const grow = p => ({opacity:Math.min(1, Math.max(0, p * 3.5)), scale:String(.7 + .3 * p)})
/* On a phone the same panel is a drawer: it comes from the bottom edge, on the spring of Animate UI Sheet, and never leaves a gap under itself. */
const rise = p => ({translate:`0 ${((1 - Math.min(p, 1)) * 100).toFixed(2)}%`})
const PHONE = '(max-width: 600px)'
/**
 * A press on the icon of a field, on its free space or on its label is one press on its control. The browser would pass it on by itself, and
 * not the way we need: Chrome opens the system list of a select over ours, and the focus comes back out of the panel.
 * @param {HTMLElement} control @param {HTMLElement} box The field around it. @param {Iterable<HTMLElement>} labels @param {()=>void|false} press Returns false to leave the press to the browser. @param {AbortSignal} signal
 * @returns {HTMLElement[]} Everything that belongs to the control, the `area` of its popover.
 */
export function wholeField(control, box, labels, press, signal) {
  const area = [...new Set([box, ...labels])]
  for (const el of area) el.addEventListener('click', event => {
    const target = /** @type {Element} */ (event.target)
    // The control answers by itself, and so does a button that shares the field with it.
    if (event.defaultPrevented || /** @type {any} */ (control).disabled || target.closest('button, a, input, select, textarea, .ice-popover')) return
    if (press() !== false) event.preventDefault()
  }, {signal})
  return area
}

/**
 * Anchored popover. With role="menu" on the panel it becomes a dropdown menu:
 * a highlight follows the pointer and arrow keys move between items.
 * @param {HTMLElement} trigger
 * @param {HTMLElement} panel
 * @param {{placement?:'bottom-start'|'bottom-end'|'bottom'|'top-start'|'top-end'|'top', offset?:number, onSelect?:(item:HTMLElement)=>void, area?:Element[], press?:boolean}} [options]
 *   `area`: what else belongs to the trigger, a press there does not count as a press outside. `press:false`: the trigger opens it by itself.
 *   In a window as narrow as a phone a menu, a calendar and a list open as a drawer from the bottom. data-ice-drawer="none" on the trigger or around it keeps
 *   them at the trigger, data-ice-drawer on any other panel makes it a drawer too.
 */
/* A floating panel must not live inside another layer. An ancestor with a filter, backdrop-filter, transform,
   z-index or isolation decides where a fixed panel is placed and limits what its blur can see: inside a frosted bar,
   a lifted card or a fixed Dock the menu would drift, or show the layers next to it sharp instead of frosted.
   So on first open the panel moves to the themed root (.ice-ui), which also carries its colours. */
function trapsFixed(el, view) {
  const s = view.getComputedStyle(el)
  return [s.backdropFilter, s.webkitBackdropFilter, s.filter, s.transform, s.translate, s.scale, s.rotate, s.perspective, s.clipPath, s.maskImage]
    .some(value => value && value !== 'none') || /paint|layout|strict|content/.test(s.contain) || /transform|filter|perspective/.test(s.willChange)
    || s.zIndex !== 'auto' || s.isolation === 'isolate' || Number(s.opacity) < 1 || s.mixBlendMode !== 'normal'
}
function fixedHost(panel, trigger, view) {
  const dialog = trigger.closest('dialog')
  if (dialog) return panel.parentElement === dialog ? null : dialog
  const themed = trigger.closest('.ice-ui')
  if (themed) return panel.parentElement === themed ? null : themed
  const body = panel.ownerDocument.body
  for (let el = panel.parentElement; el && el !== body; el = el.parentElement) if (trapsFixed(el, view)) return body
  return null
}

/* A toast has a data-tone too, of another kind. */
const themed = ':is([data-tone=light], [data-tone=dark])'
/** Names of the tokens a panel has from the part of the page it was called from. @type {WeakMap<HTMLElement, string[]>} */
const lent = new WeakMap()
/** A panel that moved to the root takes along the theme of the part its trigger stands in, as it is now. */
function takeTheme(panel, trigger) {
  if (panel.hasAttribute('data-ice-theme')) return
  for (const name of lent.get(panel) ?? []) panel.style.removeProperty(name)
  if (lent.delete(panel)) { panel.style.removeProperty('color-scheme'); delete panel.dataset.tone }
  const from = /** @type {HTMLElement|null} */ (trigger.closest(themed))
  if (!from || from === panel.parentElement?.closest(themed)) return
  const names = [...from.style].filter(name => name.startsWith('--'))
  for (const name of names) panel.style.setProperty(name, from.style.getPropertyValue(name))
  panel.style.colorScheme = from.style.colorScheme
  panel.dataset.tone = from.dataset.tone ?? ''
  lent.set(panel, names)
}

export function mountPopover(trigger, panel, options = {}) {
  const {placement = 'bottom-start', offset = 6, onSelect, onOpen, context = false, area = [], press = !context} = options
  /** Where a context menu was called. @type {{x:number, y:number}|null} */
  let spot = null, back = null
  const doc = trigger.ownerDocument
  const view = doc.defaultView
  const isMenu = panel.getAttribute('role') === 'menu'
  const events = new AbortController()
  const signal = events.signal
  let open = false, highlight = null, exitTimer = null
  /** @type {[Node, Node|null] | null} */
  let home = null
  if (!panel.id) panel.id = 'ice-popover-' + Math.random().toString(36).slice(2, 8)
  panel.classList.add('ice-popover')
  panel.hidden = true
  if (!context) {
    trigger.setAttribute('aria-expanded', 'false')
    trigger.setAttribute('aria-controls', panel.id)
    if (isMenu) trigger.setAttribute('aria-haspopup', 'menu')
  }
  const items = () => [...panel.querySelectorAll('[role^=menuitem]:not([aria-disabled=true]):not(:disabled)')]

  const phone = view.matchMedia(PHONE)
  /** What dims the page under a drawer, and the way the panel came: it leaves by the same one. @type {HTMLElement|null} */
  let scrim = null
  function isDrawer() {
    if (!phone.matches || panel.classList.contains('ice-card')) return false
    // A menu called by a mouse in a narrow window stays at the mouse.
    if (spot && !view.matchMedia('(pointer: coarse)').matches) return false
    const asked = panel.dataset.iceDrawer ?? /** @type {HTMLElement|null} */ (trigger.closest('[data-ice-drawer]'))?.dataset.iceDrawer
    return asked === undefined ? isMenu || panel.matches('.ice-calendar, .ice-select') : asked !== 'none'
  }
  function dim() {
    if (scrim) return
    scrim = Object.assign(doc.createElement('div'), {className:'ice-scrim ice-layer'})
    panel.before(scrim)
    // Over bars and dialogs alike. The top layer is a pile: the scrim goes in first.
    if (scrim.showPopover) {
      scrim.popover = panel.popover = 'manual'
      if (panel.matches(':popover-open')) panel.hidePopover()
      scrim.showPopover()
      panel.showPopover()
    }
    const handle = Object.assign(doc.createElement('span'), {className:'ice-handle ice-layer'})
    handle.setAttribute('aria-hidden', 'true')
    panel.prepend(handle)
    // On the click and not on the press: the finger that closes the drawer must not press what was under it.
    scrim.addEventListener('click', () => close({focus:panel.contains(doc.activeElement)}))
    for (const type of ['resize', 'scroll']) view.visualViewport?.addEventListener(type, lift, {signal})
  }
  function undim() {
    scrim?.remove()
    scrim = null
    panel.querySelector(':scope > .ice-handle')?.remove()
    for (const type of ['resize', 'scroll']) view.visualViewport?.removeEventListener(type, lift)
    for (const name of ['--ice-drawer-up', '--ice-drawer-room', '--ice-drawer-min']) panel.style.removeProperty(name)
    panel.style.touchAction = ''
  }
  /** The keyboard of a phone covers the bottom of the page and moves nothing: the drawer stands on it. */
  function lift() {
    const seen = view.visualViewport
    if (!seen || !scrim || seen.scale > 1.01) return
    panel.style.setProperty('--ice-drawer-up', Math.max(0, view.innerHeight - seen.height - seen.offsetTop).toFixed(0) + 'px')
    panel.style.setProperty('--ice-drawer-room', seen.height.toFixed(0) + 'px')
  }

  function place() {
    if (isDrawer()) {
      const first = !scrim
      panel.dataset.side = 'drawer'
      for (const side of ['left', 'top', 'transformOrigin']) panel.style[side] = ''
      dim()
      lift()
      // Another month or a shorter answer to a search does not move what is under the finger.
      if (first) panel.style.setProperty('--ice-drawer-min', panel.offsetHeight + 'px')
      // Where nothing scrolls the whole drawer follows the finger, elsewhere its handle does.
      const list = panel.querySelector(':scope > .ice-found') ?? panel, long = list.scrollHeight > list.clientHeight + 1
      panel.style.touchAction = long ? '' : 'none'
      panel.toggleAttribute('data-long', long && list === panel)
      return
    }
    if (scrim) undim()
    // Inside a Dock or a [data-ice-anchor] bar the panel lines up with the bar, not with the button.
    const box = spot ? {left:spot.x, right:spot.x, width:0, height:0, top:spot.y + offset, bottom:spot.y - offset} : (trigger.closest('[data-ice-anchor], .ice-dock') ?? trigger).getBoundingClientRect()
    const width = panel.offsetWidth, height = panel.offsetHeight
    const [side, align = 'center'] = placement.split('-')
    const roomBelow = view.innerHeight - box.bottom - offset - 8
    const up = side === 'top' ? box.top - offset - 8 >= height || roomBelow < height : roomBelow < height && box.top > height + offset + 8
    const top = up ? box.top - offset - height : box.bottom + offset
    let left = align === 'start' ? box.left : align === 'end' ? box.right - width : box.left + (box.width - width) / 2
    left = Math.max(8, Math.min(left, view.innerWidth - width - 8))
    panel.style.left = left + 'px'
    panel.style.top = Math.max(8, top) + 'px'
    const originX = Math.max(0, Math.min(width, box.left + box.width / 2 - left))
    panel.style.transformOrigin = `${originX}px ${up ? '100%' : '0'}`
    panel.dataset.side = up ? 'top' : 'bottom'
  }
  /** A dialog lies in the top layer and cuts what sticks out of it: its menus join the top layer above it. */
  function raise(dialog) {
    if (!dialog || !panel.showPopover) return
    panel.popover = 'manual'
    if (!panel.matches(':popover-open')) panel.showPopover()
    dialog.addEventListener('close', () => close(), {once:true, signal})
  }
  function show({focus = false} = {}) {
    if (open) return
    // A select or a date inside this one's panel opens above it, the rest leave.
    for (const other of [...openPopovers]) if (!other.holds(trigger)) other.close()
    open = true
    openPopovers.add(api)
    view.clearTimeout(exitTimer)
    const host = home ? null : fixedHost(panel, trigger, view)
    if (host) {
      home = [panel.parentNode, panel.nextSibling]
      host.append(panel)
    }
    takeTheme(panel, trigger)
    panel.hidden = false
    delete panel.dataset.closing
    if (!spot && !context) trigger.setAttribute('aria-expanded', 'true')
    onOpen?.()
    raise(trigger.closest('dialog'))
    place()
    if (scrim) {
      scrim.style.pointerEvents = ''
      springTo(scrim, 1, p => ({opacity:Math.min(1, p)}), {stiffness:150, damping:25})
    }
    if (isMenu && !highlight) highlight = mountHighlight(panel, {items:':scope > [role^=menuitem]'})
    springTo(panel, 1, scrim ? rise : grow, {...scrim ? {stiffness:150, damping:22} : {stiffness:300, damping:25}, from:spot ? 0 : undefined})
    if (focus) (items()[0] ?? panel).focus({preventScroll:true})
  }
  /** `start`: where a finger has left the drawer and how fast it was. @param {{focus?:boolean, start?:object}} [options] */
  function close({focus = false, start = {}} = {}) {
    if (!open) return
    open = false
    openPopovers.delete(api)
    for (const other of [...openPopovers]) if (other.above(panel)) other.close()
    if (!context) trigger.setAttribute('aria-expanded', 'false')
    panel.dataset.closing = ''
    if (scrim) {
      scrim.style.pointerEvents = 'none'
      springTo(scrim, 0, p => ({opacity:Math.min(1, p)}), {stiffness:300, damping:35, rest:.02})
    }
    springTo(panel, 0, scrim ? rise : grow, {...scrim ? {stiffness:260, damping:34, rest:.004} : {stiffness:500, damping:45, rest:.03}, ...start, done() {
      panel.hidden = true
      delete panel.dataset.closing
      if (panel.popover) panel.popover = null
      undim()
    }})
    if (focus) /** @type {HTMLElement} */ (spot ? back : trigger)?.focus({preventScroll:true})
  }
  /** The same panel as a context menu: at the pointer, for the element it was called on. */
  function openAt(target, x, y, options) {
    if (open) close()
    if (context) trigger = target
    spot = {x, y}
    back = doc.activeElement
    panel.iceSource = target
    show(options)
    // Arrows work at once, without a mark on the first item.
    if (!options?.focus) { panel.tabIndex = -1; panel.focus({preventScroll:true}) }
  }
  /** One panel for many elements of a page, a card of a person for example: it opens at the one that asked. */
  function openFor(target) {
    if (open && trigger === target) return
    if (open) close()
    trigger = target
    spot = null
    panel.iceSource = target
    show()
  }
  const api = {
    open:show, close, openAt, openFor, toggle:() => open ? close() : show(),
    get isOpen() { return open },
    /** Is it in the panel, or in a panel opened from it? @param {Node} node */
    holds(node) { return panel.contains(node) || [...openPopovers].some(other => other !== api && other.above(panel) && other.holds(node)) },
    above:under => under.contains(trigger),
    destroy() {
      events.abort()
      highlight?.destroy()
      openPopovers.delete(api)
      panel.hidden = true
      undim()
      // The place it came from may be gone (a re-rendered list): then the panel goes too.
      if (home?.[0].isConnected) home[0].insertBefore(panel, home[1]?.parentNode === home[0] ? home[1] : null)
      else if (home) panel.remove()
      home = null
    }
  }

  if (press) trigger.addEventListener('click', event => {
    if (open && !spot) return close()
    if (open) close()
    spot = null
    panel.iceSource = trigger
    show({focus:event.detail === 0})
  }, {signal})
  if (!context) trigger.addEventListener('keydown', event => {
    if (isMenu && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      show()
      const list = items()
      list[event.key === 'ArrowDown' ? 0 : list.length - 1]?.focus()
    }
  }, {signal})
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      // In a dialog the first Esc is for the menu only.
      event.preventDefault()
      return close({focus:true})
    }
    if (!isMenu) return
    const list = items()
    const index = list.indexOf(/** @type {HTMLElement} */ (doc.activeElement))
    const step = {ArrowDown:1, ArrowUp:-1}[event.key]
    if (step) {
      event.preventDefault()
      list[(index + step + list.length) % list.length]?.focus()
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      list[event.key === 'Home' ? 0 : list.length - 1]?.focus()
    } else if (event.key === 'Tab') close()
  }, {signal})
  panel.addEventListener('click', event => {
    if (/** @type {HTMLElement} */ (event.target).closest?.('[data-ice-close]')) return close({focus:true})
    const item = /** @type {HTMLElement} */ (event.target).closest?.('[role^=menuitem]')
    // An item to be held answers to "ice-hold", a short press only shows its hint.
    if (!item || item.matches(':disabled, [aria-disabled=true], [data-ice-hold]')) return
    choose(item)
  }, {signal})
  panel.addEventListener('ice-hold', event => choose(/** @type {HTMLElement} */ (event.target)), {signal})
  function choose(item) {
    if (item.getAttribute('role') === 'menuitemradio') {
      for (const peer of panel.querySelectorAll('[role=menuitemradio]')) peer.setAttribute('aria-checked', String(peer === item))
    } else if (item.getAttribute('role') === 'menuitemcheckbox') {
      item.setAttribute('aria-checked', String(item.getAttribute('aria-checked') !== 'true'))
    }
    onSelect?.(item)
    item.dispatchEvent(new CustomEvent('ice-select', {bubbles:true, detail:{value:item.dataset.value ?? item.textContent.trim(), source:panel.iceSource}}))
    if (item.getAttribute('role') !== 'menuitemcheckbox') close({focus:true})
  }
  // Esc closes the panel wherever the focus is: on the trigger after a mouse click, or inside the panel.
  doc.addEventListener('keydown', event => {
    // One Esc closes one panel, the last that was opened.
    if (!open || event.defaultPrevented || event.key !== 'Escape' || [...openPopovers].at(-1) !== api) return
    event.preventDefault()
    const inside = panel.contains(doc.activeElement) || trigger === doc.activeElement
    close({focus:inside})
  }, {signal})
  doc.addEventListener('pointerdown', event => {
    if (/** @type {Element} */ (event.target).closest?.('.ice-scrim')) return
    if (open && !api.holds(/** @type {Node} */ (event.target)) && (spot || ![trigger, ...area].some(el => el.contains(/** @type {Node} */ (event.target))))) close()
  }, {signal})
  view.addEventListener('resize', () => open && place(), {signal})
  // A menu called at the pointer belongs to what was under it, so it leaves when the page moves on.
  doc.addEventListener('scroll', event => { if (open && !scrim && !panel.contains(/** @type {Node} */ (event.target))) spot ? close() : place() }, {signal, capture:true, passive:true})

  /** A drawer follows the finger down and keeps its speed when let go. @type {{y:number, x:number, dy:number, moving:boolean, trail:[number, number][]}|null} */
  let drag = null
  panel.addEventListener('pointerdown', event => {
    const target = /** @type {Element} */ (event.target)
    drag = null
    if (!open || !scrim || event.button || !event.isPrimary || (!target.closest('.ice-handle') && panel.style.touchAction !== 'none')) return
    drag = {x:event.clientX, y:event.clientY, dy:0, moving:false, trail:[]}
  }, {signal, passive:true})
  doc.addEventListener('pointermove', event => {
    if (!drag || !event.isPrimary) return
    const dy = event.clientY - drag.y
    if (!drag.moving) {
      if (Math.abs(dy) < 6 && Math.abs(event.clientX - drag.x) < 6) return
      if (Math.abs(dy) < Math.abs(event.clientX - drag.x)) return void (drag = null)
      drag.moving = true
      // It may be caught on its way.
      const at = panel.getBoundingClientRect().top
      springStop(panel)
      drag.y += Math.sign(dy) * 6 - (at - panel.getBoundingClientRect().top)
    }
    drag.dy = Math.max(0, event.clientY - drag.y)
    drag.trail = [...drag.trail.slice(-4), [event.timeStamp, drag.dy]]
    panel.style.translate = `0 ${drag.dy}px`
  }, {signal, passive:true})
  const release = () => {
    if (!drag?.moving) return void (drag = null)
    const {dy, trail} = drag, [t0, y0] = trail[0], [t1, y1] = trail.at(-1), height = panel.offsetHeight
    drag = null
    const speed = t1 > t0 ? (y1 - y0) / (t1 - t0) * 1000 / height : 0, start = {from:1 - dy / height, velocity:-speed}
    panel.style.translate = ''
    // The press that ended the drag is not a choice.
    doc.addEventListener('click', event => { event.preventDefault(); event.stopPropagation() }, {capture:true, once:true, signal:AbortSignal.timeout(80)})
    if (dy / height + speed * .15 > .4) close({focus:panel.contains(doc.activeElement), start})
    else springTo(panel, 1, rise, {stiffness:150, damping:22, ...start})
  }
  for (const type of ['pointerup', 'pointercancel']) doc.addEventListener(type, release, {signal})
  return api
}

/* ---------------------------------------------------------------- Toasts */

/** @type {WeakMap<Document, HTMLElement>} */
const regions = new WeakMap()
/** @type {WeakMap<HTMLElement, Set<{pause:()=>void, resume:()=>void}>>} */
const timers = new WeakMap()
function region(doc, theme) {
  let list = regions.get(doc)
  if (!list?.isConnected) {
    list = doc.createElement('section')
    list.className = 'ice-toasts ice-ui'
    list.setAttribute('aria-label', words(theme ?? doc.body).notices)
    list.setAttribute('aria-live', 'polite')
    doc.body.append(list)
    regions.set(doc, list)
    const clocks = new Set()
    timers.set(list, clocks)
    // While the stack is open under the pointer or the keyboard, no toast leaves.
    list.addEventListener('pointerenter', () => clocks.forEach(clock => clock.pause()))
    list.addEventListener('pointerleave', () => { if (!list.matches(':focus-within')) clocks.forEach(clock => clock.resume()) })
    list.addEventListener('focusin', () => clocks.forEach(clock => clock.pause()))
    list.addEventListener('focusout', event => {
      if (!list.contains(/** @type {Node} */ (event.relatedTarget)) && !list.matches(':hover')) clocks.forEach(clock => clock.resume())
    })
  }
  // Toasts carry the colours of the theme that raised them.
  // On a page mounted as a whole they are inherited and follow it; an app inside the page lends them.
  const source = theme ?? (doc.body.classList.contains('ice-ui') ? null : doc.querySelector('.ice-ui[data-tone]:not(.ice-toasts)'))
  for (const name of [...list.style]) if (name.startsWith('--') && name !== '--ice-front') list.style.removeProperty(name)
  for (const name of ['data-tone', 'data-ice-style', 'data-ice-surface']) list.removeAttribute(name)
  list.classList.toggle('still', !!source?.closest('.still'))
  if (source && source !== doc.body) {
    theme = /** @type {HTMLElement} */ (source)
    for (const name of theme.style) if (name.startsWith('--')) list.style.setProperty(name, theme.style.getPropertyValue(name))
    list.dataset.tone = theme.dataset.tone ?? ''
    const surface = theme.closest('[data-ice-surface]')?.getAttribute('data-ice-surface')
    list.dataset.iceStyle = theme.closest('[data-ice-style]')?.getAttribute('data-ice-style') ?? 'soft'
    if (surface) list.dataset.iceSurface = surface
  }
  raiseToasts(list, doc)
  return list
}
/* Everything outside an open dialog is dimmed and cannot be pressed, so the stack moves in and back out. */
function raiseToasts(list, doc) {
  const dialog = [...doc.querySelectorAll('dialog[open]')].filter(el => el.matches(':modal')).at(-1), host = dialog ?? doc.body
  if (list.parentElement !== host) {
    host.append(list)
    dialog?.addEventListener('close', () => raiseToasts(list, doc), {once:true})
  }
  if (!list.showPopover) return
  list.popover = 'manual'
  if (list.matches(':popover-open')) list.hidePopover()
  list.showPopover()
}
/* The newest toast stands in front; older ones tuck behind it, smaller and blank, and fan out upwards
   while the stack is hovered or focused. --i is the place in the stack, --y the lift when fanned out. */
function restack(list) {
  const items = [...list.children].filter(el => el.dataset.leaving === undefined)
  list.style.setProperty('--ice-front', items[0] ? items[0].offsetHeight + 'px' : 'auto')
  let y = 0
  items.forEach((el, i) => {
    el.style.setProperty('--ice-toast-i', String(i))
    el.style.setProperty('--ice-toast-y', y + 'px')
    el.toggleAttribute('data-front', i === 0)
    el.toggleAttribute('data-deep', i > 2)
    y += el.scrollHeight + el.offsetHeight - el.clientHeight + 8
  })
}
const icons = {
  success:'<path d="m5 12 5 5L20 7"/>',
  error:'<path d="M12 8v5m0 3.5v.01"/><circle cx="12" cy="12" r="9"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8.5v.01"/>'
}
/**
 * Stacked notification. Enters with a spring from below, pauses while hovered, leaves by sliding down.
 * @param {string} message
 * @param {{title?:string, tone?:'info'|'success'|'error', duration?:number, theme?:HTMLElement,
 *   action?:{label:string, onClick:()=>void}}} [options]
 */
export function toast(message, {title = '', tone = 'info', duration = 4000, theme, action} = {}) {
  const doc = (theme ?? document.body).ownerDocument
  const list = region(doc, theme)
  const item = doc.createElement('div')
  item.className = 'ice-toast'
  item.dataset.tone = tone
  item.setAttribute('role', tone === 'error' ? 'alert' : 'status')
  item.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[tone] ?? icons.info}</svg><div></div>`
  const body = item.querySelector('div')
  if (title) {
    const strong = doc.createElement('strong')
    strong.textContent = title
    body.append(strong)
  }
  const text = doc.createElement('span')
  text.textContent = message
  body.append(text)
  if (action) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.textContent = action.label
    button.onclick = () => {
      action.onClick()
      dismiss()
    }
    item.append(button)
  }
  list.prepend(item)
  while (list.children.length > 4) list.lastElementChild.remove()
  restack(list)
  enter(item, {frames:[{opacity:0, transform:'translateY(32px) scale(.9)'}, {opacity:1, transform:'none'}], spring:{stiffness:180, damping:18}})

  const clocks = timers.get(list)
  let left = duration, started = Date.now(), timer = 0, paused = false
  const clock = {
    pause() {
      if (paused) return
      paused = true
      clearTimeout(timer)
      left -= Date.now() - started
    },
    resume() {
      paused = false
      if (!Number.isFinite(left)) return
      started = Date.now()
      clearTimeout(timer)
      timer = setTimeout(dismiss, Math.max(600, left))
    }
  }
  clocks?.add(clock)
  let gone = false
  function dismiss() {
    if (gone) return
    gone = true
    clearTimeout(timer)
    clocks?.delete(clock)
    item.dataset.leaving = ''
    restack(list)
    exit(item, {frames:[{opacity:0, scale:'.94'}, {opacity:1, scale:'1'}]}, {duration:260}).then(() => {
      item.remove()
      restack(list)
    })
  }
  if (list.matches(':hover, :focus-within')) clock.pause()
  else clock.resume()
  return {dismiss}
}

/* ---------------------------------------------------------------- Tabs */

/**
 * role="tablist" with role="tab" buttons and aria-controls panels, or role="radiogroup" with role="radio" buttons for a
 * choice that opens nothing. A pill slides to the chosen one (Animate UI Tabs, spring 200/25) and a panel slides in from
 * the side of travel.
 * @param {HTMLElement} tablist
 */
export function mountTabs(tablist) {
  const radio = tablist.getAttribute('role') === 'radiogroup', state = radio ? 'aria-checked' : 'aria-selected', kind = radio ? '[role=radio]' : '[role=tab]'
  const tabs = () => /** @type {HTMLElement[]} */ ([...tablist.querySelectorAll(':scope > ' + kind)])
  const free = () => tabs().filter(tab => !tab.matches(':disabled, [aria-disabled=true]'))
  const doc = tablist.ownerDocument
  const panelOf = tab => tab && doc.getElementById(tab.getAttribute('aria-controls'))
  const chosen = () => tabs().find(tab => tab.getAttribute(state) === 'true')
  const events = new AbortController()
  tablist.classList.add('ice-tabs')
  /** The page may fill the list later or draw it again: the tabs that are there now get their state. */
  function settle() {
    // A panel is always open. A choice may be not made yet.
    const current = chosen() ?? (radio ? undefined : tabs()[0]), way = current ?? free()[0]
    for (const tab of tabs()) {
      const on = tab === current
      if (tab.getAttribute(state) !== String(on)) tab.setAttribute(state, String(on))
      tab.tabIndex = tab === way ? 0 : -1
      const panel = panelOf(tab)
      if (panel) panel.hidden = !on
    }
    reach(current, 'instant')
  }
  /** A long row scrolls inside itself: the chosen tab is never left behind its edge. */
  function reach(tab, behavior) {
    if (!tab || tablist.scrollWidth <= tablist.clientWidth) return
    const left = tab.offsetLeft - 32, right = tab.offsetLeft + tab.offsetWidth + 32
    if (left < tablist.scrollLeft) tablist.scrollTo({left, behavior})
    else if (right > tablist.scrollLeft + tablist.clientWidth) tablist.scrollTo({left:right - tablist.clientWidth, behavior})
  }
  const highlight = mountHighlight(tablist, {mode:'value', items:':scope > ' + kind, selected:`[${state}=true]`})
  settle()
  const filled = new MutationObserver(records => {
    if (records.some(record => [...record.addedNodes, ...record.removedNodes].some(node => /** @type {Element} */ (node).matches?.(kind)))) settle()
  })
  filled.observe(tablist, {childList:true})
  function select(tab, focus = false) {
    const current = chosen()
    if (!tab || tab === current) return
    const list = tabs()
    const forward = list.indexOf(tab) > list.indexOf(current)
    const previous = panelOf(current)
    for (const item of list) {
      item.setAttribute(state, String(item === tab))
      item.tabIndex = item === tab ? 0 : -1
    }
    if (focus) tab.focus({preventScroll:true})
    reach(tab, motionAllowed(tablist) ? 'smooth' : 'instant')
    const next = panelOf(tab)
    if (previous) previous.hidden = true
    if (next) {
      next.hidden = false
      enter(next, {frames:[{opacity:0, translate:(forward ? 24 : -24) + 'px 0'}, {opacity:1, translate:'0 0'}], spring:{stiffness:200, damping:22}})
    }
    tablist.dispatchEvent(new CustomEvent('ice-change', {bubbles:true, detail:{value:tab.dataset.value ?? (/** @type {HTMLButtonElement} */ (tab).value || tab.id)}}))
  }
  tablist.addEventListener('click', event => {
    const tab = /** @type {HTMLElement} */ (event.target).closest(kind)
    if (tab && tablist.contains(tab)) select(tab)
  }, {signal:events.signal})
  tablist.addEventListener('keydown', event => {
    const list = free()
    const step = {ArrowRight:1, ArrowLeft:-1, ArrowDown:1, ArrowUp:-1}[event.key]
    const index = list.indexOf(chosen() ?? doc.activeElement)
    if (step) select(list[(index + step + list.length) % list.length], true)
    else if (event.key === 'Home') select(list[0], true)
    else if (event.key === 'End') select(list.at(-1), true)
    else return
    event.preventDefault()
  }, {signal:events.signal})
  return {select, destroy() { events.abort(); filled.disconnect(); highlight.destroy() }}
}

/* ---------------------------------------------------------------- Disclosure */

/**
 * A button with aria-controls opens a region by animating its real height. A fast second click
 * turns around from the current height with its velocity (Animate UI Auto Height, spring 300/30).
 * @param {HTMLElement} button
 */
export function mountDisclosure(button) {
  const panel = button.ownerDocument.getElementById(button.getAttribute('aria-controls'))
  if (!panel) throw new TypeError('A disclosure button needs aria-controls pointing to its panel.')
  const events = new AbortController()
  panel.classList.add('ice-disclosure')
  const expanded = () => button.getAttribute('aria-expanded') === 'true'
  panel.hidden = !expanded()
  button.addEventListener('click', () => {
    const opening = !expanded()
    button.setAttribute('aria-expanded', String(opening))
    panel.hidden = false
    const full = panel.scrollHeight, part = p => Math.min(1, Math.max(0, p))
    springTo(panel, opening ? 1 : 0, p => ({height:part(p) * full + 'px', opacity:part(p), overflow:'clip'}),
      {stiffness:300, damping:30, rest:.004, done() { panel.hidden = !opening }})
  }, {signal:events.signal})
  return {destroy() { events.abort() }}
}

/* ---------------------------------------------------------------- Reveal and numbers */

/**
 * Magic UI Blur Fade for lists and sections: children appear one after another when they scroll into view.
 * @param {HTMLElement} container
 * @param {{preset?:keyof presets, stagger?:number, selector?:string}} [options]
 */
export function reveal(container, {preset = 'blur', stagger = 80, selector = ':scope > *'} = {}) {
  const view = views(container)
  const children = [...container.querySelectorAll(selector)]
  const play = () => children.forEach((child, i) => enter(child, preset, {delay:40 + Math.min(i, 12) * stagger}))
  if (!view.IntersectionObserver) return play(), {destroy() {}}
  const observer = new view.IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return
    observer.disconnect()
    play()
  }, {rootMargin:'0px 0px -50px'})
  observer.observe(container)
  return {replay: play, destroy() { observer.disconnect() }}
}

/** @type {WeakMap<Element, number>} */
const tickers = new WeakMap()
/** Magic UI uses stiffness 100 and damping 60, which takes about four seconds to settle.
 * Ice keeps the stiffness and uses critical damping (20): no overshoot, settled in under a second. */
export const ticker = {stiffness:100, damping:20}
/**
 * Magic UI Number Ticker: the number follows a spring and keeps its velocity when the target changes.
 * @param {HTMLElement} el @param {number} to @param {{format?:(n:number)=>string, decimals?:number}} [options]
 */
export function countTo(el, to, {decimals = 0, format} = {}) {
  const view = views(el)
  const show = n => { el.textContent = format ? format(n) : n.toLocaleString(el.closest('[lang]')?.lang || undefined, {minimumFractionDigits:decimals, maximumFractionDigits:decimals}) }
  view.cancelAnimationFrame(tickers.get(el) ?? 0)
  const state = /** @type {{x:number, v:number}} */ (el.iceTicker ??= {x:Number(el.dataset.value ?? to), v:0})
  el.dataset.value = String(to)
  if (!motionAllowed(el)) {
    state.x = to
    state.v = 0
    return show(to)
  }
  let last = view.performance.now()
  const tick = now => {
    const dt = Math.min(.064, (now - last) / 1000) / scale(el)
    last = now
    for (let i = 0; i < 4; i++) {
      state.v += (-ticker.stiffness * (state.x - to) - ticker.damping * state.v) * dt / 4
      state.x += state.v * dt / 4
    }
    const done = Math.abs(state.x - to) < Math.pow(10, -decimals) / 2 && Math.abs(state.v) < .5
    if (done) state.x = to
    show(done ? to : Number(state.x.toFixed(decimals)))
    if (!done) tickers.set(el, view.requestAnimationFrame(tick))
  }
  tickers.set(el, view.requestAnimationFrame(tick))
}

/* ---------------------------------------------------------------- Auto mount */

/**
 * Markup-only setup, called by mountIce:
 *   <button data-ice-popover aria-controls="menu">…</button> <div id="menu" role="menu">…</div>
 *   <div role="tablist" data-ice-tabs>…</div>
 *   <button data-ice-disclosure aria-controls="more" aria-expanded="false">…</button>
 *   <ul data-ice-reveal="blur">…</ul>
 *   <button data-ice-toast="Saved" data-ice-tone="success">…</button>
 * @param {HTMLElement} root
 */
export function mountPresets(root) {
  const doc = root.ownerDocument
  /** @type {Map<Element, {destroy:()=>void}>} */
  const mounted = new Map()
  const add = (selector, mount) => {
    for (const el of root.querySelectorAll(selector)) {
      if (mounted.has(el)) continue
      const handle = mount(/** @type {HTMLElement} */ (el))
      if (handle) mounted.set(el, handle)
    }
  }
  /** Panels opened by a press on the right button. @type {Map<HTMLElement, ReturnType<typeof mountPopover>>} */
  const contexts = new Map()
  /** The menu of the nearest [data-ice-context] opens where it was called. */
  function call(target, x, y, focus) {
    const area = /** @type {HTMLElement|null} */ (target.closest?.('[data-ice-context]')), panel = area && doc.getElementById(area.dataset.iceContext)
    if (!panel) return false
    // A button may open the same panel: then it is already mounted.
    const button = [...mounted.keys()].find(el => el.getAttribute('aria-controls') === panel.id)
    const menu = /** @type {ReturnType<typeof mountPopover>|undefined} */ (button ? mounted.get(button) : contexts.get(panel))
    menu?.openAt(area, x, y, {focus})
    return !!menu
  }
  const events = new AbortController()
  root.addEventListener('contextmenu', event => {
    // Shift keeps the browser's own menu within reach; a text field needs its own for spelling and paste.
    if (event.shiftKey || /** @type {Element} */ (event.target).closest('input, textarea, [contenteditable]')) return
    const keys = event.button !== 2 && !event.clientX, box = keys && /** @type {Element} */ (event.target).getBoundingClientRect()
    if (call(event.target, box ? box.left + 12 : event.clientX, box ? box.top + box.height / 2 : event.clientY, keys)) event.preventDefault()
  }, {signal:events.signal})
  /* A card with details: opens when the pointer rests on its element or the keyboard gets there, stays while the pointer
     is on either of them. The waits are those of Radix Hover Card. */
  const wait = {open:600, close:260}
  let ahead = 0, card = /** @type {ReturnType<typeof mountPopover>|null} */ (null), over = /** @type {Element|null} */ (null)
  const cardOf = target => {
    const el = /** @type {HTMLElement|null} */ (target.closest?.('[data-ice-card]')), panel = el && doc.getElementById(el.dataset.iceCard)
    return el && panel ? {el, panel, menu:/** @type {ReturnType<typeof mountPopover>} */ (contexts.get(panel))} : null
  }
  function ask({el, panel, menu}, delay) {
    clearTimeout(ahead)
    over = el
    ahead = doc.defaultView.setTimeout(() => {
      // A menu or a calendar that is open is what the person works with.
      if (!el.isConnected || [...openPopovers].some(other => other !== card)) return
      // The page may fill the card first: it is told whose card is asked for.
      if (!menu.isOpen || panel.iceSource !== el) panel.dispatchEvent(new CustomEvent('ice-card', {bubbles:true, detail:{source:el}}))
      card = menu
      menu.openFor(el)
    }, delay)
  }
  function leave() {
    clearTimeout(ahead)
    over = null
    ahead = doc.defaultView.setTimeout(() => { card?.close(); card = null }, wait.close)
  }
  const inCard = target => target.closest?.('.ice-card')
  root.addEventListener('pointerover', event => {
    if (event.pointerType === 'touch') return
    const asked = cardOf(event.target)
    if (asked) { if (asked.el !== over) ask(asked, card?.isOpen ? 120 : wait.open) }
    else if (inCard(event.target)) { clearTimeout(ahead); over = inCard(event.target) }
    else if (over) leave()
  }, {signal:events.signal, passive:true})
  root.addEventListener('pointerleave', () => { if (over) leave() }, {signal:events.signal})
  root.addEventListener('focusin', event => { const asked = cardOf(event.target); if (asked && /** @type {Element} */ (event.target).matches(':focus-visible')) ask(asked, wait.open) }, {signal:events.signal})
  root.addEventListener('focusout', event => { if (cardOf(event.target) && !inCard(event.relatedTarget ?? root)) leave() }, {signal:events.signal})
  root.addEventListener('pointerdown', event => { if (cardOf(event.target)) { clearTimeout(ahead); over = null } }, {signal:events.signal, passive:true})
  events.signal.addEventListener('abort', () => clearTimeout(ahead))
  /** Mount what is new, release what has left the page. Safe to call again after rendering. */
  function scan() {
    for (const [el, handle] of mounted) if (!root.contains(el)) {
      handle.destroy()
      mounted.delete(el)
    }
    add('[data-ice-popover]', trigger => {
      const panel = doc.getElementById(trigger.getAttribute('aria-controls') || trigger.dataset.icePopover)
      return panel && mountPopover(trigger, panel, {placement:/** @type {any} */ (trigger.dataset.icePlacement) || undefined})
    })
    for (const [panel, menu] of contexts) if (!root.contains(panel)) { menu.destroy(); contexts.delete(panel) }
    for (const area of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-ice-context]'))) {
      const panel = doc.getElementById(area.dataset.iceContext)
      if (panel && !contexts.has(panel) && ![...mounted.keys()].some(el => el.getAttribute('aria-controls') === panel.id)) contexts.set(panel, mountPopover(area, panel, {context:true}))
    }
    for (const el of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-ice-card]'))) {
      const panel = doc.getElementById(el.dataset.iceCard)
      if (!panel || contexts.has(panel)) continue
      panel.classList.add('ice-card')
      contexts.set(panel, mountPopover(el, panel, {context:true, placement:/** @type {any} */ (panel.dataset.icePlacement) || 'bottom-start', offset:8}))
    }
    add(':is([role=tablist], [role=radiogroup])[data-ice-tabs]', mountTabs)
    add('[data-ice-disclosure]', mountDisclosure)
    add('[data-ice-reveal]', list => reveal(list, {preset:/** @type {any} */ (list.dataset.iceReveal) || 'blur'}))
  }
  scan()
  const onToast = event => {
    const button = /** @type {HTMLElement} */ (event.target).closest?.('[data-ice-toast]')
    if (button && root.contains(button)) toast(button.dataset.iceToast, {tone:/** @type {any} */ (button.dataset.iceTone) || 'success', theme:root})
  }
  root.addEventListener('click', onToast)
  return Object.assign(() => {
    root.removeEventListener('click', onToast)
    events.abort()
    for (const menu of contexts.values()) menu.destroy()
    for (const handle of mounted.values()) handle.destroy()
    mounted.clear()
  }, {scan})
}
