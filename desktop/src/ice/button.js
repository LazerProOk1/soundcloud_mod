// Button states: busy(button, work) and hold to confirm. See CATALOG.md.
import { motionAllowed, springTo } from './spring.js'
import { words } from './words.js'

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const rays = /* @__PURE__ */ (() => Array.from({length:12}, (_, n) => `<line x1="12" y1="2.6" x2="12" y2="6.4" transform="rotate(${n * 30} 12 12)" style="--ice-ray:${n}"/>`).join(''))()
const layer = `<svg class="rays" viewBox="0 0 24 24">${rays}</svg><svg class="tick" viewBox="0 0 24 24"><path pathLength="1" d="m5 12.5 4.5 4.5L19 7.5"/></svg><svg class="cross" viewBox="0 0 24 24"><path d="M12 6v7.5m0 4v.01"/></svg>`

/** What a button is busy with. @type {WeakMap<HTMLElement, {promise:Promise<any>, clear:()=>void}>} */
const runs = new WeakMap()
/**
 * Show progress inside the button while the work runs, then a tick. The button keeps its width and focus;
 * further clicks are ignored until the tick has gone, and a second call gets the promise of the first.
 * After an error the button can be pressed again at once. Quick work (under 120 ms) goes straight to the tick.
 * @template T
 * @param {HTMLElement} button
 * @param {Promise<T> | (() => T | Promise<T>)} work
 * @param {{busy?:string, done?:string, error?:string}} [labels] What a screen reader hears.
 * @returns {Promise<T|undefined>} The result of the work. An error is shown on the button and thrown again.
 */
export function busy(button, work, {busy = words(button).busy, done = words(button).done, error = words(button).error} = {}) {
  const before = runs.get(button)
  if (before && button.dataset.iceState !== 'error') return before.promise
  before?.clear()
  const doc = button.ownerDocument
  button.style.setProperty('--ice-state-ink', doc.defaultView.getComputedStyle(button).color)
  const box = doc.createElement('span')
  box.className = 'ice-state ice-layer'
  box.innerHTML = layer
  for (const svg of box.children) svg.setAttribute('aria-hidden', 'true')
  const live = Object.assign(doc.createElement('span'), {className:'ice-sr', textContent:busy})
  live.setAttribute('role', 'status')
  box.append(live)
  const block = event => { event.preventDefault(); event.stopImmediatePropagation() }
  button.addEventListener('click', block, true)
  button.setAttribute('aria-busy', 'true')
  button.append(box)
  box.getBoundingClientRect()
  button.dataset.iceState = 'busy'
  const start = performance.now()
  let timer = 0
  const clear = () => {
    clearTimeout(timer)
    if (runs.get(button)?.clear === clear) runs.delete(button)
    button.removeEventListener('click', block, true)
    delete button.dataset.iceState
    box.remove()
    button.style.removeProperty('--ice-state-ink')
  }
  const settle = async (state, text) => {
    // Once the rays are visible, let them turn long enough to be read.
    const spent = performance.now() - start
    if (spent > 120 && spent < 480) await wait(480 - spent)
    button.dataset.iceState = state
    const mark = /** @type {any} */ (box.querySelector(state === 'done' ? '.tick' : '.cross'))
    springTo(mark, 1, p => ({scale:String(.7 + .3 * p)}), {stiffness:300, damping:26})
    live.textContent = text
    button.removeAttribute('aria-busy')
    if (state === 'error') button.removeEventListener('click', block, true)
    timer = setTimeout(() => {
      delete button.dataset.iceState
      button.removeEventListener('click', block, true)
      timer = setTimeout(clear, 150)
    }, state === 'error' ? 1400 : 1000)
  }
  const run = async () => { try {
    const result = await (typeof work === 'function' ? work() : work)
    settle('done', done)
    return result
  } catch (reason) {
    settle('error', error)
    if (motionAllowed(button)) button.animate({translate:['0', '-4px', '4px', '-2px', '0']}, {duration:260, easing:'ease-out'})
    throw reason
  } }
  const promise = run()
  runs.set(button, {promise, clear})
  return promise
}

/**
 * Hold to confirm. The button fires "ice-hold" after it was held for the given time with the pointer, Space or
 * Enter. A short press explains itself. Assistive technology that sends a plain click confirms at once.
 * @param {HTMLElement} button @param {{duration?:number, hint?:string}} [options]
 */
export function mountHold(button, {duration = Number(button.dataset.iceHold) || 700, hint = button.dataset.iceHint || words(button).hold} = {}) {
  const doc = button.ownerDocument
  const events = new AbortController(), signal = events.signal
  const fill = Object.assign(doc.createElement('span'), {className:'ice-hold ice-layer'})
  const note = Object.assign(doc.createElement('span'), {className:'ice-hold-hint ice-layer', textContent:hint})
  fill.setAttribute('aria-hidden', 'true')
  note.setAttribute('aria-hidden', 'true')
  button.append(fill, note)
  button.setAttribute('aria-description', hint + words(button).confirm)
  /** @type {Animation|null} */
  let motion = null
  let holding = false, manual = false, hintTimer = 0
  const steps = [{clipPath:'inset(0 100% 0 0)'}, {clipPath:'inset(0 0% 0 0)'}]
  const confirm = () => button.dispatchEvent(new CustomEvent('ice-hold', {bubbles:true}))
  function start() {
    if (holding || button.dataset.iceState || button.matches(':disabled,[aria-disabled=true]')) return
    holding = manual = true
    clearTimeout(hintTimer)
    button.removeAttribute('data-ice-hinting')
    motion ??= fill.animate(steps, {duration, easing:'linear', fill:'both'})
    motion.playbackRate = 1
    motion.play()
    motion.onfinish = () => {
      if (!holding) return void reset()
      holding = false
      reset()
      confirm()
    }
  }
  function reset() { motion?.cancel(); motion = null }
  function stop() {
    if (!holding) return
    holding = false
    if (!motion) return
    const held = Number(motion.currentTime ?? 0)
    motion.playbackRate = -3
    motion.play()
    if (held < 250) {
      button.dataset.iceHinting = ''
      hintTimer = setTimeout(() => button.removeAttribute('data-ice-hinting'), 1100)
    }
  }
  button.addEventListener('pointerdown', event => { if (event.button === 0) start() }, {signal})
  for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) button.addEventListener(type, stop, {signal})
  button.addEventListener('contextmenu', event => event.preventDefault(), {signal})
  button.addEventListener('keydown', event => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); if (!event.repeat) start() } }, {signal})
  button.addEventListener('keyup', event => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); stop() } }, {signal})
  button.addEventListener('click', event => {
    if (!manual && event.detail === 0) confirm()
    manual = false
  }, {signal})
  return {destroy() {
    events.abort()
    clearTimeout(hintTimer)
    reset()
    fill.remove()
    note.remove()
    button.removeAttribute('data-ice-hinting')
    button.removeAttribute('aria-description')
  }}
}
