// Pages of a long list. The attributes are the state: data-ice-pages is how many, data-ice-page is the one on screen.
// The row always has the same number of places, so nothing slides away from under the pointer. See CATALOG.md.
import { mountHighlight } from './highlight.js'
import { words } from './words.js'

/** What stands in the row: numbers, and 0 for a gap. @param {number} page @param {number} total @param {number} places Odd, 5 or more. */
export function pageRow(page, total, places = 7) {
  if (total <= places) return Array.from({length:total}, (_, i) => i + 1)
  const edge = places - 2, around = (places - 5) / 2
  if (page <= edge - around) return [...Array.from({length:edge}, (_, i) => i + 1), 0, total]
  if (page > total - edge + around) return [1, 0, ...Array.from({length:edge}, (_, i) => total - edge + 1 + i)]
  return [1, 0, ...Array.from({length:places - 4}, (_, i) => page - around + i), 0, total]
}

/** @param {HTMLElement} nav Marked data-ice-pages. With data-ice-href="?page=*" the numbers are links. */
export function mountPages(nav) {
  const doc = nav.ownerDocument, view = doc.defaultView, events = new AbortController(), {signal} = events, say = words(nav)
  const number = new Intl.NumberFormat(/** @type {HTMLElement|null} */ (nav.closest('[lang]'))?.lang || 'en')
  nav.classList.add('ice-pages')
  if (!nav.hasAttribute('aria-label')) nav.setAttribute('aria-label', say.pages)
  const total = () => Math.max(1, Number(nav.dataset.icePages) || 1), page = () => Math.min(total(), Math.max(1, Number(nav.dataset.icePage) || 1))
  let places = 7, drawn = ''
  function item(to, name, inside, off = false) {
    const el = doc.createElement(nav.dataset.iceHref && !off ? 'a' : 'button')
    if (el instanceof view.HTMLAnchorElement) el.href = nav.dataset.iceHref.replace('*', String(to))
    else { el.type = 'button'; el.disabled = off }
    el.dataset.page = String(to)
    el.setAttribute('aria-label', name)
    el.append(inside)
    return el
  }
  // The two arrows live as long as the row, so their icons are drawn once.
  const signs = ['chevron-left', 'chevron-right'].map(name => { const el = doc.createElement('i'); el.dataset.iceIcon = name; return el })
  function draw() {
    const now = page(), all = total(), key = [now, all, places, nav.dataset.iceHref].join()
    if (key === drawn) return
    drawn = key
    const active = /** @type {HTMLElement|null} */ (nav.contains(doc.activeElement) ? doc.activeElement : null), side = active?.dataset.side
    const back = item(now - 1, say.previousPage, signs[0], now === 1), next = item(now + 1, say.nextPage, signs[1], now === all)
    back.dataset.side = 'back'; next.dataset.side = 'next'
    const row = pageRow(now, all, places).map(to => {
      if (!to) return Object.assign(doc.createElement('span'), {textContent:'…', ariaHidden:'true'})
      const el = item(to, `${say.page} ${number.format(to)}`, number.format(to))
      if (to === now) el.setAttribute('aria-current', 'page')
      return el
    })
    nav.replaceChildren(...nav.querySelectorAll(':scope > .ice-highlight'), back, ...row, next)
    if (active) (side && !/** @type {any} */ (nav.querySelector(`[data-side=${side}]`)).disabled ? /** @type {HTMLElement} */ (nav.querySelector(`[data-side=${side}]`)) : /** @type {HTMLElement} */ (nav.querySelector('[aria-current]'))).focus({preventScroll:true})
  }
  const mark = mountHighlight(nav, {mode:'value', items:':scope > [data-page]', selected:'[aria-current=page]', spring:{stiffness:350, damping:35}})
  nav.addEventListener('click', event => {
    const target = /** @type {HTMLElement|null} */ (/** @type {Element} */ (event.target).closest('[data-page]'))
    if (!target || target.hasAttribute('aria-current')) return
    // A new tab, a new window: the browser knows better.
    if (target.matches('a') && (event.metaKey || event.ctrlKey || event.shiftKey)) return
    const change = new CustomEvent('ice-change', {bubbles:true, cancelable:true, detail:{value:Number(target.dataset.page)}})
    nav.dataset.icePage = target.dataset.page
    nav.dispatchEvent(change)
    if (change.defaultPrevented) event.preventDefault()
  }, {signal})
  const state = new MutationObserver(draw)
  state.observe(nav, {attributes:true, attributeFilter:['data-ice-pages', 'data-ice-page', 'data-ice-href']})
  // On a narrow place the row is shorter. The parent says how much room there is, the row itself only takes what it needs.
  const room = new view.ResizeObserver(() => { const next = nav.parentElement && nav.parentElement.clientWidth < 400 ? 5 : 7; if (next !== places) { places = next; draw() } })
  if (nav.parentElement) room.observe(nav.parentElement)
  draw()
  return {destroy() { events.abort(); state.disconnect(); room.disconnect(); mark.destroy(); nav.replaceChildren() }}
}
