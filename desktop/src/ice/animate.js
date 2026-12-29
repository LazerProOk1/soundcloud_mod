// Port of Animate UI's Radix controls (MIT, 38b91776). See SOURCES.md and ANIMATE-LICENSE.txt.

/**
 * Unit-mass spring, sampled every 10 ms for CSS linear() and the motion inspector.
 * @param {number} stiffness @param {number} damping @param {number} duration
 */
function spring(stiffness, damping, duration) {
  const decay = damping / 2
  const frequency = Math.sqrt(stiffness - decay * decay)
  const steps = duration / 10
  const samples = Array.from({length: steps + 1}, (_, i) => {
    if (i === steps) return 1
    const time = i / 100
    const phase = frequency * time
    const offset = Math.cos(phase) + decay / frequency * Math.sin(phase)
    return Number((1 - Math.exp(-decay * time) * offset).toFixed(5))
  })
  return {
    duration, stiffness, damping,
    easing: `linear(${samples.join(',')})`,
    /** @param {number} progress */
    at(progress) {
      if (progress <= 0) return 0
      if (progress >= 1) return 1
      const position = progress * steps
      const i = Math.floor(position)
      return samples[i] + (samples[i + 1] - samples[i]) * (position - i)
    }
  }
}

export const controlMotion = {
  switch: /* @__PURE__ */ spring(300, 25, 730),
  radio: /* @__PURE__ */ spring(200, 22, 790),
  // The original waits 200 ms before the stroke. By then the eye has gone on, so here it starts with the fill.
  checkbox: {duration: 220, delay: 40, easing: 'ease-out'}
}

/**
 * Bind motion only. The owner of a control updates aria-checked.
 * @param {HTMLElement} root
 * @returns {() => void}
 */
export function bindControls(root) {
  const doc = root.ownerDocument
  const events = new AbortController()
  const options = {signal: events.signal, passive: true}
  const tokens = {
    '--ice-thumb-ease': controlMotion.switch.easing,
    '--ice-thumb-ms': controlMotion.switch.duration,
    '--ice-dot-ease': controlMotion.radio.easing,
    '--ice-dot-ms': controlMotion.radio.duration,
    '--ice-check-ms': controlMotion.checkbox.duration,
    '--ice-check-delay': controlMotion.checkbox.delay,
    '--ice-check-ease': controlMotion.checkbox.easing
  }
  for (const [name, value] of Object.entries(tokens)) root.style.setProperty(name, String(value))
  const checks = root.querySelectorAll('.control.checkbox svg path:not([pathLength])')
  for (const check of checks) check.setAttribute('pathLength', '1')

  /** @type {Element | null} */
  let pressed = null
  function release() {
    pressed?.removeAttribute('data-ice-pressed')
    pressed = null
  }
  /** @param {PointerEvent | KeyboardEvent} event */
  function press(event) {
    if (!(event.target instanceof doc.defaultView.Element)) return
    const button = event.target.closest('.ice-ui .control.switch:enabled:not([aria-disabled=true])')
    if (!button || !root.contains(button)) return
    release()
    pressed = button
    button.setAttribute('data-ice-pressed', '')
  }
  root.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0) press(event)
  }, options)
  root.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.repeat) press(event)
  }, options)
  doc.addEventListener('keyup', event => {
    if (event.key === 'Enter') release()
  }, options)
  doc.addEventListener('pointerup', release, options)
  doc.addEventListener('pointercancel', release, options)
  root.addEventListener('focusout', event => {
    if (event.target === pressed) release()
  }, options)
  doc.defaultView.addEventListener('blur', release, options)
  return () => {
    events.abort()
    release()
    for (const check of checks) check.removeAttribute('pathLength')
    for (const name of Object.keys(tokens)) root.style.removeProperty(name)
  }
}
