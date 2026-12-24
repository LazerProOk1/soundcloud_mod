// Types of Ice, written by hand. A test compares the names here with what index.js exports and with the names of the icons.
// The markup is typed too: ice-* events are known to addEventListener, and TSX takes data-ice-* attributes as they are.

/* ---------------------------------------------------------------- Page */

export type Style = 'soft' | 'strict'
export type Surface = 'solid' | 'gloss' | 'clear' | 'acrylic' | 'glass'
export type Theme = 'light' | 'dark' | 'system'
export interface Colors {
  /** Default: 'light'. 'system' follows the system later too. */
  theme?: Theme
  /** HEX of the brand, or 'ink', the color of the text. */
  accent?: string
  /** HEX of the page in each theme. */
  light?: string
  dark?: string
  /** HEX of the page whatever the theme. */
  panel?: string
}
export interface IceOptions extends Colors {
  style?: Style
  surface?: Surface
  /** Pick up what is rendered later and release what left. A framework wants it. */
  watch?: boolean
  /** Speed, 1 by default. */
  rate?: number
  /** false: no motion. */
  enabled?: boolean
  /** The app owns aria-checked and the colors. */
  controlled?: boolean
  /** Selector of what the light follows. */
  glare?: string
}
/** Every color of a page by the name of its variable without the dashes: tokens['ice-ok'], tokens.solid. */
export type Tokens = Record<string, string>

/** Mounts everything inside `root`. Returns the function that undoes it. */
export function mountIce(root: HTMLElement, options?: IceOptions): () => void
export function setTheme(root: HTMLElement, colors?: Colors): Tokens
export function setStyle(root: HTMLElement, style: Style): void
export function setSurface(root: HTMLElement, surface: Surface | null): void
/** The new theme opens as a circle from the trigger. Keep `apply` synchronous. */
export function transitionTheme(trigger: HTMLElement, apply: () => void, shape?: 'circle' | 'fade'): Promise<void>
/** The colors without a page. Runs in Node, from ice/theme.js. */
export function themeTokens(panel: string, accent: string, style?: Style): Tokens
/** The page of the dark theme that goes with an accent. */
export function darkPage(accent: string): string
export const styles: Style[]
export const surfaces: Surface[]

/* ---------------------------------------------------------------- Events */

/** `value` is a number from pages and panels, a string from everything else. */
export interface IceChange {
  value: string | number
  /** Of a switch, a checkbox, a radio. */
  checked?: boolean
  /** Of a period, which has no `value`. */
  from?: string
  to?: string
}
export interface IceEventMap {
  'ice-change': CustomEvent<IceChange>
  /** From a menu `value`, from a table `rows`. */
  'ice-select': CustomEvent<{value?: string, rows?: HTMLTableRowElement[]}>
  'ice-sort': CustomEvent<{key: string, order: 'ascending' | 'descending' | 'none'}>
  'ice-point': CustomEvent<{index: number, label: string}>
  'ice-card': CustomEvent<{source: HTMLElement}>
  'ice-copy': CustomEvent<{text: string}>
  'ice-theme': CustomEvent<{theme: 'light' | 'dark'}>
  'ice-hold': CustomEvent<null>
}
declare global {
  interface GlobalEventHandlersEventMap extends IceEventMap {}
}

/* ---------------------------------------------------------------- Buttons and messages */

/** Progress in the button while the work runs, then a tick or a cross. Gives the result back and throws the error on. */
export function busy<T>(button: HTMLElement, work: Promise<T> | (() => T | Promise<T>), labels?: {busy?: string, done?: string, error?: string}): Promise<T | undefined>
export interface ToastOptions {
  title?: string
  tone?: 'info' | 'success' | 'error'
  /** In ms. */
  duration?: number
  action?: {label: string, onClick: () => void}
  /** Whose colors to take, when a page has several mounted elements. */
  theme?: HTMLElement
}
export function toast(message: string, options?: ToastOptions): {dismiss(): void}
export type CopySource = string | (() => string | Promise<string>)
/** What a copy button copies when it is not what the page shows. `el` is the button or a whole .ice-source, null brings the usual text back. */
export function setCopy(el: Element, source: CopySource | null): void
export function burst(el: HTMLElement, options?: {count?: number, radius?: number, duration?: number, hold?: number}): void

/* ---------------------------------------------------------------- Fields, lists, data */

