// A line between two panels that can be pulled. Keys and roles follow the window splitter of the ARIA Authoring
// Practices. The width lives in aria-valuenow. See CATALOG.md.
import { follow } from './spring.js'

/** @param {HTMLElement} grip role="separator" with aria-controls on the panel it sizes, aria-valuemin, aria-valuemax. */
export function mountGrip(grip) {
  const doc = grip.ownerDocument, view = doc.defaultView, events = new AbortController(), {signal} = events
  const panel = doc.getElementById(grip.getAttribute('aria-controls') ?? '')
  if (!panel) return {destroy() {}}
  // A line across, between two panels one above the other, changes the height.
  const flat = grip.getAttribute('aria-orientation') === 'horizontal', side = flat ? 'height' : 'width'
  const min = () => Number(grip.getAttribute('aria-valuemin')) || 160, max = () => Number(grip.getAttribute('aria-valuemax')) || 480
  const clamp = value => Math.max(min(), Math.min(max(), value)), real = () => panel.getBoundingClientRect()[side]
  // The sidebar gets its width from the shell around it.
  const app = panel.matches('.ice-side') ? /** @type {HTMLElement} */ (panel.closest('.ice-app')) : null
  let size = Number(grip.getAttribute('aria-valuenow')) || real()
  const first = size
  function paint(value) {
    if (app) app.style.setProperty('--ice-side-w', value + 'px')
    else { panel.style[side] = value + 'px'; panel.style.flex = `0 0 ${value}px` }
  }
  // Keys, a double press and the way back from past the limit go on a spring; under the hand the line is the hand's.
  const spring = follow(grip, {size}, now => paint(now.size), {stiffness:300, damping:30})
  function hold(value) { size = value; grip.setAttribute('aria-valuenow', String(Math.round(clamp(value)))); spring.to({size}, {instant:true}) }
  function glide(value) { size = value; grip.setAttribute('aria-valuenow', String(Math.round(value))); spring.to({size}) }
  const tell = () => grip.dispatchEvent(new CustomEvent('ice-change', {bubbles:true, detail:{value:Math.round(size)}}))
  if (!grip.hasAttribute('tabindex')) grip.tabIndex = 0
  if (!grip.hasAttribute('aria-orientation')) grip.setAttribute('aria-orientation', 'vertical')
  hold(clamp(size))

  /** The panel may stand before the line or after it, so the same pull makes it wider or narrower. */
  const sign = () => grip.compareDocumentPosition(panel) & view.Node.DOCUMENT_POSITION_PRECEDING ? 1 : -1
  /** @type {{at:number, size:number, id:number}|null} */
  let pull = null
  grip.addEventListener('pointerdown', event => {
    if (event.button) return
    grip.setPointerCapture(event.pointerId)
    pull = {at:flat ? event.clientY : event.clientX, size, id:event.pointerId}
    grip.dataset.pulled = ''
    doc.documentElement.style.cursor = flat ? 'row-resize' : 'col-resize'
  }, {signal})
  grip.addEventListener('pointermove', event => {
    if (!pull) return
    const want = pull.size + ((flat ? event.clientY : event.clientX) - pull.at) * sign(), stop = clamp(want)
    // Past the limit it still gives a little, so the hand feels the end instead of a dead line.
    hold(want === stop ? want : stop + Math.sign(want - stop) * Math.min(18, Math.abs(want - stop) * .18))
  }, {signal})
  function release() {
    if (!pull) return
    const moved = Math.round(pull.size) !== Math.round(clamp(size))
    pull = null
    delete grip.dataset.pulled
    doc.documentElement.style.cursor = ''
    glide(clamp(size))
    if (moved) tell()
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) grip.addEventListener(type, release, {signal})
  function to(value) { if (Math.round(clamp(value)) === Math.round(size)) return; glide(clamp(value)); tell() }
  grip.addEventListener('dblclick', () => to(first), {signal})
  grip.addEventListener('keydown', event => {
    const by = (event.shiftKey ? 64 : 16) * sign(), step = (flat ? {ArrowUp:-by, ArrowDown:by} : {ArrowLeft:-by, ArrowRight:by})[event.key]
    if (step) to(size + step)
    else if (event.key === 'Home') to(min())
    else if (event.key === 'End') to(max())
    else if (event.key === 'Enter') to(first)
    else return
    event.preventDefault()
  }, {signal})
  return {destroy() { events.abort(); spring.stop(); doc.documentElement.style.cursor = '' }}
}
