// Magic UI Animated Theme Toggler, circle variant (MIT, 1b6ac353).
// See SOURCES.md for the original component, registry CSS and MAGIC-LICENSE.txt.
import { pace } from './time.js'

/** @type {WeakMap<Document, () => void>} */
const active = new WeakMap()

/** @param {DOMRect} rect @param {number} width @param {number} height */
function circlePaths(rect, width, height) {
  const x = rect.left + rect.width / 2
  const y = rect.top + rect.height / 2
  const point = `${100 * x / width}% ${100 * y / height}%`
  const maxRadius = Math.hypot(Math.max(x, width - x), Math.max(y, height - y))
  // CSS circle radii are percentages of the snapshot's normalized diagonal.
  const radius = 100 * maxRadius / (Math.hypot(width, height) / Math.SQRT2)
  return [`circle(0% at ${point})`, `circle(${radius}% at ${point})`]
}

/**
 * Reveal a new theme from the trigger. Keep the application update synchronous.
 * `fade` keeps the browser's crossfade for changes that keep the tone, such as a new accent.
 * @param {HTMLElement} trigger
 * @param {() => void} apply
 * @param {'circle'|'fade'} [shape]
 * @returns {Promise<void>}
 */
export async function transitionTheme(trigger, apply, shape = 'circle') {
  const doc = trigger.ownerDocument
  const view = doc.defaultView
  const root = doc.documentElement
  active.get(doc)?.()
  const reduced = view?.matchMedia('(prefers-reduced-motion: reduce)')
  const still = () => reduced?.matches || trigger.closest('.still')
  if (!view || !trigger.isConnected || doc.hidden || still() ||
      !doc.startViewTransition || !root.animate || !view.innerWidth || !view.innerHeight) {
    apply()
    return
  }

  const duration = (shape === 'fade' ? 260 : 560) * pace(trigger)
  if (duration <= 0) {
    apply()
    return
  }
  const clipPath = circlePaths(trigger.getBoundingClientRect(), view.innerWidth, view.innerHeight)
  // Only override the browser's default crossfade for our own transition.
  const sheet = doc.createElement('style')
  sheet.textContent = shape === 'fade' ? `
    html[data-ice-theme-vt]::view-transition { pointer-events:none }
    html[data-ice-theme-vt]::view-transition-group(root) { animation-duration:${duration}ms }
    html[data-ice-theme-vt]::view-transition-old(root),
    html[data-ice-theme-vt]::view-transition-new(root) {
      animation-duration:${duration}ms; animation-timing-function:cubic-bezier(.4,0,.2,1)
    }` : `
    html[data-ice-theme-vt]::view-transition { pointer-events:none }
    html[data-ice-theme-vt]::view-transition-old(root),
    html[data-ice-theme-vt]::view-transition-new(root) { animation:none; mix-blend-mode:normal }
    html[data-ice-theme-vt]::view-transition-group(root) { animation-duration:${duration}ms }
    html[data-ice-theme-vt]::view-transition-new(root) { clip-path:${clipPath[0]} }`

  let transition, animation, applied = false, failed = false
  function commit() {
    if (applied) return
    applied = true
    try {
      apply()
    } catch (error) {
      failed = true
      throw error
    }
  }
  const observer = new view.MutationObserver(() => { if (still()) interrupt() })
  /* While a view transition runs, the browser hit-tests every pointer event to the root element, so a click
     right after a theme change would be lost. A press ends the transition at once, and the click that follows
     goes to the control under the pointer. */
  function press(event) {
    if (event.target !== root) return
    interrupt()
    const retarget = click => {
      if (click.target !== root) return
      click.stopImmediatePropagation()
      click.preventDefault()
      // The snapshot can stay on screen until the next frame: look again until the page is hit-tested.
      let tries = 0
      const deliver = () => {
        const hit = doc.elementFromPoint(click.clientX, click.clientY)
        if (hit === root && tries++ < 4) return view.requestAnimationFrame(deliver)
        if (!hit || hit === root || hit === doc.body) return
        const field = hit.closest('input, textarea, select, [contenteditable]')
        if (field) field.focus()
        else hit.click()
      }
      deliver()
    }
    doc.addEventListener('click', retarget, {capture:true, once:true})
    view.setTimeout(() => doc.removeEventListener('click', retarget, true), 1000)
  }
  function cleanup() {
    if (active.get(doc) !== interrupt) return
    active.delete(doc)
    doc.removeEventListener('pointerdown', press, true)
    observer.disconnect()
    reduced.removeEventListener('change', interrupt)
    animation?.cancel()
    sheet.remove()
    delete root.dataset.iceThemeVt
  }
  function interrupt() {
    transition?.skipTransition()
    cleanup()
    // skipTransition still schedules the update. Commit now so a later click wins.
    commit()
  }

  active.set(doc, interrupt)
  try {
    root.dataset.iceThemeVt = 'active'
    doc.head.append(sheet)
    if (!sheet.sheet) return commit()
    reduced.addEventListener('change', interrupt)
    doc.addEventListener('pointerdown', press, true)
    for (let el = trigger; el; el = el.parentElement) {
      observer.observe(el, {attributes:true, attributeFilter:['class']})
    }
    transition = doc.startViewTransition(commit)
    const reveal = transition.ready.then(() => {
      if (active.get(doc) !== interrupt || shape === 'fade') return
      animation = root.animate({clipPath}, {
        // A slow start keeps the edge visible near the trigger; the end eases into the corners.
        duration, easing:'cubic-bezier(.65,0,.35,1)', fill:'forwards', pseudoElement:'::view-transition-new(root)'
      })
    })
    await Promise.all([reveal, transition.finished, transition.updateCallbackDone])
  } catch (error) {
    if (failed) throw error
    // A skipped or unsupported snapshot must never prevent the requested update.
    interrupt()
  } finally {
    cleanup()
  }
}
