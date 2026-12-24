// The speed token, read in one place. A stylesheet says --time:320ms, a build step (Vite with Lightning CSS) rewrites it as .32s.

/** How long things last against the usual 320 ms: 1 at 1×, 2 at half the speed, 0 for no motion. @param {Element} el */
export function pace(el) {
  const value = el.ownerDocument.defaultView.getComputedStyle(el).getPropertyValue('--time').trim(), number = parseFloat(value)
  return Number.isFinite(number) ? number * (/[\d.]s$/i.test(value) ? 1000 : 1) / 320 : 1
}
/** The same for springs, which cannot take no time at all. @param {Element} el */
export const speed = el => pace(el) || 1
