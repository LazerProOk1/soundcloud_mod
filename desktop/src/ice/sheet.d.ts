export { mountSheets } from './index.js'
export interface DiffLine { kind: string, text: string, number?: number, mark?: [number, number], quiet?: number, say?: (string | [string, string])[] }
/** A diff as `git diff` prints it, one file or many, or bare lines that begin with + and -. */
export function readDiff(text: string): DiffLine[]
