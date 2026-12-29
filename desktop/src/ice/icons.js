// Icons that move. Put <i data-ice-icon="bell"></i> into a button; change the attribute and one drawing turns into another.
// The drawings and their motion are in icon-set.js, the way one flows into another in flow.js.
import { follow, motionAllowed, speed, springEase } from './spring.js'
import { crossed, flows, icons } from './icon-set.js'
import { flow, measure } from './flow.js'
export { icons, flows } from './icon-set.js'

let masks = 0
/** $ in a drawing becomes a number: a mask needs an id of its own in every icon on the page. */
const shapes = name => icons[name][0].includes('$') ? icons[name][0].replaceAll('$', String(++masks)) : icons[name][0]
const svg = name => `<svg class="ice-icon" viewBox="0 0 24 24" aria-hidden="true" data-of="${name}">${shapes(name)}</svg>`
/** Markup of an animated icon for template strings. @param {keyof icons} name */
export function icon(name) {
  if (!icons[name]) throw new RangeError('Icon must be one of: ' + Object.keys(icons).join(', '))
  return `<i data-ice-icon="${name}">${svg(name)}</i>`
}

/** One WAAPI animation per moving part. @param {SVGElement} part */
function play(part, motion, rate, live = false) {
  const {origin = 'center', at, time = .3, delay = 0, spring, x, y, d, draw, top, height, ease:curve = 'ease-in-out', loop, ...plain} = motion
  const steps = Math.max(...Object.values(motion).filter(Array.isArray).map(v => v.length), 2)
  const held = !Object.entries(motion).some(([key, value]) => Array.isArray(value) && key !== 'at' && key !== 'spring')
  const start = {rotate:0, scale:1, opacity:1, x:0, y:0}
  const value = (key, v, i) => Array.isArray(v) ? v[Math.min(i, v.length - 1)] : i ? v : start[key]
  const px = v => typeof v === 'number' ? v + 'px' : v
  if (draw) part.setAttribute('pathLength', '1')
  const frames = Array.from({length:held ? 2 : steps}, (_, i) => {
    /** @type {Record<string, any>} */
    const frame = {transformOrigin:origin}
    if (x !== undefined || y !== undefined) frame.translate = `${px(value('x', x ?? 0, i))} ${px(value('y', y ?? 0, i))}`
    for (const [key, v] of Object.entries(plain)) frame[key] = key === 'rotate' ? value(key, v, i) + 'deg' : value(key, v, i)
    if (draw) Object.assign(frame, {strokeDasharray:'1 1', strokeDashoffset:String(1 - value('draw', draw, i))})
    // Geometry animates where the browser supports it (d is Chromium and Firefox) and stays put elsewhere.
    if (height !== undefined) frame.height = (Array.isArray(height) ? value('height', height, i) : i ? height : part.getAttribute('height')) + 'px'
    if (top !== undefined) frame.y = value('top', top, i) + 'px'
    if (d) frame.d = `path("${Array.isArray(d) ? value('d', d, i) : i ? d : part.getAttribute('d')}")`
    if (at) frame.offset = at[i]
    return frame
  })
  const ease = spring ? springEase({stiffness:spring[0], damping:spring[1]}) : {duration:time * 1000, easing:'linear'}
  // The curve belongs to every step, not to the whole: a bell slows down at each end of its swing.
  if (!spring) for (const frame of frames) frame.easing = curve
  const forever = !held && (loop || live)
  return {held, forever, animation:part.animate(frames, {...ease, iterations:forever ? Infinity : 1, duration:ease.duration * rate, delay:delay * 1000 * rate, fill:held ? 'both' : 'backwards', id:'ice-icon'})}
}

/** @type {WeakMap<Element, {held:boolean, forever:boolean, animation:Animation}[]>} */
const playing = new WeakMap()
const isLive = el => el.dataset.iceLive !== undefined
/** Follows aria-expanded: a sign of a state, not only a movement. */
const byState = el => icons[el.dataset.iceIcon]?.[2] === 'open'
/** Shows what a press does, so it stays still under the pointer. */
const byPress = el => icons[el.dataset.iceIcon]?.[2] === 'press'
/** Play an icon from code: ring the bell when a message arrives.
 * @param {Element} el The [data-ice-icon] element. @param {boolean} [atOnce] Show the end of a held motion without the way to it. */
