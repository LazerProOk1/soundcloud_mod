// Adapted from vanilla-colorful 7d889614, MIT. See SOURCES.md and COLOR-LICENSE.txt.
import { parseHex } from './theme.js'
import { words } from './words.js'

/** @typedef {{ h:number, s:number, v:number }} HSV */
const clamp = (n, max = 1) => Math.min(max, Math.max(0, n))

/** Keep full precision until RGB output and preserve undefined channels on gray or black.
 * @param {string} hex @param {HSV} [previous] @returns {HSV} */
function hexToHsv(hex, previous) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
  const max = Math.max(r, g, b)
  const delta = max - Math.min(r, g, b)
  const sector = !delta ? 0 : max === r ? (g - b) / delta
    : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta
  return {
    h:delta ? 60 * (sector < 0 ? sector + 6 : sector) : previous?.h ?? 0,
    s:max ? delta / max * 100 : previous?.s ?? 0,
    v:max / 255 * 100
  }
}

/** @param {HSV} hsv */
function hsvToHex({h, s, v}) {
  h /= 60
  s /= 100
  v /= 100
  const sector = Math.floor(h)
  const i = sector % 6
  const b = v * (1 - s)
  const c = v * (1 - (h - sector) * s)
  const d = v * (1 - (1 - h + sector) * s)
  const rgb = [[v,c,b,b,d,v][i], [d,v,v,c,b,b][i], [b,b,d,v,v,c][i]]
  return '#' + rgb.map(n => Math.round(n * 255).toString(16).padStart(2, '0')).join('').toUpperCase()
}

/** @param {HTMLElement} root @param {string} hex @param {(hex:string)=>void} onInput */
export function mountSpectrum(root, hex, onInput) {
  if (!root?.ownerDocument || root.childElementCount || typeof onInput !== 'function') {
    throw new TypeError('Pass an empty element and an input callback to mountSpectrum().')
  }
  const controller = new AbortController()
  const wrapper = root.ownerDocument.createElement('div')
  wrapper.className = 'ice-spectrum'
  const say = words(root)
  const field = slider('ice-saturation', say.shade, 100)
  const hue = slider('ice-hue', say.hue, 360)
  let color
  /** @type {HSV} */
  let hsv

  function draw() {
    const {h, s, v} = hsv
    const tone = 'hsl(' + h + ' 100% 50%)'
    field.style.backgroundColor = tone
    field.style.color = color
    field.style.setProperty('--ice-x', s + '%')
    field.style.setProperty('--ice-y', (100 - v) + '%')
    field.setAttribute('aria-valuenow', String(Math.round(s)))
    field.setAttribute('aria-valuetext', `${say.saturation} ${Math.round(s)}%, ${say.brightness} ${Math.round(v)}%`)
    hue.style.color = tone
    hue.style.setProperty('--ice-x', h / 360 * 100 + '%')
    hue.setAttribute('aria-valuenow', String(Math.round(h)))
    hue.setAttribute('aria-valuetext', Math.round(h) + '°')
  }

  function set(value) {
    const next = parseHex(value)
    if (!next) throw new TypeError('Use a 3 or 6 digit HEX color for the spectrum.')
    if (next === color) return
    hsv = hexToHsv(next, hsv)
    color = next
    draw()
  }

  /** @param {Partial<HSV>} change */
  function move(change) {
    hsv = {...hsv, ...change}
    const before = color
    color = hsvToHex(hsv)
    draw()
    if (color !== before) onInput(color)
  }

  function slider(name, label, max) {
    const track = root.ownerDocument.createElement('div')
    track.className = name
    track.tabIndex = 0
    track.setAttribute('role', 'slider')
    track.setAttribute('aria-label', label)
    track.setAttribute('aria-valuemin', '0')
    track.setAttribute('aria-valuemax', String(max))
    const options = {signal:controller.signal}
    function point(event) {
      const {left, top, width, height} = track.getBoundingClientRect()
      if (!width || !height) return
      const x = clamp((event.clientX - left) / width)
      const y = clamp((event.clientY - top) / height)
      move(track === hue ? {h:x * 360} : {s:x * 100, v:Math.round(100 - y * 100)})
    }
    track.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return
      event.preventDefault()
      track.setPointerCapture(event.pointerId)
      track.focus({preventScroll:true})
      point(event)
    }, options)
    track.addEventListener('pointermove', event => {
      if (track.hasPointerCapture(event.pointerId)) point(event)
    }, options)
    track.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      const {h, s, v} = hsv
      const x = {ArrowLeft:-1, ArrowRight:1}[event.key]
      const y = {ArrowDown:-1, ArrowUp:1}[event.key]
      if (track === hue) {
        const step = x || y || {PageDown:5, PageUp:-5, Home:-100, End:100}[event.key]
        if (!step) return
        move({h:clamp(h + step * 3.6, 360)})
      } else if (x) move({s:clamp(s + x, 100)})
      else if (y) move({v:clamp(v + y, 100)})
      else return
      event.preventDefault()
    }, options)
    wrapper.append(track)
    return track
  }

  set(hex)
  root.append(wrapper)
  return {set, destroy() {
    controller.abort()
    wrapper.remove()
  }}
}
