export interface Stroke { points: [number, number][], part: number, flat: boolean }
export interface Drawing { strokes: Stroke[], turn: number, fill: string, width: string | null }
/** The lines of a drawn icon in units of its 24×24 grid. null while it has no place on the page. */
export function measure(svg: SVGSVGElement): Drawing | null
/** One drawing turns into another in `path`. `to(false)` half-way sends it back. */
export function flow(el: Element, path: SVGPathElement, from: Pick<Drawing, 'strokes' | 'turn'>, target: Drawing): {to(forward: boolean, rest?: () => void): void, now(): Pick<Drawing, 'strokes' | 'turn'>, stop(): void}
