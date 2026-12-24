// The Dock. By default a calm rail: nothing changes its size, one pill glides between the buttons and one marks the choice.
// data-ice-dock="magnify" brings Magic UI's growing icons back, MIT. See MAGIC-LICENSE.txt.
// https://github.com/magicuidesign/magicui/blob/1b6ac353c02eaff318a263b5a1a8dedd2f2c4b40/apps/www/registry/magicui/dock.tsx
import { mountHighlight } from './highlight.js'
import { speed } from './time.js'

export const dockMotion = {
  size: 40, magnification: 60, distance: 140,
  mass: .1, stiffness: 150, damping: 12
}

// Equivalent to useTransform(distanceCalc, [-distance, 0, distance], [size, magnification, size]).
export function dockSize(distance, {size = dockMotion.size, magnification = dockMotion.magnification, distance: range = dockMotion.distance} = {}) {
  return size + (magnification - size) * Math.max(0, 1 - Math.abs(distance) / range)
}

const {mass, damping, stiffness, size} = dockMotion
const delta = Math.sqrt(damping ** 2 - 4 * mass * stiffness)
const slow = (-damping + delta) / (2 * mass)
const fast = (-damping - delta) / (2 * mass)

/** Exact overdamped step. Preserve velocity when another item becomes the target.
 * @param {{x:number,v:number}} state @param {number} target @param {number} seconds */
export function dockStep({x, v}, target, seconds) {
  const a = (v - fast * (x - target)) / (slow - fast)
  const p = a * Math.exp(slow * seconds)
  const q = (x - target - a) * Math.exp(fast * seconds)
  return {x: target + p + q, v: slow * p + fast * q}
}

/** The rail. With `tips` the labels are the page's gliding tooltip; without it each button shows its own.
 * @param {HTMLElement} dock */
function mountRail(dock, tips) {
  const items = ':scope > :is(button,a)', doc = dock.ownerDocument
  // Colours or sections are one choice, so its mark glides too. Separate switches keep a mark of their own.
  const chosen = mountHighlight(dock, {items, mode:'value', className:'ice-dock-pill ice-dock-chosen'})
  const hover = mountHighlight(dock, {items, className:'ice-dock-pill'})
  const read = () => {
    dock.classList.toggle('ice-dock-choice', !!dock.querySelector(':scope > [aria-current]') || dock.querySelectorAll(':scope > [aria-pressed]').length > 1)
    if (tips) for (const el of /** @type {NodeListOf<HTMLElement>} */ (dock.querySelectorAll(items + '[aria-label]:not([data-ice-tip])'))) el.dataset.iceTip = ''
  }
  const observer = new doc.defaultView.MutationObserver(read)
  observer.observe(dock, {childList:true, subtree:true, attributes:true, attributeFilter:['aria-pressed', 'aria-current']})
  dock.classList.toggle('ice-dock-tips', tips)
  read()
  return () => {
    observer.disconnect()
    chosen.destroy()
    hover.destroy()
    dock.classList.remove('ice-dock-tips', 'ice-dock-choice')
  }
}

/** @param {HTMLElement} dock @param {{magnification?:number, distance?:number, tips?:boolean}} [options] A magnification makes the icons grow. */
export function mountDock(dock, {tips = false, ...tuning} = {}) {
  if (dock.dataset.iceDock !== 'magnify' && !tuning.magnification) return mountRail(dock, tips)
  const shape = {...dockMotion, ...tuning}
  const view = dock.ownerDocument.defaultView
  const reduced = view.matchMedia('(prefers-reduced-motion: reduce)')
  const items = Array.from(dock.querySelectorAll(':scope > :is(button,a)'), el => ({el, x:size, v:0, target:size}))
  const events = new AbortController()
  const options = {signal:events.signal, passive:true}
  let frame = 0, last = 0
  function reset() {
    view.cancelAnimationFrame(frame)
    frame = 0
    for (const item of items) {
      item.x = item.target = size
      item.v = 0
      item.el.style.removeProperty('--ice-icon')
    }
  }
  function tick(now) {
    frame = 0
    if (!dock.isConnected || reduced.matches || dock.closest('.still')) return reset()
    const seconds = Math.max(0, now - last) / speed(dock) / 1000
    last = now
    let moving = false
    for (const item of items) {
      Object.assign(item, dockStep(item, item.target, seconds))
      if (Math.abs(item.v) < .1 && Math.abs(item.x - item.target) < .01) {
        item.x = item.target
        item.v = 0
      } else moving = true
      item.el.style.setProperty('--ice-icon', item.x.toFixed(2) + 'px')
    }
    if (moving) frame = view.requestAnimationFrame(tick)
  }
  function follow(mouseX) {
    if (reduced.matches || dock.closest('.still')) return reset()
    for (const item of items) {
      const bounds = item.el.getBoundingClientRect()
      item.target = dockSize(mouseX - bounds.x - bounds.width / 2, shape)
    }
    if (!frame) {
      last = view.performance.now()
      frame = view.requestAnimationFrame(tick)
    }
  }
  const leave = () => follow(Infinity)
  dock.addEventListener('pointermove', e => {
    if (e.pointerType !== 'touch') follow(e.clientX)
  }, options)
  dock.addEventListener('focusin', e => {
    if (!e.target.matches(':focus-visible')) return
    const box = e.target.getBoundingClientRect()
    follow(box.left + box.width / 2)
  }, options)
  dock.addEventListener('focusout', leave, options)
  dock.addEventListener('pointerleave', leave, options)
  dock.addEventListener('pointercancel', reset, options)
  reduced.addEventListener('change', reset, options)
  view.addEventListener('blur', reset, options)
  return () => {
    events.abort()
    reset()
  }
}
