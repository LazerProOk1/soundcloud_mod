import * as React from 'react';

/**
 * Runs one component with its real hooks and without a page: what it has drawn can be looked at and
 * pressed. As in a browser, a press is drawn before the next one can come.
 */
interface Drawn {
  type: unknown;
  props: Record<string, unknown> & { children?: unknown };
}
interface Cell {
  value?: unknown;
  deps?: readonly unknown[];
  clean?: () => void;
  set?: (action: unknown) => void;
}

const { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: internals } =
  React as unknown as {
    __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown };
  };

const same = (a: readonly unknown[] | undefined, b: readonly unknown[] | undefined) =>
  !!a && !!b && a.length === b.length && a.every((it, i) => Object.is(it, b[i]));

export function mount<P extends object>(
  component: unknown,
  first: P,
  contexts = new Map<unknown, unknown>(),
) {
  const draw = ((component as { type?: unknown }).type ?? component) as (props: P) => Drawn;
  const cells: Cell[] = [];
  let effects: (() => void)[] = [];
  let at = 0;
  let props = first;
  let drawn: Drawn;
  let stale = false;
  let gone = false;

  const cell = (make: () => Cell = () => ({})) => {
    const i = at++;
    cells[i] ??= make();
    return cells[i];
  };
  const spoil = () => {
    stale = true;
    queueMicrotask(flush);
  };
  const hooks = {
    useReducer(reduce: (old: unknown, action: unknown) => unknown, start: unknown, init?: unknown) {
      const it = cell(() => {
        const made: Cell = { value: typeof init === 'function' ? init(start) : start };
        made.set = (action) => {
          const next = reduce(made.value, action);
          if (Object.is(next, made.value)) return;
          made.value = next;
          spoil();
        };
        return made;
      });
      return [it.value, it.set];
    },
    useState: (start: unknown) =>
      hooks.useReducer(
        (old, next) => (typeof next === 'function' ? next(old) : next),
        start,
        (it: unknown) => (typeof it === 'function' ? it() : it),
      ),
    useRef: (start: unknown) => cell(() => ({ value: { current: start } })).value,
    useMemo(make: () => unknown, deps: readonly unknown[]) {
      const it = cell();
      if (!same(it.deps, deps)) Object.assign(it, { value: make(), deps });
      return it.value;
    },
    useCallback: (fn: unknown, deps: readonly unknown[]) => hooks.useMemo(() => fn, deps),
    useEffect(run: () => (() => void) | undefined, deps?: readonly unknown[]) {
      const it = cell();
      if (same(it.deps, deps)) return;
      it.deps = deps;
      effects.push(() => {
        it.clean?.();
        it.clean = run() ?? undefined;
      });
    },
    useLayoutEffect: (run: () => undefined, deps?: readonly unknown[]) =>
      hooks.useEffect(run, deps),
    useContext: (context: { _currentValue: unknown }) =>
      contexts.has(context) ? contexts.get(context) : context._currentValue,
    useSyncExternalStore(subscribe: (cb: () => void) => () => void, snapshot: () => unknown) {
      const it = cell();
      const value = snapshot();
      Object.assign(it, { value, now: snapshot });
      hooks.useEffect(
        () =>
          subscribe(
            () => !Object.is((it as { now?: typeof snapshot }).now?.(), it.value) && spoil(),
          ),
        [subscribe],
      );
      return value;
    },
    useDebugValue: () => {},
  };

  function flush() {
    for (let turn = 0; stale && !gone; turn++) {
      if (turn > 50) throw new Error('The component draws itself without an end');
      stale = false;
      at = 0;
      const outer = internals.H;
      internals.H = hooks;
      try {
        drawn = draw(props);
      } finally {
        internals.H = outer;
      }
      const due = effects;
      effects = [];
      for (const effect of due) effect();
    }
  }
  stale = true;
  flush();

  return {
    /** What was drawn last: a button, with all its properties. */
    get button() {
      return drawn.props;
    },
    /** All that is written on it. */
    get text() {
      const read = (node: unknown): string => {
        if (Array.isArray(node)) return node.map(read).join('');
        if (typeof node === 'string' || typeof node === 'number') return String(node);
        return read((node as Drawn | null)?.props?.children ?? '');
      };
      return read(drawn);
    },
    /** A click; nothing happens on a button that is switched off. */
    press() {
      if (drawn.props.disabled) return false;
      (drawn.props.onClick as () => void)();
      flush();
      return true;
    },
    /** The same place on the page gets something else to show. */
    show(next: P) {
      props = next;
      stale = true;
      flush();
    },
    leave() {
      gone = true;
      for (const it of cells) it.clean?.();
    },
  };
}
