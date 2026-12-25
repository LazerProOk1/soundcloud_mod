// Port of Animate UI's Highlight effect (MIT, 38b91776). See SOURCES.md and ANIMATE-LICENSE.txt.
// https://github.com/imskyleen/animate-ui/blob/38b917762e3b6059c06a7af703071ba11a89091e/apps/www/registry/primitives/effects/highlight/index.tsx
// The original moves a shared layout element with Motion. Here one absolutely positioned layer
// follows the target with a unit-mass spring per edge, so an interrupted move keeps its velocity.
import { speed } from './time.js'

export const highlightMotion = {
  /** Dropdown and menu items follow the pointer. */
  hover: {stiffness:350, damping:35, exitDelay:200},
  /** Tabs follow the selected value. */
  value: {stiffness:200, damping:25, exitDelay:0}
}

const keys = ['x', 'y', 'w', 'h']

/** Advance a unit-mass spring with fixed substeps so 30, 60 and 120 Hz settle alike.
 * @param {{x:number,v:number}} state @param {number} target @param {number} seconds
 * @param {{stiffness:number,damping:number}} spring */
export function highlightStep(state, target, seconds, {stiffness, damping}) {
  let {x, v} = state
  const steps = Math.max(1, Math.ceil(seconds / (1 / 240)))
  const dt = seconds / steps
  for (let i = 0; i < steps; i++) {
    v += (-stiffness * (x - target) - damping * v) * dt
    x += v * dt
  }
  return {x, v}
}

/**
 * @param {HTMLElement} container Positioned parent of the items.
 * @param {{items?:string, mode?:'hover'|'value', selected?:string, className?:string, spring?:{stiffness:number,damping:number,exitDelay?:number}}} [options]
 * @returns {{sync:() => void, destroy:() => void}}
 */
