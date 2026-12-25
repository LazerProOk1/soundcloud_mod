export { easing, presets, enter, exit, motionAllowed, mountPopover, toast, mountTabs, mountDisclosure, reveal, countTo, ticker, mountPresets } from './index.js'
export type { Popover, Preset, PresetName, ToastOptions } from './index.js'
/** A press on the icon, the free space or the label of a field is a press on its control. Returns everything that belongs to it. */
export function wholeField(control: HTMLElement, box: HTMLElement, labels: Iterable<HTMLElement>, press: () => void | false, signal: AbortSignal): HTMLElement[]
