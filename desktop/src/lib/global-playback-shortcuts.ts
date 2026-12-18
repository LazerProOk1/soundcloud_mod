export const SHORTCUT_ACTIONS = ['toggle', 'next', 'like', 'playlist'] as const;
export type ShortcutAction = (typeof SHORTCUT_ACTIONS)[number];

const MODIFIERS = ['Control', 'Alt', 'Shift', 'Super'] as const;
const MODIFIER_ALIASES = new Map([
  ['ctrl', 'Control'],
  ['control', 'Control'],
  ['alt', 'Alt'],
  ['option', 'Alt'],
  ['shift', 'Shift'],
  ['super', 'Super'],
  ['meta', 'Super'],
  ['cmd', 'Super'],
  ['command', 'Super'],
]);

export function normalizeShortcut(raw: string): string | null {
  if (!raw.trim()) return null;
  if (raw.length > 80) throw new Error('invalid');
  const tokens = raw
    .toLowerCase()
    .split('+')
    .map((token) => token.trim());
  const key = tokens.pop() ?? '';
  const mods = new Set(tokens.map((token) => MODIFIER_ALIASES.get(token)));
  // Never claim an ordinary typing key or Shift+letter as an OS-wide shortcut.
  if (
    mods.size !== tokens.length ||
    mods.has(undefined) ||
    !tokens.some((mod) => mod !== 'shift')
  ) {
    throw new Error('invalid');
  }
  const normalizedKey = /^numpad[0-9]$/.test(key)
    ? `Num${key.slice(3)}`
    : /^(digit)?[0-9]$/.test(key)
      ? `Digit${key.slice(-1)}`
      : /^(key)?[a-z]$/.test(key)
        ? `Key${key.slice(-1).toUpperCase()}`
        : /^f(?:[1-9]|1[0-2])$/.test(key)
          ? key.toUpperCase()
          : null;
  if (!normalizedKey) throw new Error('invalid');
  return [...MODIFIERS.filter((mod) => mods.has(mod)), normalizedKey].join('+');
}

type Backend = {
  register: (key: string, handler: () => void) => Promise<void>;
  unregister: (key: string) => Promise<void>;
};

export class ShortcutBindings {
  private registrations = new Map<ShortcutAction, { key: string }>();
  private pending = Promise.resolve();
  private backend: Backend;
  private perform: (action: ShortcutAction) => void;

  constructor(backend: Backend, perform: (action: ShortcutAction) => void) {
    this.backend = backend;
    this.perform = perform;
  }

  active(action: ShortcutAction): string | null {
    return this.registrations.get(action)?.key ?? null;
  }

  replace(action: ShortcutAction, raw: string): Promise<void> {
    const operation = this.pending.then(() => this.apply(action, normalizeShortcut(raw)));
    this.pending = operation.catch(() => undefined);
    return operation;
  }

  private async apply(action: ShortcutAction, key: string | null) {
    const previous = this.registrations.get(action);
    if (key === (previous?.key ?? null)) return;
    if (key && [...this.registrations.values()].some((entry) => entry.key === key)) {
      throw new Error('duplicate');
    }
    const next = key ? { key } : null;
    if (next) {
      // Try the proposed registration first. A collision never disables the old binding.
      await this.backend
        .register(next.key, () => {
          if (this.registrations.get(action) === next) this.perform(action);
        })
        .catch(() => {
          throw new Error('conflict');
        });
    }
    if (previous) {
      try {
        await this.backend.unregister(previous.key);
      } catch {
        if (next) await this.backend.unregister(next.key).catch(() => undefined);
        throw new Error('unregister');
      }
    }
    if (next) this.registrations.set(action, next);
    else this.registrations.delete(action);
  }
}

export function appendShortcutTrack(
  expectedCount: number,
  existing: readonly string[],
  trackUrn: string,
): string[] | null {
  const valid = (urn: string) => /^soundcloud:tracks:[A-Za-z0-9_-]+$/.test(urn);
  if (
    existing.length !== expectedCount ||
    !valid(trackUrn) ||
    existing.some((urn) => !valid(urn))
  ) {
    throw new Error('incomplete');
  }
  return existing.includes(trackUrn) ? null : [...existing, trackUrn];
}
