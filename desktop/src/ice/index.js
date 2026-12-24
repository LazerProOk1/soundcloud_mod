import { bindControls } from './animate.js'
import { mountMagicCards, hoverLabel } from './magic.js'
import { mountDock } from './dock.js'
import { parseHex, themeTokens, darkPage, applyTokens, styles } from './theme.js'
import { mountPresets } from './presets.js'
import { mountHold } from './button.js'
import { mountParts } from './parts.js'
import { mountIcons } from './icons.js'
import { mountLive } from './live.js'
import { mountData } from './data.js'
import { mountCharts } from './chart.js'
import { mountSheets } from './sheet.js'
import { mountSelect } from './select.js'
import { mountDate } from './calendar.js'
import { mountPages } from './pager.js'
import { mountCode } from './code.js'
import { mountGrip } from './grip.js'
import { springEase } from './spring.js'
import { setSurface, mountRefraction, mountGlare } from './surface.js'

export { controlMotion } from './animate.js'
export { dockMotion, mountDock } from './dock.js'
export { hoverLabel } from './magic.js'
export { themeTokens, darkPage, styles } from './theme.js'
export { mountHighlight, highlightMotion } from './highlight.js'
export { transitionTheme } from './transition.js'
export { mountSpectrum } from './spectrum.js'
export { easing, presets, enter, exit, motionAllowed, mountPopover, toast, mountTabs, mountDisclosure, reveal, countTo, ticker, mountPresets } from './presets.js'
export { busy, mountHold } from './button.js'
export { setRange, openDialog, mountPalette, moveList } from './parts.js'
export { tableOf } from './data.js'
export { setChart } from './chart.js'
export { setDate } from './calendar.js'
export { icon, icons, flows, playIcon, restIcon, swapIcon } from './icons.js'
export { burst, rollTo, togglePanel, easeHeight, mountMagnetic, setCopy, liveMotion } from './live.js'
export { springTo, springStop, springEase, follow } from './spring.js'
export { surfaces, setSurface, mountRefraction, refractionSupported, mountGlare, glareTargets } from './surface.js'

export const motion = { duration:320, easing:'cubic-bezier(0.3, 0.06, 0.21, 1)' }
const named = 'button:is([role=switch],[role=checkbox],[role=radio])'
/** A radio in a row of tabs has words inside and looks like a tab: mountTabs moves it, here it only takes part in the form. */
const selector = named + ':not([data-ice-tabs] > *, .ice-tabs > *)'
const available = ':enabled:not([aria-disabled=true])'
/** What a control showed when it was mounted: a form goes back to it. @type {WeakMap<Element, string>} */
const initial = new WeakMap()
const peers = button => [...button.closest('[role=radiogroup]').querySelectorAll('button[role=radio]')]

/** The style nearest to an element: its own attribute or an ancestor's. */
const styleOf = root => root.closest('[data-ice-style]')?.dataset.iceStyle === 'strict' ? 'strict' : 'soft'

/** The sign in a [data-ice-theme-toggle] button shows where a press leads. */
function signs(root) {
  for (const sign of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-ice-theme-toggle] [data-ice-icon]'))) {
    const name = /** @type {HTMLElement} */ (sign.closest('[data-tone]'))?.dataset.tone === 'dark' ? 'sun' : 'moon'
    if (sign.dataset.iceIcon !== name) sign.dataset.iceIcon = name
  }
}

/** @typedef {{theme?:'light'|'dark'|'system', panel?:string, accent?:string, light?:string, dark?:string}} Colors */
/** What each root was asked to show, to follow the system later. @type {WeakMap<HTMLElement, Colors>} */
const chosen = new WeakMap()
const darkSystem = view => view.matchMedia('(prefers-color-scheme: dark)')
/**
 * Colors of a page from its own color and one accent. `theme` takes the page color from `light` or `dark`;
 * with 'system' a mounted root also follows the system later. Without `dark` it is made from the accent. `panel` sets the page color itself.
 * @param {HTMLElement} root @param {Colors} colors
 */
export function setTheme(root, colors = {}) {
  // 'ink' is the colour of the text. The strict style has no accent of its own, so this is what it starts with.
  const {accent = styleOf(root) === 'strict' ? 'ink' : '#3366E6'} = colors
  const {theme = 'light', light = '#FFFFFF', dark = darkPage(accent)} = colors
  if (!['light', 'dark', 'system'].includes(theme)) throw new RangeError('Theme must be light, dark or system.')
  const {panel = theme === 'dark' || (theme === 'system' && darkSystem(root.ownerDocument.defaultView).matches) ? dark : light} = colors
  const bg = parseHex(panel)
  const primary = accent === 'ink' ? bg && themeTokens(bg, bg).ink : parseHex(accent)
  if (!bg || !primary) throw new TypeError('Use a 3 or 6 digit HEX color for panel and accent, or ink for the accent.')
  const tokens = themeTokens(bg, primary, styleOf(root))
  applyTokens(root, tokens)
  signs(root)
  chosen.set(root, colors)
  return tokens
}