export function playIcon(el, atOnce = false) {
  const icon = /** @type {HTMLElement} */ (el), motion = icons[icon.dataset.iceIcon]?.[1], live = isLive(icon)
  // Without motion a state still has to be seen.
  if (!motionAllowed(el)) atOnce = true
  if (!motion || (atOnce && !byState(icon))) return
  // While one icon turns into another, the next motion waits for its own drawing.
  const drawn = /** @type {any} */ (el.firstElementChild)?.dataset.of
  if (drawn && drawn !== icon.dataset.iceIcon) return
  const now = playing.get(el) ?? [], busy = now.some(({animation, held}) => held || animation.playState === 'running')
  if (busy && (!live || now.every(({held, forever}) => held || forever))) {
    for (const {animation, held, forever} of now) {
      if (held) { animation.updatePlaybackRate(1); animation.play(); if (atOnce) animation.finish() }
      else if (forever) animation.effect?.updateTiming({iterations:Infinity})
    }
    return
  }
  for (const {animation} of now) animation.cancel()
  const rate = speed(el)
  // An icon of a project may name a part that stands still.
  const parts = /** @type {SVGElement[]} */ ([...el.querySelectorAll('[data-m]')]).filter(part => motion[part.dataset.m])
  playing.set(el, parts.map(part => play(part, motion[part.dataset.m], rate, live)))
  if (atOnce) for (const {animation, held} of playing.get(el)) if (held) animation.finish()
}
/** Let a held icon return and a repeating one finish its round. A one-shot motion always finishes. */
export function restIcon(el) {
  if (isLive(/** @type {HTMLElement} */ (el))) return
  for (const {animation, held, forever} of playing.get(el) ?? []) {
    if (held) { animation.updatePlaybackRate(-1); animation.play(); if (!motionAllowed(el)) animation.finish() }
    else if (forever && animation.playState === 'running') animation.effect?.updateTiming({iterations:(animation.effect.getComputedTiming().currentIteration ?? 0) + 1})
  }
}

/** Where an icon is on its way from one drawing to another. @type {WeakMap<Element, {from:string, to:string, run:{to:Function, stop:()=>void, now?:Function}, settle:()=>void}>} */
const moving = new WeakMap()
/** Resting drawings, measured once. @type {Map<string, any>} */
const drawings = new Map()
const draw = name => { const holder = document.createElement('i'); holder.innerHTML = svg(name); return /** @type {SVGSVGElement} */ (holder.firstElementChild) }

/** Start a flow, or turn a running one. Returns false when the two drawings have nothing in common. */
function change(el, from, to) {
  const old = /** @type {SVGSVGElement} */ (el.firstElementChild)
  let now = moving.get(el)
  if (now && !el.firstElementChild?.querySelector('[data-flow]')) now = undefined
  if (now && (to === now.to || to === now.from)) {
    now.run.to(to === now.to, now.settle)
    return true
  }
  const settle = () => {
    const name = el.dataset.iceIcon, last = el.firstElementChild, next = draw(name)
    moving.delete(el)
    last?.querySelector('[data-keep] > path')?.setAttribute('d', next.querySelector('path')?.getAttribute('d') ?? '')
    last?.querySelector('[data-keep] > path')?.removeAttribute('data-flow')
    if (last?.querySelector('[data-keep]')) last.setAttribute('data-of', name)
    else {
      playing.delete(el)
      el.replaceChildren(next)
    }
    if (isLive(el)) playIcon(el)
  }
  if (crossed(from, to)) {
    // The line and the gap under it grow together.
    const next = draw(to.endsWith('-off') ? to : from), lines = /** @type {SVGPathElement[]} */ ([...next.querySelectorAll('[data-slash]')]), out = to.endsWith('-off')
    const paint = ({n}) => lines.forEach(line => { line.dataset.flow = ''; line.style.strokeDasharray = `${Math.max(0, n)} 2`; line.style.opacity = n < .02 ? '0' : '1' })
    const run = follow(el, {n:out ? 0 : 1}, paint, {stiffness:210, damping:24, rest:.004})
    paint({n:out ? 0 : 1})
    el.replaceChildren(next)
    const state = {from, to, settle, run:{to:(forward, rest) => run.to({n:forward === out ? 1 : 0}, {rest}), stop:run.stop}}
    moving.set(el, state)
    state.run.to(true, settle)
    return true
  }
  if (!flows(from, to)) return false
  if (!drawings.has(to)) {
    const probe = draw(to)
    el.append(probe)
    const drawing = measure(probe)
    probe.remove()
    if (!drawing) return false
    drawings.set(to, drawing)
  }
  const start = now?.run.now?.() ?? measure(old), goal = drawings.get(to)
  if (!start) return false
  now?.run.stop()
  let path = /** @type {SVGPathElement|null} */ (old.querySelector('[data-keep] > path'))
  if (!path) {
    const sheet = /** @type {SVGSVGElement} */ (old.cloneNode(false))
    path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    path.setAttribute('fill', goal.fill)
    if (goal.width) path.setAttribute('stroke-width', goal.width)
    sheet.append(path)
    el.replaceChildren(sheet)
    playing.delete(el)
  }
  path.dataset.flow = ''
  const run = flow(el, path, start, goal)
  moving.set(el, {from, to, run, settle})
  run.to(true, settle)
  return true
}

