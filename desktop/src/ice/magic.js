// Magic UI (MIT), revision 1b6ac353. See SOURCES.md and MAGIC-LICENSE.txt.

/** Render the two text layers of an Interactive Hover Button. @param {string} label */
export function hoverLabel(label) {
  if (typeof label !== 'string' || !label.trim()) throw new TypeError('Expected a non-empty button label.')
  const text = label.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return `<span class="ice-hover-base"><span class="ice-hover-dot"></span><span class="ice-hover-text">${text}</span></span>
    <span class="ice-hover-next" aria-hidden="true"><span>${text}</span>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
    </span>`
}

/**
 * Mount Magic Card's gradient mode on a container and its future children.
 * @param {HTMLElement | Document} root
 * @returns {() => void} Unmount and clear any current highlight.
 */
export function mountMagicCards(root) {
  const doc = /** @type {Document} */ (root.ownerDocument ?? root)
  const view = doc.defaultView
  if (!view) throw new TypeError('Mount Magic Card in a browser document.')
  const reduced = view.matchMedia('(prefers-reduced-motion: reduce)')
  const events = new AbortController()
  const options = {signal:events.signal, passive:true}
  /** @type {HTMLElement | null} */
  let active = null

  function reset() {
    if (!active) return
    active.style.removeProperty('--ice-pointer')
    active = null
  }

  /** @param {PointerEvent} event */
  function updatePointerPosition(event) {
    if (reduced.matches || event.pointerType === 'touch' || !(event.target instanceof view.Element)) return
    const card = event.target.closest('.ice-magic')
    if (active !== card) reset()
    if (!(card instanceof view.HTMLElement) || !root.contains(card) || card.closest('.still')) return
    const rect = card.getBoundingClientRect()
    card.style.setProperty('--ice-pointer', `${event.clientX - rect.left}px ${event.clientY - rect.top}px`)
    active = card
  }

  /** Grow the hover fill from the dot wherever the label centres it. @param {Event} event */
  function measureDot(event) {
    if (!(event.target instanceof view.Element)) return
    const button = event.target.closest('.ice-hover')
    const dot = button?.querySelector('.ice-hover-dot')
    if (!dot || !root.contains(button)) return
    const box = button.getBoundingClientRect()
    const mark = dot.getBoundingClientRect()
    if (box.width) button.style.setProperty('--ice-dot', (mark.left + mark.width / 2 - box.left).toFixed(1) + 'px')
  }

  root.addEventListener('pointerover', measureDot, options)
  root.addEventListener('focusin', measureDot, options)
  root.addEventListener('pointerdown', measureDot, options)
  root.addEventListener('pointerover', updatePointerPosition, options)
  root.addEventListener('pointermove', updatePointerPosition, options)
  root.addEventListener('pointerout', event => {
    const next = event.relatedTarget
    if (active && (!(next instanceof view.Node) || !active.contains(next))) reset()
  }, options)
  root.addEventListener('pointercancel', reset, options)
  view.addEventListener('blur', reset, options)
  doc.addEventListener('visibilitychange', reset, options)
  reduced.addEventListener('change', reset, options)
  return () => {
    events.abort()
    reset()
  }
}
