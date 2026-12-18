// Dev-server fixture, not an entry point in the packaged application.
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { Titlebar } from '../../src/components/layout/Titlebar';
import { changeAppLanguage } from '../../src/i18n';
import '../../src/index.css';
import { enterMiniPlayer, exitMiniPlayer } from '../../src/lib/window';

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

async function run() {
  await changeAppLanguage('en');
  const root = document.getElementById('root')!;
  const renderer = createRoot(root);
  flushSync(() =>
    renderer.render(
      <MemoryRouter>
        <Titlebar />
      </MemoryRouter>,
    ),
  );
  document.documentElement.dataset.titlebarMounted = 'true';

  const header = root.firstElementChild!;
  check(header.hasAttribute('data-tauri-drag-region'), 'No draggable header');
  check(
    header.firstElementChild!.getBoundingClientRect().left >= 80,
    'Navigation overlaps native caption controls',
  );
  check(!root.querySelector('[aria-label="Close"]'), 'Duplicate web caption controls');
  const win = getCurrentWindow();
  check(await win.isDecorated(), 'Main window has no native controls');
  const initial = await win.innerSize();
  const scale = await win.scaleFactor();
  await enterMiniPlayer();
  check(!(await win.isDecorated()), 'Traffic lights were not hidden in mini');
  const mini = await win.innerSize();
  check(
    Math.abs(mini.width / scale - 300) <= 2 && Math.abs(mini.height / scale - 58) <= 2,
    'Unexpected mini size',
  );
  await exitMiniPlayer();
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