/**
 * Change one icon into another. Icons of one family (play and pause, plus and close, loader and answer) flow into each
 * other on a spring that can be turned around half-way; the rest go out to a point and come in from a point.
 */
export function swapIcon(el, name) {
  if (!icons[name]) return
  const from = el.dataset.iceDrawn, old = el.firstElementChild
  el.dataset.iceIcon = name
  el.dataset.iceDrawn = name
  // Nobody sees a hidden one change, and it has no place to be measured at.
  const moves = old && motionAllowed(el) && el.getClientRects().length > 0
  if (moves && change(el, from, name)) return
  moving.get(el)?.run.stop()
  moving.delete(el)
  playing.delete(el)
  const set = () => {
    if (el.dataset.iceIcon !== name) return
    playing.delete(el)
    el.innerHTML = svg(name)
    if (isLive(el)) playIcon(el)
  }
  if (!moves) return set()
  const time = 170 * speed(el)
  old.animate([{scale:'1', rotate:'0deg', opacity:1}, {scale:'.2', rotate:'40deg', opacity:0}], {duration:time, easing:'ease-in', fill:'forwards'}).finished.then(() => {
    set()
    const {duration, easing} = springEase({stiffness:260, damping:24})
    el.firstElementChild?.animate([{scale:'.2', rotate:'-40deg', opacity:0}, {scale:'1', rotate:'0deg', opacity:1}], {duration:duration * speed(el), easing})
  }, set)
}

/** What is mounted, to draw an icon whose name was not known yet. @type {Set<{root:HTMLElement, scan:() => void}>} */
const mounted = new Set()
/**
 * Icons of a project next to those of the kit: `addIcons({turntable:[shapes, {part: motion}, 'open' or 'press']})`. The shapes are the inside
 * of an <svg> on the 24×24 grid with data-m="part" on what moves. The same name again replaces the drawing, also one of the kit.
 * @param {Record<string, any>} drawn
 */
export function addIcons(drawn) {
  for (const [name, value] of Object.entries(drawn)) {
    if (!Array.isArray(value) || typeof value[0] !== 'string' || (value[1] && typeof value[1] !== 'object')) throw new TypeError(`Icon "${name}" must be [shapes, {part: motion}], where shapes are the inside of an <svg>.`)
    icons[name] = [value[0], value[1] ?? {}, ...value.slice(2)]
    drawings.delete(name)
  }
  for (const {root, scan} of mounted) {
    for (const el of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-ice-icon]'))) if (Object.hasOwn(drawn, el.dataset.iceDrawn ?? '')) {
      moving.get(el)?.run.stop()
      moving.delete(el)
      playing.delete(el)
      el.replaceChildren()
    }
    scan()
  }
}

