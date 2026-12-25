export { mountHighlight, highlightMotion } from './index.js'
/** One step of a spring: where a value is after that many seconds and how fast it goes. */
export function highlightStep(state: {x: number, v: number}, target: number, seconds: number, spring: {stiffness: number, damping: number}): {x: number, v: number}
