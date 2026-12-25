export { dockMotion, mountDock } from './index.js'
/** How big an item is that far from the pointer. */
export function dockSize(distance: number, options?: {size?: number, magnification?: number, distance?: number}): number
export function dockStep(state: {x: number, v: number}, target: number, seconds: number): {x: number, v: number}
