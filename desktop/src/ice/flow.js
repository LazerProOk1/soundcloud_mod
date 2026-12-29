// One drawing flows into another. Strokes are matched in order; a stroke without a pair draws itself in or out.
// The browser measures the shapes (getPointAtLength, getScreenCTM), so a flow starts from what is on the screen now,
// even if a hover motion or a spinner has moved it.
import { follow } from './spring.js'

const count = 40
const shapes = 'path, line, rect, circle, ellipse, polyline'
/** @typedef {[number, number]} Point */
/** `part` is how much of the stroke is drawn: 1 whole, .72 the arc of a loader, 0 nothing. @typedef {{points:Point[], part:number, flat:boolean}} Stroke */
/** @typedef {{strokes:Stroke[], turn:number, fill:string, width:string|null}} Drawing */

const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const closed = points => far(points[0], points[points.length - 1]) < .05
const spin = ([x, y], degrees) => {
  const angle = degrees * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle)
  return /** @type {Point} */ ([12 + (x - 12) * cos - (y - 12) * sin, 12 + (x - 12) * sin + (y - 12) * cos])
}

/** The same line with `count` points, evenly spaced. @param {Point[]} points */
function even(points) {
  const at = [0]
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + far(points[i - 1], points[i]))
  const length = at[at.length - 1]
  let leg = 1
  return Array.from({length:count}, (_, i) => {
    const want = length * i / (count - 1)
    while (leg < points.length - 1 && at[leg] < want) leg++
    const n = at[leg] > at[leg - 1] ? (want - at[leg - 1]) / (at[leg] - at[leg - 1]) : 0, a = points[leg - 1], b = points[leg]
    return /** @type {Point} */ ([a[0] + (b[0] - a[0]) * n, a[1] + (b[1] - a[1]) * n])
  })
}

/** Strokes of one element. A path made of absolute points only ("M6 9 12 15 18 9") keeps its corners. @param {SVGGeometryElement} el */
function strokesOf(el) {
  const part = Number(el.dataset.arc ?? 1), d = el.getAttribute('d')
  if (d && /^(M[\d. ]+Z?)+$/.test(d)) return d.split('M').slice(1).map(text => {
    const numbers = text.replace('Z', '').trim().split(/\s+/).map(Number), points = /** @type {Point[]} */ ([])
    for (let i = 0; i < numbers.length; i += 2) points.push([numbers[i], numbers[i + 1]])
    if (text.includes('Z')) points.push([...points[0]])
    return {points, part, flat:true}
  })
  const length = el.getTotalLength()
  return [{part, flat:false, points:Array.from({length:count}, (_, i) => {
    const {x, y} = el.getPointAtLength(length * i / (count - 1))
    return /** @type {Point} */ ([x, y])
  })}]
}

/** Measure a drawn icon in units of its 24×24 grid. Returns null while it has no place on the page: WebKit throws when a shape in a hidden block is measured. @param {SVGSVGElement} svg @returns {Drawing|null} */
export function measure(svg) {
  if (!svg.getClientRects().length) return null
  const screen = svg.getScreenCTM()
  if (!screen || !(screen.a * screen.d - screen.b * screen.c)) return null
  const home = screen.inverse(), turn = Number(/** @type {any} */ (svg.querySelector('[data-turn]'))?.dataset.turn ?? 0)
  const parts = /** @type {SVGGeometryElement[]} */ ([...svg.querySelectorAll(shapes)])
  const style = parts[0]?.closest('[fill], [stroke-width]')
  const strokes = parts.flatMap(el => {
    const matrix = home.multiply(el.getScreenCTM() ?? screen), kept = el.closest('[data-keep]')
    return strokesOf(el).map(stroke => kept ? stroke : {...stroke, points:stroke.points.map(point => {
      const {x, y} = new DOMPoint(point[0], point[1]).matrixTransform(matrix)
      return spin([x, y], -turn)
    })})
  })
  const plain = style === svg ? null : style
  return {strokes, turn, fill:plain?.getAttribute('fill') ?? 'none', width:plain?.getAttribute('stroke-width') ?? null}
}