/** `slider` is the input, or the .ice-range-pair around two: setRange(pair, [9, 21]). */
export function setRange(slider: HTMLElement, value?: number | number[]): void
/** '2026-12-24', or two of them for a period, or '' to clear. */
export function setDate(field: HTMLElement, value: string | string[]): void
/** Runs `update`, which draws the list again, and animates the difference. */
export function moveList(container: HTMLElement, selector: string, key: (item: HTMLElement) => string | undefined, update: () => void): void
export interface Table {
  picked(): HTMLTableRowElement[]
  /** Chooses exactly these rows. */
  pick(rows: HTMLTableRowElement[]): void
  /** Adds rows, each at its place in the current order. */
  put(rows: HTMLTableRowElement[]): void
  /** Without arguments repeats the order after values changed. */
  sort(column?: number, order?: 'ascending' | 'descending' | 'none'): void
  destroy(): void
}
export function tableOf(box: Element): Table
export interface ChartData {
  labels: (string | number)[]
  series: {name: string, values: (number | null)[], quiet?: boolean, tint?: string}[]
  format?: (value: number) => string
}
export function setChart(box: HTMLElement, data: ChartData): void
export function countTo(el: HTMLElement, to: number, options?: {decimals?: number, format?: (value: number) => string}): void
export function rollTo(el: HTMLElement, value: number, format?: Intl.NumberFormatOptions): void
export function mountSpectrum(root: HTMLElement, hex: string, onInput: (hex: string) => void): {set(hex: string): void, destroy(): void}

/* ---------------------------------------------------------------- Layers */

export function openDialog(dialog: HTMLDialogElement): void
export function togglePanel(panel: HTMLElement, open?: boolean): void
export interface Command {
  name: string
  run: () => void
  group?: string
  hint?: string
  /** Trusted markup, icon('rocket') makes it. The rest is text. */
  icon?: string
}
export function mountPalette(dialog: HTMLDialogElement, options: {items: (query: string) => Command[], placeholder?: string, empty?: string, hotkey?: boolean}): {open(): void, close(): void, destroy(): void}

/* ---------------------------------------------------------------- Icons */

export type IconName =
  | 'arrow' | 'bell' | 'bot' | 'check' | 'chevron' | 'clock' | 'copy' | 'dashboard' | 'download' | 'ellipsis' | 'heart' | 'lock' | 'logout' | 'menu'
  | 'message' | 'moon' | 'pause' | 'pin' | 'play' | 'plus' | 'refresh' | 'search' | 'send' | 'settings' | 'star' | 'sun' | 'trash' | 'upload' | 'user'
  | 'users' | 'volume' | 'x' | 'next' | 'prev' | 'shuffle' | 'repeat' | 'queue' | 'wave' | 'disc' | 'mute' | 'mic' | 'phone' | 'clip' | 'smile'
  | 'thumb' | 'reply' | 'checks' | 'typing' | 'sliders' | 'home' | 'calendar' | 'eye' | 'link' | 'bookmark' | 'undo' | 'redo' | 'place' | 'image'
  | 'arrow-left' | 'arrow-up' | 'arrow-down' | 'arrow-out' | 'chevron-up' | 'chevron-left' | 'chevron-right' | 'minus' | 'stop' | 'loader'
  | 'circle-check' | 'circle-x' | 'circle-plus' | 'circle-minus' | 'circle-alert' | 'circle-info' | 'circle-help' | 'alert' | 'downloaded' | 'unlock'
  | 'shield' | 'shield-check' | 'user-plus' | 'user-check' | 'user-x' | 'expand' | 'collapse' | 'sidebar' | 'sidebar-open' | 'grid' | 'rows' | 'sort'
  | 'sort-up' | 'folder' | 'folder-open' | 'chart' | 'chart-line' | 'trend' | 'trend-down' | 'pie' | 'activity' | 'gauge' | 'table' | 'filter'
  | 'database' | 'server' | 'cpu' | 'disk' | 'terminal' | 'code' | 'bug' | 'branch' | 'package' | 'puzzle' | 'rocket' | 'gamepad' | 'trophy' | 'power'
  | 'key' | 'globe' | 'wifi' | 'cloud' | 'monitor' | 'window' | 'keyboard' | 'layers' | 'history' | 'timer' | 'wrench' | 'zap' | 'sparkles' | 'palette'
  | 'language' | 'video' | 'file' | 'archive' | 'save' | 'edit' | 'share' | 'external' | 'tag' | 'mail' | 'inbox' | 'card' | 'cart' | 'wallet'
  | 'receipt' | 'printer' | 'book' | 'notebook' | 'note' | 'task' | 'calendar-days' | 'shapes' | 'dice' | 'flask' | 'reset' | 'repost'
  | 'link-horizontal' | 'tape' | 'bell-off' | 'cloud-off' | 'eye-off' | 'link-off' | 'mic-off' | 'phone-off' | 'pin-off' | 'shield-off' | 'video-off'
  | 'wifi-off'
