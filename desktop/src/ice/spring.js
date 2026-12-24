// The motion core: springs that can be interrupted. Constants come from the ported components, see SOURCES.md.
import { highlightStep } from './highlight.js'
import { speed } from './time.js'
export { speed } from './time.js'

/** Reduced motion, `.still` on an ancestor or a hidden document turn motion off. @param {Element} el */
export function motionAllowed(el) {
  const view = el.ownerDocument.defaultView
  return !view.matchMedia('(prefers-reduced-motion: reduce)').matches && !el.closest('.still') && !el.ownerDocument.hidden
}

/** @typedef {{stiffness?:number, damping?:number, mass?:number}} Spring */
const FRAME = 1 / 60
/** Sample a spring from {x, v} to a target, one point per 60 Hz frame. */
function travel(at, to, {stiffness = 300, damping = 30, mass = 1}, rest) {
  const unit = {stiffness:stiffness / mass, damping:damping / mass}
  const path = [at]
  while (path.length < 240 && (Math.abs(at.x - to) > rest || Math.abs(at.v) > rest * 20)) path.push(at = highlightStep(at, to, FRAME, unit))
  path.push({x:to, v:0})
  return path
}
/** The same spring as a CSS easing, for transitions. @param {Spring} spring */
export function springEase(spring) {
  const path = travel({x:0, v:0}, 1, spring, .002)
  return {duration:Math.round((path.length - 1) * FRAME * 1000), easing:`linear(${path.map(p => +p.x.toFixed(4)).join(',')})`}
}

/** @type {WeakMap<Element, Map<string, {animation:Animation, now:()=>{x:number, v:number}}>>} */
const runs = new WeakMap()
/** Drop a running spring and return to the plain styles. */
export function springStop(el, slot = 'main') {
  runs.get(el)?.get(slot)?.animation.cancel()
  runs.get(el)?.delete(slot)
}
/**
 * Move an element between two states, 0 and 1. `frame(p)` turns the progress into styles; p may pass 1 on a
 * bouncy spring. Calling it again mid-way starts from the current place with the current velocity, so a menu
 * closed while it opens turns around instead of jumping. The browser plays the samples, not JavaScript.
 * @param {HTMLElement} el @param {0|1} to @param {(p:number)=>Keyframe} frame
 * @param {Spring & {from?:number, velocity?:number, rest?:number, slot?:string, done?:()=>void}} [options]
 *   `done` runs when the target is reached, before the styles of the animation are released.
 * @returns {Promise<boolean>} false when another call took over.
 */
export function springTo(el, to, frame, {from, velocity = 0, rest = .002, slot = 'main', done, ...spring} = {}) {
  let slots = runs.get(el)
  if (!slots) runs.set(el, slots = new Map())
  const before = slots.get(slot)
  if (!motionAllowed(el)) {
    springStop(el, slot)
    done?.()
    return Promise.resolve(true)
  }
  const start = before && from === undefined ? before.now() : {x:from ?? 1 - to, v:velocity}
  const path = travel(start, to, spring, rest)
  const step = FRAME * 1000 * speed(el)
  const animation = el.animate(path.map(p => frame(p.x)), {duration:step * (path.length - 1), fill:'both', id:'ice-spring'})
  const run = {animation, now() {
    const at = Math.min(path.length - 1, Number(animation.currentTime ?? 0) / step), i = Math.floor(at), next = path[Math.min(i + 1, path.length - 1)]
    return {x:path[i].x + (next.x - path[i].x) * (at - i), v:path[i].v}
  }}
  slots.set(slot, run)
  before?.animation.cancel()
  return animation.finished.then(() => {
    if (slots.get(slot) === run) slots.delete(slot)
    done?.()
    animation.cancel()
    return true
  }, () => false)
}

/**
 * Values that keep chasing a moving target (a pointer, a tooltip, a digit), with their velocity.
 * @template {Record<string, number>} T
 * @param {HTMLElement} el Decides about reduced motion and speed. @param {T} start @param {(values:T)=>void} paint
 * @param {Spring & {rest?:number}} [spring]
 */
export function follow(el, start, paint, {stiffness = 300, damping = 30, mass = 1, rest = .02} = {}) {
  const view = el.ownerDocument.defaultView, unit = {stiffness:stiffness / mass, damping:damping / mass}
  const keys = Object.keys(start), goal = {...start}
  const state = Object.fromEntries(keys.map(key => [key, {x:start[key], v:0}]))
  const values = () => /** @type {T} */ (Object.fromEntries(keys.map(key => [key, state[key].x])))
  let frame = 0, last = 0, rate = 1
  /** @type {(()=>void)|undefined} */
  let onRest
  function tick(now) {
    frame = 0
    const seconds = Math.min(.064, Math.max(0, now - last) / 1000) / rate
    last = now
    let moving = false
    for (const key of keys) {
      const next = highlightStep(state[key], goal[key], seconds, unit)
      const still = Math.abs(next.v) < rest * 10 && Math.abs(next.x - goal[key]) < rest
      state[key] = still ? {x:goal[key], v:0} : next
      moving ||= !still
    }
    paint(values())
    if (moving) frame = view.requestAnimationFrame(tick)
    else onRest?.()
  }
  return {
    values,
    /** @param {Partial<T>} next @param {{instant?:boolean, rest?:()=>void}} [options] */
    to(next, {instant = false, rest:after} = {}) {
      Object.assign(goal, next)
      onRest = after
      if (instant || !motionAllowed(el)) {
        for (const key of Object.keys(next)) state[key] = {x:goal[key], v:0}
        paint(values())
        if (!frame) after?.()
      } else if (!frame) {
        rate = speed(el)
        last = view.performance.now()
        frame = view.requestAnimationFrame(tick)
      }
    },
    stop() { view.cancelAnimationFrame(frame); frame = 0 }
  }
}
