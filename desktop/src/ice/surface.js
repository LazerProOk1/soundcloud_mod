// Ice materials: solid, gloss, clear, acrylic and glass. The look lives in surface.css; this module only
// switches the attribute and adds optional edge refraction to a glass layer. See CATALOG.md.

/** @typedef {'solid'|'gloss'|'clear'|'acrylic'|'glass'} Surface */
/** @type {Surface[]} */
export const surfaces = ['solid', 'gloss', 'clear', 'acrylic', 'glass']

/**
 * Switch every floating surface inside root at once. Pass null to return the components to their own look.
 * @param {HTMLElement} root @param {Surface|null} mode
 */
export function setSurface(root, mode) {
  if (mode == null) return void root.removeAttribute('data-ice-surface')
  if (!surfaces.includes(mode)) throw new RangeError('Surface must be one of: ' + surfaces.join(', '))
  root.dataset.iceSurface = mode
}

/** Refraction needs SVG filters inside backdrop-filter, which only Chromium renders. */
export function refractionSupported() {
  const brands = /** @type {any} */ (navigator).userAgentData?.brands
  return !!brands?.some(brand => /Chromium/.test(brand.brand)) &&
    CSS.supports('backdrop-filter', 'url(#a) blur(1px)') &&
    !matchMedia('(prefers-reduced-transparency: reduce)').matches
}

let serial = 0
/**
 * Bend the backdrop near the edges of a glass layer, like a thick lens. The displacement map is drawn
 * once per size; nothing runs per frame. Use it on one or two large layers, not on every menu.
 * The element still needs data-ice-surface="glass" on itself or an ancestor; elsewhere it is ignored.
 * @param {HTMLElement} el
 * @param {{bezel?:number, strength?:number}} [options] bezel: width of the bent rim in px; strength: max shift in px.
 * @returns {() => void}
 */
export function mountRefraction(el, {bezel = 14, strength = 18} = {}) {
  if (!refractionSupported()) return () => {}
  const doc = el.ownerDocument
  const id = 'ice-refract-' + ++serial
  const ns = 'http://www.w3.org/2000/svg'
  const svg = doc.createElementNS(ns, 'svg')
  svg.setAttribute('aria-hidden', 'true')
  svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'
  svg.innerHTML = `<filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feImage result="map" preserveAspectRatio="none"/>
    <feDisplacementMap in="SourceGraphic" in2="map" scale="${strength * 2}" xChannelSelector="R" yChannelSelector="G"/>
  </filter>`
  doc.body.append(svg)
  const image = svg.querySelector('feImage')
  const canvas = doc.createElement('canvas')
  let size = ''
  let frame = 0
  function draw() {
    const box = el.getBoundingClientRect()
    const w = Math.round(box.width), h = Math.round(box.height)
    if (!w || !h || size === w + 'x' + h) return
    size = w + 'x' + h
    const radius = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2)
    canvas.width = w
    canvas.height = h
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'))
    const data = ctx.createImageData(w, h)
    const hx = w / 2, hy = h / 2
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      // Signed distance to the rounded rectangle and its outward normal.
      const px = x + .5 - hx, py = y + .5 - hy
      const qx = Math.abs(px) - (hx - radius), qy = Math.abs(py) - (hy - radius)
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0)
      const outside = Math.hypot(ox, oy)
      const depth = radius - outside - Math.min(Math.max(qx, qy), 0)
      let nx = 0, ny = 0
      if (outside > 0) { nx = ox / outside; ny = oy / outside } else if (qx > qy) nx = 1; else ny = 1
      nx *= Math.sign(px); ny *= Math.sign(py)
      const bend = depth < bezel ? (1 - Math.max(depth, 0) / bezel) ** 2 : 0
      const i = (y * w + x) * 4
      data.data[i] = 128 - nx * bend * 127
      data.data[i + 1] = 128 - ny * bend * 127
      data.data[i + 2] = 128
      data.data[i + 3] = 255
    }
    ctx.putImageData(data, 0, 0)
    image.setAttribute('href', canvas.toDataURL())
    image.setAttribute('width', String(w))
    image.setAttribute('height', String(h))
  }
  const observer = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw) })
  observer.observe(el)
  draw()
  el.style.setProperty('--ice-refract-filter', `url(#${id})`)
  el.classList.add('ice-refracting')
  return () => {
    observer.disconnect()
    cancelAnimationFrame(frame)
    el.classList.remove('ice-refracting')
    el.style.removeProperty('--ice-refract-filter')
    svg.remove()
  }
}

/**
 * Live glare on glass controls. Buttons matching the selector get .ice-glare when the pointer first reaches
 * them (so re-rendered markup works too), and a soft light follows the pointer (surface.css draws it). One delegated listener; work happens at most once per frame,
 * and only while the pointer moves over a control inside a glass surface.
 * @param {HTMLElement} root @param {string} [selector]
 * @returns {() => void}
 */
export const glareTargets = '.ice-hover, .ice-button, .ice-dock, .ice-dock > button, .ice-dock > a, .ice-popover, .ice-toast, .ice-material, .ice-glass'
export function mountGlare(root, selector = glareTargets) {
  const match = `.ice-glare, .ice-glare-edge, ${selector}`
  /** The light is laid over the element, so that one must be positioned. Asked and not set in the styles: they would beat a class of the project in a layer.
   * @param {HTMLElement} el */
  const seat = el => {
    el.removeAttribute('data-ice-seat')
    el.toggleAttribute('data-ice-seat', root.ownerDocument.defaultView.getComputedStyle(el).position === 'static')
  }
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(selector))) el.classList.add('ice-glare')
  /** @type {HTMLElement[]} */
  let targets = []
  let x = 0, y = 0, frame = 0
  const paint = () => {
    frame = 0
    for (const target of targets) {
      const box = target.getBoundingClientRect()
      target.style.setProperty('--ice-gx', (x - box.left).toFixed(1) + 'px')
      target.style.setProperty('--ice-gy', (y - box.top).toFixed(1) + 'px')
    }
  }
  /** @param {PointerEvent} event */
  const move = event => {
    // Every lit element under the pointer follows it: a button and the Dock around it move together.
    const before = targets
    targets = []
    let el = /** @type {HTMLElement|null} */ (/** @type {Element} */ (event.target).closest?.(match))
    while (el && root.contains(el)) {
      targets.push(el)
      el = /** @type {HTMLElement|null} */ (el.parentElement?.closest(match) ?? null)
    }
    // Buttons light their edge in every material; everything else only where the material can catch light.
    if (!targets[0]?.closest('[data-ice-surface=glass], [data-ice-surface=gloss], [data-ice-surface=acrylic]')) targets = targets.filter(el => el.matches('.ice-button, .ice-glare-edge'))
    for (const target of targets) if (!before.includes(target)) {
      if (target.matches(selector)) target.classList.add('ice-glare')
      seat(target)
    }
    x = event.clientX
    y = event.clientY
    frame ||= requestAnimationFrame(paint)
  }
  root.addEventListener('pointermove', move, {passive:true})
  root.addEventListener('pointerdown', move, {passive:true})
  return () => {
    root.removeEventListener('pointermove', move)
    root.removeEventListener('pointerdown', move)
    cancelAnimationFrame(frame)
  }
}
