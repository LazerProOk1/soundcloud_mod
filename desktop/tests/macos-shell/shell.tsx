// Dev-server fixture, not an entry point in the packaged application.
import { QueryClientProvider } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { MiniPlayer } from '../../src/components/layout/MiniPlayer';
import { Titlebar } from '../../src/components/layout/Titlebar';
import { changeAppLanguage } from '../../src/i18n';
import '../../src/index.css';
import { queryClient } from '../../src/lib/query-client';
import { useMiniPlayerStore } from '../../src/stores/mini-player';

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

function Shell() {
  const isMini = useMiniPlayerStore((state) => state.isMini);
  return (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{isMini ? <MiniPlayer /> : <Titlebar />}</MemoryRouter>
    </QueryClientProvider>
  );
}

async function waitForButton(root: HTMLElement, label: string) {
  const deadline = performance.now() + 4000;
  do {
    const button = root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
    if (button && !button.disabled) {
      const { left, top, width, height } = button.getBoundingClientRect();
      const hit = document.elementFromPoint(left + width / 2, top + height / 2);
      if (width > 0 && height > 0 && button.contains(hit)) return button;
    }
    await new Promise((resolve) => setTimeout(resolve, 30));
  } while (performance.now() < deadline);
  throw new Error(`The visible "${label}" control is missing or disabled`);
}

async function run() {
  await changeAppLanguage('en');
  const root = document.getElementById('root')!;
  const renderer = createRoot(root);
  flushSync(() => renderer.render(<Shell />));
  document.documentElement.dataset.titlebarMounted = 'true';

  const header = root.firstElementChild!;
  check(header.hasAttribute('data-tauri-drag-region'), 'No draggable header');
  check(
    header.firstElementChild!.getBoundingClientRect().left >= 80,
    'Navigation overlaps native caption controls',
  );
  check(!root.querySelector('[aria-label="Close"]'), 'Duplicate web caption controls');
  const openMini = await waitForButton(root, 'Open mini player');
  const win = getCurrentWindow();
  check(await win.isDecorated(), 'Main window has no native controls');
  const initial = await win.innerSize();
  const scale = await win.scaleFactor();
  openMini.click();
  const restore = await waitForButton(root, 'Restore main window');
  check(!(await win.isDecorated()), 'Traffic lights were not hidden in mini');
  const mini = await win.innerSize();
  check(
    Math.abs(mini.width / scale - 300) <= 2 && Math.abs(mini.height / scale - 58) <= 2,
    'Unexpected mini size',
  );
  restore.click();
  await waitForButton(root, 'Open mini player');
  check(await win.isDecorated(), 'Native controls did not return');
  const restored = await win.innerSize();
  check(
    Math.abs(initial.width - restored.width) <= 2 &&
      Math.abs(initial.height - restored.height) <= 2,
    'Restored content size differs',
  );
}

void run().then(
  () => invoke('diagnostics_log', { level: 'INFO', message: '[MacShellTest] PASS' }),
  (err) =>
    invoke('diagnostics_log', { level: 'ERROR', message: '[MacShellTest] FAIL: ' + String(err) }),
);