/**
 * Switch the density, shape and use of colour: 'soft' (default) or 'strict' (strict.css).
 * The colours chosen earlier stay; only the tones derived from them are computed again.
 * @param {HTMLElement} root @param {import('./theme.js').Style} style
 */
export function setStyle(root, style) {
  if (!styles.includes(style)) throw new RangeError('Style must be one of: ' + styles.join(', '))
  root.dataset.iceStyle = style
  for (const node of [root, .../** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-tone]'))]) {
    const own = chosen.get(node)
    if (own && (!own.accent || own.accent === 'ink')) { setTheme(node, own); continue }
    const panel = parseHex(node.style.getPropertyValue('--panel')), accent = parseHex(node.style.getPropertyValue('--accent'))
    if (panel && accent) applyTokens(node, themeTokens(panel, accent, styleOf(node)))
  }
}

function prepare(root) {
  for (const button of root.querySelectorAll(named)) {
    if (!button.hasAttribute('type')) button.type = 'button'
    if (!initial.has(button)) initial.set(button, button.getAttribute('aria-checked') ?? 'false')
  }
  for (const button of root.querySelectorAll(selector)) {
    const role = button.getAttribute('role')
    if (role === 'radio' && !button.closest('[role=radiogroup]')) {
      throw new TypeError('Wrap radio buttons in a named role="radiogroup".')
    }
    button.classList.add('control', role)
    if (!button.hasAttribute('aria-checked')) button.setAttribute('aria-checked', 'false')
    if (!button.querySelector('i')) {
      if (!button.hasAttribute('aria-label') && button.textContent.trim()) {
        button.setAttribute('aria-label', button.textContent.trim())
      }
      button.innerHTML = role === 'checkbox'
        ? '<i><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 12 5 5L20 6"/></svg></i>'
        : '<i></i>'
    }
  }
  for (const group of root.querySelectorAll('[role=radiogroup]')) {
    const radios = [...group.querySelectorAll('button[role=radio]')]
    const enabled = radios.filter(item => item.matches(available))
    const current = enabled.find(item => item.getAttribute('aria-checked') === 'true') || enabled[0]
    for (const item of radios) item.tabIndex = item === current ? 0 : -1
  }
  for (const button of root.querySelectorAll('button.ice-hover')) {
    if (!button.hasAttribute('type')) button.type = 'button'
    if (!button.querySelector('.ice-hover-base')) button.innerHTML = hoverLabel(button.textContent)
  }
}

function handleClick(event) {
  const button = event.target.closest(selector)
  if (!button?.matches(available)) return
  const checked = button.getAttribute('aria-checked') === 'true'
  if (button.getAttribute('role') === 'radio') {
    if (checked) return
    for (const item of peers(button)) {
      item.setAttribute('aria-checked', String(item === button))
      item.tabIndex = item === button ? 0 : -1
    }
  } else button.setAttribute('aria-checked', String(!checked))
  button.dispatchEvent(new CustomEvent('ice-change', {
    bubbles:true, detail:{checked:!checked, value:button.value}
  }))
}

/** Switches, ticks and radios with a name take part in a form like native ones. */
function handleFormData(event) {
  for (const button of event.target.querySelectorAll(named)) {
    if (button.name && button.matches(available) && button.getAttribute('aria-checked') === 'true') event.formData.append(button.name, button.value || 'on')
  }
}
function handleReset(event) {
  const buttons = [...event.target.querySelectorAll(named)]
  // A handler of the page may still cancel the reset.
  queueMicrotask(() => {
    if (event.defaultPrevented) return
    for (const button of buttons) {
      button.setAttribute('aria-checked', initial.get(button) ?? 'false')
      if (button.getAttribute('role') === 'radio') button.tabIndex = initial.get(button) === 'true' ? 0 : -1
    }
    for (const group of new Set(buttons.map(button => button.closest('[role=radiogroup]')))) {
      const radios = group ? [...group.querySelectorAll('button[role=radio]')].filter(item => item.matches(available)) : []
      if (radios.length && !radios.some(item => item.tabIndex === 0)) radios[0].tabIndex = 0
    }
  })
}

function handleArrow(event) {
  const button = event.target
  if (!button.matches(selector) || button.getAttribute('role') !== 'radio') return
  const step = {ArrowUp:-1, ArrowLeft:-1, ArrowRight:1, ArrowDown:1}[event.key]
  if (!step) return
  event.preventDefault()
  const items = peers(button).filter(item => item.matches(available))
  const next = items[(items.indexOf(button) + step + items.length) % items.length]
  next?.focus()
  next?.click()
}

/** @typedef {Colors & {rate?:number, enabled?:boolean, controlled?:boolean, style?:'soft'|'strict', surface?:string, watch?:boolean}} IceOptions */
/** Mount once. With watch:true markup added later (lists, routes, framework re-renders) is picked up by itself;
 * otherwise mount after rendering. In controlled mode the host owns ARIA state and color tokens.
 * @param {HTMLElement} root @param {IceOptions} options */
export function mountIce(root, options = {}) {
  if (!root?.ownerDocument) throw new TypeError('Pass an element to mountIce().')
  const {rate = 1, enabled = true, controlled = false, watch = false} = options
  if (!Number.isFinite(rate) || rate <= 0) throw new RangeError('Rate must be a positive number.')
  if (options.style) setStyle(root, options.style)
  if (!controlled) setTheme(root, options)
  if (options.surface) setSurface(root, options.surface)
  root.classList.add('ice-ui')
  root.classList.toggle('still', !enabled)
  root.style.setProperty('--time', motion.duration / rate + 'ms')
  root.style.setProperty('--curve', motion.easing)
  prepare(root)
  const icons = mountIcons(root), live = mountLive(root), presets = mountPresets(root), parts = mountParts(root), data = mountData(root), charts = mountCharts(root), sheets = mountSheets(root)
  root.style.setProperty('--ice-dialog-spring', springEase({stiffness:150, damping:25}).easing)
  root.style.setProperty('--ice-lift-spring', springEase({stiffness:300, damping:26}).easing)
  const release = [bindControls(root), mountMagicCards(root), icons, live, presets, parts, data, charts, sheets, mountGlare(root, options.glare)]
  /** One list per kind: an element may be a Dock and refract the light. @type {Map<string, Map<Element, () => void>>} */
  const kinds = new Map()
  const add = (selector, mount) => {
    if (!kinds.has(selector)) kinds.set(selector, new Map())
    const mounted = /** @type {Map<Element, () => void>} */ (kinds.get(selector))
    for (const [el, dispose] of mounted) if (!root.contains(el)) { dispose(); mounted.delete(el) }
    for (const el of root.querySelectorAll(selector)) if (!mounted.has(el)) mounted.set(el, mount(/** @type {HTMLElement} */ (el)))
  }
  function scan() {
    add('[data-ice-refract]', el => mountRefraction(el))
    add('.ice-dock', el => mountDock(el, {tips:true}))
    add('[data-ice-hold]', el => mountHold(el).destroy)
    add('.ice-field select:not([data-ice-native]), select[data-ice-search]', el => mountSelect(/** @type {any} */ (el)).destroy)
    add('[data-ice-date]', el => mountDate(el).destroy)
    add('[data-ice-pages]', el => mountPages(el).destroy)
    add('input[data-ice-code]', el => mountCode(/** @type {any} */ (el)).destroy)
    add('.ice-grip', el => mountGrip(el).destroy)
  }
  scan()
  // The parts above bring icons of their own.
  icons.scan()
  release.push(() => kinds.forEach(mounted => mounted.forEach(dispose => dispose())))
  if (watch) {
    const observer = new MutationObserver(records => {
      if (!records.some(record => [...record.addedNodes, ...record.removedNodes].some(node => node.nodeType === 1))) return
      prepare(root)
      signs(root)
      icons.scan()
      live.scan()
      presets.scan()
      parts.scan()
      data.scan()
      charts.scan()
      sheets.scan()
      scan()
    })
    observer.observe(root, {childList:true, subtree:true})
    release.push(() => observer.disconnect())
  }
  if (!controlled) {
    root.addEventListener('click', handleClick)
    root.addEventListener('keydown', handleArrow)
    root.addEventListener('reset', handleReset)
    const system = darkSystem(root.ownerDocument.defaultView), change = () => {
      const colors = chosen.get(root)
      if (colors?.theme === 'system' && !colors.panel) setTheme(root, colors)
    }
    system.addEventListener('change', change)
    release.push(() => system.removeEventListener('change', change))
  }
  root.addEventListener('formdata', handleFormData)
  return () => {
    root.removeEventListener('click', handleClick)
    root.removeEventListener('keydown', handleArrow)
    root.removeEventListener('reset', handleReset)
    root.removeEventListener('formdata', handleFormData)
    release.forEach(dispose => dispose())
  }
}
