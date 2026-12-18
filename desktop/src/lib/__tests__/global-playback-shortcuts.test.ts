import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  appendShortcutTrack,
  normalizeShortcut,
  type ShortcutAction,
  ShortcutBindings,
} from '../global-playback-shortcuts.ts';

function backend() {
  const handlers = new Map<string, () => void>();
  const fired: ShortcutAction[] = [];
  const bindings = new ShortcutBindings(
    {
      async register(key, fn) {
        if (key === 'Control+Numpad9') throw new Error('Already in use');
        handlers.set(key, fn);
      },
      async unregister(key) {
        handlers.delete(key);
      },
    },
    (action) => fired.push(action),
  );
  return { bindings, fired, handlers };
}

test('normalizes modifiers and distinguishes keypad from the top digit row', () => {
  assert.equal(normalizeShortcut('shift + CTRL + NumPad2'), 'Control+Shift+Numpad2');
  assert.equal(normalizeShortcut('Alt+2'), 'Alt+Digit2');
  assert.equal(normalizeShortcut('Cmd+K'), 'Super+KeyK');
});

test('rejects bare, modifier-only, duplicated and unsupported keys', () => {
  for (const raw of [
    'Numpad2',
    'Shift+J',
    'Control',
    'Alt+Meta',
    'Alt+Alt+K',
    'Ctrl+Escape',
    'Control+AA',
  ]) {
    assert.throws(() => normalizeShortcut(raw));
  }
  assert.equal(normalizeShortcut(''), null);
});

test('an OS registration conflict leaves the previous binding active', async () => {
  const { bindings, fired, handlers } = backend();
  assert.equal(handlers.size, 0);
  await bindings.replace('next', 'Control+Numpad2');
  await assert.rejects(bindings.replace('next', 'Ctrl+Numpad9'), { message: 'conflict' });
  assert.equal(bindings.active('next'), 'Control+Numpad2');
  handlers.get('Control+Numpad2')?.();
  assert.deepEqual(fired, ['next']);
});

test('duplicate bindings are detected after normalization, and disabling releases the key', async () => {
  const { bindings, fired, handlers } = backend();
  await bindings.replace('like', 'Ctrl+Alt+K');
  const staleHandler = handlers.get('Control+Alt+KeyK')!;
  await assert.rejects(bindings.replace('playlist', 'alt+control+keyK'), { message: 'duplicate' });
  await bindings.replace('like', '');
  staleHandler(); // a native event queued just before unregister must not act
  assert.deepEqual(fired, []);
  assert.equal(handlers.size, 0);
  await bindings.replace('playlist', 'alt+control+keyK');
  handlers.get('Control+Alt+KeyK')?.();
  assert.deepEqual(fired, ['playlist']);
});

test('a failed unregister rolls back the replacement and discards its callback', async () => {
  const registered = new Map<string, () => void>();
  const fired: ShortcutAction[] = [];
  const bindings = new ShortcutBindings(
    {
      async register(key, fn) {
        registered.set(key, fn);
      },
      async unregister(key) {
        if (key === 'Control+KeyA') throw new Error('unregister failed');
        registered.delete(key);
      },
    },
    (action) => fired.push(action),
  );
  await bindings.replace('toggle', 'Control+A');
  await assert.rejects(bindings.replace('toggle', 'Control+B'), { message: 'unregister' });
  assert.deepEqual([...registered.keys()], ['Control+KeyA']);
  assert.equal(bindings.active('toggle'), 'Control+KeyA');
});

test('does not produce a playlist replacement from incomplete or corrupt metadata', () => {
  const track = 'soundcloud:tracks:22';
  assert.throws(() => appendShortcutTrack(2, ['soundcloud:tracks:11'], track));
  assert.throws(() => appendShortcutTrack(1, [''], track));
  assert.throws(() => appendShortcutTrack(1, ['soundcloud:users:11'], track));
});

test('does not duplicate an existing track or reorder the playlist', () => {
  const first = 'soundcloud:tracks:11';
  const second = 'soundcloud:tracks:22';
  const third = 'soundcloud:tracks:33';
  assert.equal(appendShortcutTrack(2, [second, first], first), null);
  assert.deepEqual(appendShortcutTrack(2, [second, first], third), [second, first, third]);
});
