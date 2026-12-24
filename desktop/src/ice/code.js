// A code from a message: one real input under a row of cells, so typing, pasting, autofill of a phone and forms work as
// in any field. The technique is known from input-otp by Guilherme Rodz (MIT); the code is written for Ice. See CATALOG.md.
import { motionAllowed, springTo } from './spring.js'

/** @param {HTMLInputElement} input Marked data-ice-code, its maxlength is the number of cells. */
export function mountCode(input) {
  const doc = input.ownerDocument, events = new AbortController(), {signal} = events
  const length = input.maxLength > 0 ? input.maxLength : 6, group = Number(input.dataset.iceGroup) || 0
  const digits = input.inputMode !== 'text'
  const box = doc.createElement('span'), cells = Array.from({length}, () => { const cell = doc.createElement('i'); cell.append(doc.createElement('b')); return cell })
  box.className = 'ice-code'
  input.before(box)
  box.append(...cells, input)
  cells.forEach((cell, i) => { cell.setAttribute('aria-hidden', 'true'); if (group && i && i % group === 0) cell.dataset.gap = '' })
  // The limit is ours: with its own the browser would cut "123-456" before the dash is taken out.
  input.removeAttribute('maxlength')
  const clean = text => (digits ? text.replace(/\D/g, '') : text.replace(/\s/g, '')).slice(0, length)
  let shown = '', sent = ''
  function draw() {
    const value = clean(input.value)
    if (value !== input.value) input.value = value
    cells.forEach((cell, i) => {
      const next = value[i] ?? ''
      if (cell.textContent !== next) {
        cell.firstChild.textContent = next
        if (next && motionAllowed(input)) springTo(/** @type {HTMLElement} */ (cell.firstChild), 1, p => ({scale:String(.6 + .4 * p), opacity:Math.min(1, Math.max(0, p * 2))}), {stiffness:380, damping:22, from:0, slot:'pop'})
      }
      cell.toggleAttribute('data-now', doc.activeElement === input && i === Math.min(value.length, length - 1))
      cell.toggleAttribute('data-all', doc.activeElement === input && value.length > 0 && input.selectionStart === 0 && input.selectionEnd === value.length)
    })
    shown = value
  }
  const last = () => { if (input.selectionStart === input.selectionEnd && input.selectionEnd !== input.value.length) input.setSelectionRange(input.value.length, input.value.length) }
  input.addEventListener('input', () => {
    draw()
    if (shown.length < length) { sent = ''; input.removeAttribute('aria-invalid') }
    else if (sent !== shown) { sent = shown; input.dispatchEvent(new CustomEvent('ice-change', {bubbles:true, detail:{value:shown}})) }
  }, {signal})
  for (const type of ['focus', 'blur']) input.addEventListener(type, draw, {signal})
  doc.addEventListener('selectionchange', () => { if (doc.activeElement === input) { last(); draw() } }, {signal})
  input.form?.addEventListener('reset', () => setTimeout(draw), {signal})
  // A wrong code: the row shakes its head once and waits for a new one.
  const wrong = new MutationObserver(() => {
    if (input.getAttribute('aria-invalid') !== 'true') return
    sent = ''
    if (motionAllowed(input)) box.animate({translate:['0', '-7px', '6px', '-4px', '2px', '0']}, {duration:380, easing:'ease-out'})
    input.select()
  })
  wrong.observe(input, {attributes:true, attributeFilter:['aria-invalid']})
  draw()
  return {destroy() { events.abort(); wrong.disconnect(); input.maxLength = length; box.before(input); box.remove() }}
}