export function mountHighlight(container, options = {}) {
  const {items = ':scope > :is(button,a,[role=option],[role=menuitem])', mode = 'hover',
    selected = '[aria-pressed=true],[aria-selected=true],[aria-current]:not([aria-current=false])',
    className = '', spring = highlightMotion[mode]} = options
  const doc = container.ownerDocument
  const view = doc.defaultView
  const reduced = view.matchMedia('(prefers-reduced-motion: reduce)')
  const layer = doc.createElement(container.matches('ul,ol') ? 'li' : 'span')
  layer.className = ('ice-highlight ' + className).trim()
  layer.setAttribute('aria-hidden', 'true')
  container.prepend(layer)
  container.classList.add('ice-highlighted')
  const events = new AbortController()
  const options_ = {signal:events.signal, passive:true}
  const state = Object.fromEntries(keys.map(key => [key, {x:0, v:0}]))
  const target = {x:0, y:0, w:0, h:0}
  /** @type {HTMLElement | null} */
  let current = null
  let frame = 0, last = 0, hideTimer = 0, visible = false

  const still = () => reduced.matches || !!container.closest('.still')
  const list = () => /** @type {HTMLElement[]} */ ([...container.querySelectorAll(items)]).filter(el => el !== layer)

  function paint() {
    const {x, y, w, h} = state
    layer.style.transform = `translate(${x.x.toFixed(2)}px, ${y.x.toFixed(2)}px)`
    layer.style.width = Math.max(0, w.x).toFixed(2) + 'px'
    layer.style.height = Math.max(0, h.x).toFixed(2) + 'px'
  }
  function snap() {
    for (const key of keys) state[key] = {x:target[key], v:0}
    paint()
  }
  function tick(now) {
    frame = 0
    if (!container.isConnected) return
    const seconds = Math.min(.064, Math.max(0, now - last) / 1000) / speed(container)
    last = now
    let moving = false
    for (const key of keys) {
      const next = highlightStep(state[key], target[key], seconds, spring)
      if (Math.abs(next.v) < .5 && Math.abs(next.x - target[key]) < .05) state[key] = {x:target[key], v:0}
      else {
        state[key] = next
        moving = true
      }
    }
    paint()
    if (moving) frame = view.requestAnimationFrame(tick)
  }
  /** @param {HTMLElement | null} el @param {boolean} [instant] */
  function moveTo(el, instant = false) {
    view.clearTimeout(hideTimer)
    current = el
    if (!el || el.matches(':disabled,[aria-disabled=true]')) return hide()
    let x = 0, y = 0
    for (let node = el; node && node !== container; node = /** @type {HTMLElement} */ (node.offsetParent)) { x += node.offsetLeft; y += node.offsetTop }
    // offset* is whole pixels, and an edge of the layer would stand up to half a pixel beside the edge of the item. The fraction comes
    // from the screen, unless the container is scaled or scrolled there: then the two differ by more than a rounding.
    const mine = el.getBoundingClientRect(), box = container.getBoundingClientRect()
    const exact = (rough, sharp) => Math.abs(sharp - rough) <= 1 && Math.abs(box.width - container.offsetWidth) <= .51 ? sharp : rough
    Object.assign(target, {
      x:exact(x, mine.left - box.left - container.clientLeft + container.scrollLeft), y:exact(y, mine.top - box.top - container.clientTop + container.scrollTop),
      w:exact(el.offsetWidth, mine.width), h:exact(el.offsetHeight, mine.height)
    })
    if (!visible || instant || still()) {
      view.cancelAnimationFrame(frame)
      frame = 0
      snap()
    } else if (!frame) {
      last = view.performance.now()
      frame = view.requestAnimationFrame(tick)
    }
    visible = true
    layer.dataset.visible = ''
  }
  function hide(delay = 0) {
    view.clearTimeout(hideTimer)
    const run = () => {
      visible = false
      current = null
      delete layer.dataset.visible
    }
    if (delay && !still()) hideTimer = view.setTimeout(run, delay * speed(container))
    else run()
  }
  function sync() {
    // An app may re-render the container with innerHTML: put the layer back, it travels on from its old place.
    if (layer.parentNode !== container) container.prepend(layer)
    if (mode === 'value') return moveTo(list().find(el => el.matches(selected)) ?? null)
    if (current && !current.isConnected) hide()
  }

  if (mode === 'hover') {
    container.addEventListener('pointerover', event => {
      if (event.pointerType === 'touch') return
      const item = list().find(el => el.contains(/** @type {Node} */ (event.target)))
      if (item) moveTo(item)
    }, options_)
    container.addEventListener('pointerleave', () => {
      if (!container.contains(doc.activeElement) || !doc.activeElement?.matches(':focus-visible')) hide(spring.exitDelay ?? 0)
      else moveTo(/** @type {HTMLElement} */ (doc.activeElement).closest(items))
    }, options_)
    container.addEventListener('focusin', event => {
      const item = list().find(el => el.contains(/** @type {Node} */ (event.target)))
      if (item && item.matches(':focus-visible')) moveTo(item)
    }, options_)
    container.addEventListener('focusout', event => {
      if (!container.contains(/** @type {Node} */ (event.relatedTarget)) && !container.matches(':hover')) hide()
    }, options_)
  } else {
    const observer = new view.MutationObserver(sync)
    observer.observe(container, {subtree:true, attributes:true, childList:true, attributeFilter:['aria-pressed','aria-selected','aria-checked','aria-current']})
    events.signal.addEventListener('abort', () => observer.disconnect())
  }
  // A resize mid-move (a tab turning bold, a scrollbar appearing) retargets the spring
  // instead of snapping it, so the layer never jumps.
  const resize = new view.ResizeObserver(() => {
    if (current?.isConnected) moveTo(current, !frame)
    else sync()
  })
  resize.observe(container)
  // Items that resize on their own (a magnifying Dock icon) keep the layer on them.
  for (const el of list()) resize.observe(el)
  events.signal.addEventListener('abort', () => resize.disconnect())
  reduced.addEventListener('change', () => current && moveTo(current, true), options_)
  sync()

  return {
    sync,
    destroy() {
      events.abort()
      view.cancelAnimationFrame(frame)
      view.clearTimeout(hideTimer)
      layer.remove()
      container.classList.remove('ice-highlighted')
    }
  }
}