const hosts = 'button, a, label, [role^=menuitem], [role=option], [data-ice-icons]'
/** Draw every <i data-ice-icon="name"> and move it when its button gets the pointer or the focus, or a press for those that show one. @param {HTMLElement} root */
export function mountIcons(root) {
  const events = new AbortController(), options = {signal:events.signal, passive:true}
  function scan() {
    for (const el of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-ice-icon]'))) {
      const name = el.dataset.iceIcon
      if (el.dataset.iceDrawn === name && el.firstElementChild) continue
      if (!icons[name]) { console.warn(`Ice: no icon "${name}"`); continue }
      // The name may have changed between icon() and the mount: what is drawn has to follow it.
      const drawn = /** @type {SVGElement|null} */ (el.firstElementChild)
      if (!drawn || (drawn.dataset.of && drawn.dataset.of !== name)) el.innerHTML = svg(name)
      el.dataset.iceDrawn = name
      if (!el.closest('[aria-hidden]')) el.setAttribute('aria-hidden', 'true')
      // The page may begin with an open section.
      if (byState(el) && el.closest(hosts)?.getAttribute('aria-expanded') === 'true') playIcon(el, true)
    }
    for (const el of root.querySelectorAll('[data-ice-icon][data-ice-live]')) playIcon(el)
  }
  const host = target => /** @type {Element|null} */ (target?.closest?.('[data-ice-icon]')?.closest(hosts) ?? target?.closest?.(hosts) ?? target?.closest?.('[data-ice-icon]'))
  // .ice-open covers its tile, so the pointer never reaches the icon on the cover. Buttons there keep their own.
  const cover = el => el.matches('.ice-tile > .ice-open') ? [...el.parentElement.querySelectorAll(':scope > .ice-cover [data-ice-icon]')].filter(item => !item.closest(hosts)?.parentElement.closest('.ice-cover')) : []
  const each = (el, run) => { for (const item of el.matches('[data-ice-icon]') ? [el] : [...el.querySelectorAll('[data-ice-icon]'), ...cover(el)]) run(item) }
  const cross = (event, run) => {
    const el = host(event.target)
    if (el && root.contains(el) && !(event.relatedTarget && el.contains(event.relatedTarget))) each(el, item => { if (!byState(item) && !byPress(item)) run(item) })
  }
  root.addEventListener('pointerover', event => { if (event.pointerType !== 'touch') cross(event, playIcon) }, options)
  root.addEventListener('pointerout', event => { if (event.pointerType !== 'touch') cross(event, restIcon) }, options)
  root.addEventListener('focusin', event => { if (event.target.matches(':focus-visible')) cross(event, playIcon) }, options)
  root.addEventListener('focusout', event => cross(event, restIcon), options)
  // A finger has no hover: play on the press and come back afterwards.
  root.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch') return
    cross(event, playIcon)
    setTimeout(() => cross(event, restIcon), 450)
  }, options)
  // A click is a mouse, a finger and a key alike. Caught on its way down: the handler of the button may stop it. A second press starts over.
  root.addEventListener('click', event => {
    const el = host(event.target)
    if (el && root.contains(el) && !el.matches('[aria-disabled=true]')) each(el, item => {
      if (!byPress(item)) return
      for (const {animation} of playing.get(item) ?? []) animation.cancel()
      playIcon(item)
    })
  }, {...options, capture:true})
  // Changing the attribute is enough to change the icon, from any framework.
  const observer = new MutationObserver(records => {
    for (const {target, attributeName} of records) {
      if (attributeName === 'aria-expanded') {
        const open = /** @type {Element} */ (target).getAttribute('aria-expanded') === 'true'
        each(target, item => { if (byState(item)) (open ? playIcon : restIcon)(item) })
        continue
      }
      const el = /** @type {HTMLElement} */ (target), name = el.dataset.iceIcon
      if (attributeName === 'data-ice-live') { (isLive(el) ? playIcon : restIcon)(el); continue }
      if (name && name !== el.dataset.iceDrawn) swapIcon(el, name)
    }
  })
  observer.observe(root, {subtree:true, attributes:true, attributeFilter:['data-ice-icon', 'data-ice-live', 'aria-expanded']})
  // Nothing starts in a hidden tab; repeating icons begin when it is shown.
  root.ownerDocument.addEventListener('visibilitychange', scan, options)
  const place = {root, scan}
  mounted.add(place)
  scan()
  return Object.assign(() => { events.abort(); observer.disconnect(); mounted.delete(place) }, {scan})
}