/** Markup of an icon for template strings. */
export function icon(name: IconName): string
export function playIcon(el: Element, atOnce?: boolean): void
export function restIcon(el: Element): void
export function swapIcon(el: HTMLElement, name: IconName): void
export const icons: Record<IconName, unknown>
export const flows: unknown

/* ---------------------------------------------------------------- Motion */

export interface Spring { stiffness?: number, damping?: number, mass?: number }
export interface Preset { frames: Keyframe[], spring?: Spring, duration?: number, easing?: string }
export type PresetName = 'fade' | 'fade-up' | 'fade-down' | 'slide-left' | 'slide-right' | 'scale' | 'surface' | 'pop' | 'blur'
export function enter(el: HTMLElement, preset?: PresetName | Preset, options?: {delay?: number, duration?: number}): Promise<unknown>
export function exit(el: HTMLElement, preset?: PresetName | Preset, options?: {duration?: number}): Promise<void>
export function reveal(container: HTMLElement, options?: {preset?: PresetName, stagger?: number, selector?: string}): {replay?: () => void, destroy(): void}
/** Between two states, 0 and 1. Called again half-way it turns around from its place. false when another call took over. */
export function springTo(el: HTMLElement, to: 0 | 1, frame: (p: number) => Keyframe, options?: Spring & {from?: number, velocity?: number, rest?: number, slot?: string, done?: () => void}): Promise<boolean>
export function springStop(el: Element, slot?: string): void
export function springEase(spring: Spring): {duration: number, easing: string}
/** Values that chase a moving target and keep their speed. */
export function follow<T extends Record<string, number>>(el: HTMLElement, start: T, paint: (values: T) => void, spring?: Spring & {rest?: number}): {values(): T, to(next: Partial<T>, options?: {instant?: boolean, rest?: () => void}): void, stop(): void}
export function easeHeight(box: HTMLElement, update: () => void): void
export function motionAllowed(el: Element): boolean
export function mountHighlight(container: HTMLElement, options?: {items?: string, mode?: 'hover' | 'value', selected?: string, className?: string, spring?: {stiffness: number, damping: number, exitDelay?: number}}): {sync(): void, destroy(): void}

/* ---------------------------------------------------------------- One part by hand, without mountIce */

interface Handle { destroy(): void }
export interface Popover extends Handle {
  open(options?: {focus?: boolean}): void
  close(options?: {focus?: boolean}): void
  toggle(): void
  readonly isOpen: boolean
}
export function mountPopover(trigger: HTMLElement, panel: HTMLElement, options?: {placement?: 'bottom-start' | 'bottom-end' | 'bottom' | 'top-start' | 'top-end' | 'top', offset?: number, onSelect?: (item: HTMLElement) => void, onOpen?: () => void, context?: boolean, area?: Element[], press?: boolean}): Popover
export function mountTabs(tablist: HTMLElement): Handle & {select(tab: HTMLElement, focus?: boolean): void}
export function mountDisclosure(button: HTMLElement): Handle
export function mountHold(button: HTMLElement, options?: {duration?: number, hint?: string}): Handle
export function mountMagnetic(el: HTMLElement, options?: {strength?: number, range?: number}): Handle
export function mountDock(dock: HTMLElement, options?: {magnification?: number, distance?: number, tips?: boolean}): () => void
export function mountPresets(root: HTMLElement): (() => void) & {scan(): void}
export function mountRefraction(el: HTMLElement, options?: {bezel?: number, strength?: number}): () => void
export function mountGlare(root: HTMLElement, selector?: string): () => void
export function refractionSupported(): boolean
export function hoverLabel(label: string): string
export const glareTargets: string

/* ---------------------------------------------------------------- Constants of the motion */

export const motion: {duration: number, easing: string}
export const easing: {out: string, in: string, inOut: string, standard: string}
export const presets: Record<PresetName, Preset>
export const ticker: Spring
export const controlMotion: object
export const dockMotion: object
export const highlightMotion: {hover: Spring & {exitDelay: number}, value: Spring & {exitDelay: number}}
export const liveMotion: object