const cost = (a, b) => a.reduce((sum, point, i) => sum + (point[0] - b[i][0]) ** 2 + (point[1] - b[i][1]) ** 2, 0)
/** Every place a closed line may start from, in both directions. @param {Point[]} points */
function starts(points) {
  return [points, [...points].reverse()].flatMap(line => {
    const ring = line.slice(0, -1)
    return ring.map((_, i) => [...ring.slice(i), ...ring.slice(0, i), ring[i]])
  })
}
const nearest = (goal, options) => options.reduce((best, option) => cost(goal, option) < cost(goal, best) ? option : best)

/** Two strokes with the same number of points, turned so that every point has the shortest way. */
function match(from, to) {
  if (!from) return [{...to, part:0}, to]
  if (!to) return [from, {...from, part:0}]
  if (from.flat && to.flat && from.points.length === to.points.length) {
    const back = [...to.points].reverse()
    return [from, !closed(to.points) && cost(from.points, back) < cost(from.points, to.points) - .01 ? {...to, points:back} : to]
  }
  const a = {...from, flat:false, points:from.points.length === count ? from.points : even(from.points)}
  const b = {...to, flat:false, points:to.points.length === count ? to.points : even(to.points)}
  if (closed(b.points) && b.part === 1) b.points = nearest(a.points, starts(b.points))
  else if (closed(a.points) && a.part === 1) a.points = nearest(b.points, starts(a.points))
  else if (b.part === 1) b.points = nearest(a.points, [b.points, [...b.points].reverse()])
  return [a, b]
}

const between = (a, b, n) => a + (b - a) * n
/** @returns {Pick<Drawing, 'strokes'|'turn'>} */
const mix = (pairs, turns, n) => ({
  turn:between(turns[0], turns[1], n),
  strokes:pairs.map(([a, b]) => ({flat:a.flat && b.flat, part:Math.min(1, Math.max(0, between(a.part, b.part, n))),
    points:a.points.map((point, i) => [between(point[0], b.points[i][0], n), between(point[1], b.points[i][1], n)])}))
})

/** Path data of the strokes. Overlapping strokes of one path do not darken each other when the colour is translucent. */
function print({strokes, turn}) {
  return strokes.filter(({part}) => part > .004).map(({points, part}) => {
    const end = part * (points.length - 1), whole = Math.floor(end), line = points.slice(0, whole + 1)
    if (whole < points.length - 1) line.push([between(points[whole][0], points[whole + 1][0], end - whole), between(points[whole][1], points[whole + 1][1], end - whole)])
    return 'M' + line.map(point => (turn ? spin(point, turn) : point).map(v => v.toFixed(2)).join(' ')).join(' ')
  }).join('')
}

/**
 * Run a flow in `path`. Call `to(false)` half-way to send it back; `now()` is where it is, to start another one from there.
 * @param {Element} el The element whose speed and motion settings count.
 * @param {SVGPathElement} path @param {Pick<Drawing, 'strokes'|'turn'>} from @param {Drawing} target
 */
export function flow(el, path, from, target) {
  const pairs = Array.from({length:Math.max(from.strokes.length, target.strokes.length)}, (_, i) => match(from.strokes[i], target.strokes[i]))
  // The shorter way round.
  const turns = [from.turn, from.turn + ((target.turn - from.turn) % 360 + 540) % 360 - 180]
  let state = mix(pairs, turns, 0)
  const paint = ({n}) => path.setAttribute('d', print(state = mix(pairs, turns, n)))
  const run = follow(el, {n:0}, paint, {stiffness:170, damping:18, rest:.002})
  paint({n:0})
  return {
    now:() => ({...state, strokes:state.strokes.filter(({part}) => part > .004)}),
    to:(forward, rest) => run.to({n:forward ? 1 : 0}, {rest}),
    stop:run.stop
  }
}
