import { invoke } from '@tauri-apps/api/core';
import { LogicalPosition, LogicalSize } from '@tauri-apps/api/dpi';
import { currentMonitor, getCurrentWindow } from '@tauri-apps/api/window';
import { useSettingsStore } from '../stores/settings';

export async function toggleWindowFullscreen() {
  const currentWindow = getCurrentWindow();
  const isFullscreen = await currentWindow.isFullscreen();
  await currentWindow.setFullscreen(!isFullscreen);
}

// ── Mini player ───────────────────────────────────────────────

/** `bar`: the controls only; `line`: with the line being sung; `text`: with the whole text. */
export const MINI_MODES = ['bar', 'line', 'text'] as const;
export type MiniMode = (typeof MINI_MODES)[number];
export const MINI_HEIGHT: Record<MiniMode, number> = { bar: 126, line: 190, text: 560 };
export const MINI_WIDTH = 384;

const FULL_MIN = new LogicalSize(800, 470);
const EDGE = 24;
const PLACE_KEY = 'sc-mini-place';

/** Size and place of the big window, to come back to. */
let full: { size: LogicalSize; at: LogicalPosition } | null = null;

const place = async () => {
  const win = getCurrentWindow();
  return (await win.outerPosition()).toLogical(await win.scaleFactor());
};

/** Where the mini player was left last time, else the lower right corner of the screen. */
async function miniPlace(height: number): Promise<LogicalPosition | null> {
  const screen = await currentMonitor();
  if (!screen) return null;
  const at = screen.workArea.position.toLogical(screen.scaleFactor);
  const size = screen.workArea.size.toLogical(screen.scaleFactor);
  const far = { x: at.x + size.width - MINI_WIDTH - EDGE, y: at.y + size.height - height - EDGE };
  try {
    const saved = JSON.parse(localStorage.getItem(PLACE_KEY) ?? '');
    // A screen that was unplugged since then must not hide the window.
    const x = Math.min(Math.max(saved.x, at.x), far.x + EDGE);
    const y = Math.min(Math.max(saved.y, at.y), far.y + EDGE);
    if (Number.isFinite(x) && Number.isFinite(y)) return new LogicalPosition(x, y);
  } catch {
    /* Never opened before. */
  }
  return new LogicalPosition(far.x, far.y);
}

async function resizeMini(mode: MiniMode) {
  const win = getCurrentWindow();
  const size = new LogicalSize(MINI_WIDTH, MINI_HEIGHT[mode]);
  await win.setMinSize(size);
  await win.setSize(size);
}

export async function enterMiniPlayer(mode: MiniMode): Promise<void> {
  const win = getCurrentWindow();
  const scale = await win.scaleFactor();
  full = { size: (await win.innerSize()).toLogical(scale), at: await place() };

  await resizeMini(mode);
  await win.setAlwaysOnTop(useSettingsStore.getState().miniOnTop);
  await win.setResizable(false);
  // The system's own buttons would cover the mini player. After the style of the window has changed:
  // macOS makes new ones then.
  await invoke('set_window_buttons', { shown: false }).catch(() => {});
  const at = await miniPlace(MINI_HEIGHT[mode]).catch(() => null);
  if (at) await win.setPosition(at).catch(() => {});
  void invoke('set_window_corner_preference', { round: false }).catch(() => {});
}

/** The window grows and shrinks from the edge it stands at, so that it never leaves the screen. */
export async function setMiniMode(mode: MiniMode, was: MiniMode): Promise<void> {
  const win = getCurrentWindow();
  const [at, screen] = [await place(), await currentMonitor()];
  await resizeMini(mode);
  if (!screen) return;
  const top = screen.workArea.position.toLogical(screen.scaleFactor).y;
  const height = screen.workArea.size.toLogical(screen.scaleFactor).height;
  const middle = at.y + MINI_HEIGHT[was] / 2 - top;
  const y =
    middle > height / 2
      ? at.y + MINI_HEIGHT[was] - MINI_HEIGHT[mode]
      : Math.min(at.y, top + height - MINI_HEIGHT[mode]);
  if (y !== at.y) await win.setPosition(new LogicalPosition(at.x, Math.max(top, y)));
}

export async function exitMiniPlayer(): Promise<void> {
  const win = getCurrentWindow();
  const { x, y } = await place();
  localStorage.setItem(PLACE_KEY, JSON.stringify({ x, y }));

  await win.setAlwaysOnTop(false);
  await win.setResizable(true);
  await win.setMinSize(FULL_MIN);
  await win.setSize(full?.size ?? new LogicalSize(1200, 800));
  if (full) await win.setPosition(full.at).catch(() => win.center());
  else await win.center();
  full = null;
  await invoke('set_window_buttons', { shown: true }).catch(() => {});
  void invoke('set_window_corner_preference', { round: true }).catch(() => {});
}
