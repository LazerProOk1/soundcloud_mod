import type { Tokens } from './index.js'
export { themeTokens, darkPage, pictureColors, styles, applyTokens, parseHex, toHex } from './index.js'
export type { CoverColors, Style, Tokens } from './index.js'
/** Contrast of two HEX colors, 1 to 21. */
export function contrast(a: string, b: string): number
/** The variable a token is written to on this element: '--ink', or '--ice-ink' inside data-ice-prefix. */
export function tokenName(node: Element, name: string): string
