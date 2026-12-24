import type { Tokens } from './index.js'
export { themeTokens, darkPage, styles } from './index.js'
export type { Style, Tokens } from './index.js'
/** Puts the tokens on an element: variables, color-scheme and data-tone. A mounted root has them already, setTheme() does it there. */
export function applyTokens(node: HTMLElement, tokens: Tokens): void
/** '#abc' or 'aabbcc' as '#AABBCC', null when it is not a HEX. */
export function parseHex(value: unknown): string | null
/** Contrast of two HEX colors, 1 to 21. */
export function contrast(a: string, b: string): number
