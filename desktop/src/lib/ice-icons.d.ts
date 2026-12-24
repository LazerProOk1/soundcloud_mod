/** The kit types its main entry only; the app needs this one function of a part. */
declare module '*/ice/icons.js' {
  export function mountIcons(root: HTMLElement): (() => void) & { scan(): void };
}
