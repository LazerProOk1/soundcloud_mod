export { controlMotion } from './index.js'
/** The motion of switches, ticks and radios inside `root`. The owner of a control updates aria-checked. */
export function bindControls(root: HTMLElement): () => void
