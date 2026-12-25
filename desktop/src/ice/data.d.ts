export { tableOf, mountData } from './index.js'
export type { Table } from './index.js'
/** The number in a text like '$1,280' or '−3.5 %', null when there is none. */
export function readNumber(text: string, lang?: string): number | null
