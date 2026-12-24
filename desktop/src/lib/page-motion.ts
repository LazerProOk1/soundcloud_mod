/**
 * How a page comes in: its blocks settle one after another and the big title rises out of its own
 * line. The page is drawn and usable at once, everything only slides into place: glass must not fade,
 * and nothing waits for an animation. What a page loads a moment later comes in the same way.
 */
const STILL = window.matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(0.2, 1.12, 0.32, 1)';
/** Content that arrives within this time after the page still belongs to its entrance. */
const ARRIVES_MS = 1_800;
const TAB_MS = 700;
/** Later blocks start together: the end of a long page must not lag behind. */
const MOST_STEPS = 12;
/** Every moving block is a picture of its own for the graphics card: more of them cost frames. */
const MOST_BLOCKS = 16;
const LEAST_SIZE = 34;
/** A block of many parts, like the towers of the history, moves inside by itself and is dear to move. */
const MOST_PARTS = 60;

const children = (el: Element) => [...el.children] as HTMLElement[];

/** What moves as one: rows of a list, cards of a shelf, or a block as a whole. */
function blocksIn(root: HTMLElement, view: DOMRect): HTMLElement[] {
  const found: HTMLElement[] = [];
  const look = (el: HTMLElement, depth: number) => {
    if (found.length >= MOST_BLOCKS || el.ariaHidden === 'true' || el instanceof SVGElement) return;
    const box = el.getBoundingClientRect();
    if (box.height < LEAST_SIZE || box.width < LEAST_SIZE) return;
    if (box.top > view.bottom || box.bottom < view.top || box.left > view.right) return;
    const inner = children(el);
    if (depth < 9 && inner.length) {
      const tall = box.height > view.height * 0.5;
      if (tall || (inner.length === 1 && inner[0].offsetHeight > box.height * 0.6)) {
        for (const child of inner) look(child, depth + 1);
        return;
      }
      const [first, second] = inner;
      const shelf =
        inner.length > 3 &&
        first.offsetTop === second.offsetTop &&
        first.offsetWidth > 90 &&
        first.offsetWidth < box.width * 0.5;
      if (shelf) {
        for (const child of inner) look(child, 9);
        return;
      }
    }
    if (el.getElementsByTagName('*').length <= MOST_PARTS) found.push(el);
  };
  look(root, 0);
  return found;
}

function settle(blocks: HTMLElement[], from: string) {
  for (const [i, el] of blocks.entries())
    el.animate([{ translate: from }, { translate: '0 0' }], {
      duration: 560,
      delay: Math.min(i, MOST_STEPS) * 24,
      easing: EASE,
      fill: 'backwards',
      // On top of a place a list gives its rows, and of what a hover does.
      composite: 'add',
    });
}

function raise(title: HTMLElement) {
  title.animate(
    [
      { clipPath: 'inset(0 -4% 100% -4%)', transform: 'translateY(70%)' },
      // Past the line: tails of letters hang out of it.
      { clipPath: 'inset(-12% -4% -26% -4%)', transform: 'none' },
    ],
    { duration: 640, easing: 'cubic-bezier(0.22, 1, 0.3, 1)', fill: 'backwards' },
  );
}

/** Lets the page inside `main` come in; `back` is a return to a page seen before. */
export function enterPage(main: HTMLElement, back: boolean): () => void {
  const page = main.querySelector<HTMLElement>(':scope > .page-enter');
  if (!page || STILL.matches) return () => {};
  const from = back ? '-22px 0' : '0 26px';
  const moved = new WeakSet<Element>();
  let fresh = new Set<HTMLElement>();
  let frame = 0;
  let until = performance.now() + ARRIVES_MS;
  let timer: ReturnType<typeof setTimeout>;

  const movedAbove = (el: Element) => {
    for (let at: Element | null = el; at && at !== page; at = at.parentElement)
      if (moved.has(at)) return true;
    return false;
  };
  const bring = (roots: Iterable<HTMLElement>) => {
    const view = main.getBoundingClientRect();
    const blocks: HTMLElement[] = [];
    const titles: HTMLElement[] = [];
    // Everything is measured before anything moves: one layout instead of one for every block.
    for (const root of roots) {
      if (!root.isConnected || movedAbove(root)) continue;
      const title = root.matches('h1') ? root : root.querySelector<HTMLElement>('h1');
      if (title && !moved.has(title) && title.offsetHeight >= 40) titles.push(title);
      if (blocks.length < MOST_BLOCKS)
        for (const block of blocksIn(root, view)) if (!movedAbove(block)) blocks.push(block);
    }
    for (const title of titles) {
      moved.add(title);
      raise(title);
    }
    for (const block of blocks) moved.add(block);
    settle(blocks, from);
  };

  const watch = new MutationObserver((changes) => {
    if (performance.now() > until) return;
    for (const change of changes)
      for (const node of change.addedNodes) if (node instanceof HTMLElement) fresh.add(node);
    if (!fresh.size || frame) return;
    // Before the next picture: new content is never seen in its final place first.
    frame = requestAnimationFrame(() => {
      frame = 0;
      const roots = fresh;
      fresh = new Set();
      bring(roots);
    });
  });
  const listen = (ms: number) => {
    until = performance.now() + ms;
    watch.observe(page, { childList: true, subtree: true });
    clearTimeout(timer);
    timer = setTimeout(() => watch.disconnect(), ms);
  };
  /** A list that is being scrolled brings new rows all the time: they are not an entrance. */
  const rest = () => {
    until = 0;
    clearTimeout(timer);
    watch.disconnect();
  };
  const onClick = (e: MouseEvent) => {
    if ((e.target as Element).closest?.('.segmented button, [data-tab]')) listen(TAB_MS);
  };

  bring(children(page));
  listen(ARRIVES_MS);
  main.addEventListener('wheel', rest, { passive: true });
  main.addEventListener('click', onClick, true);
  return () => {
    rest();
    cancelAnimationFrame(frame);
    main.removeEventListener('wheel', rest);
    main.removeEventListener('click', onClick, true);
  };
}
