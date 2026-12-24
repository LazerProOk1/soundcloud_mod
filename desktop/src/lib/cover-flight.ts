/**
 * A cover that was clicked flies to its place on the page it opens. The page is drawn at once and
 * stays live: only a copy of the picture travels over it. Pages mark that place with
 * `data-cover-target`; clickable things without the picture inside (a card's title) carry
 * `data-flies` and take the picture of their `.group`.
 */
const CLICK_LASTS = 700;
const WAIT_FOR_PAGE = 500;
const FLIGHT = 560;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

let picked: { src: string; box: Box; radius: string; at: number } | null = null;

/** What moves the copy from one box to another; scaled by width, covers are square. */
export function flightTransform(from: Box, to: Box) {
  const scale = from.width / to.width;
  return `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${scale})`;
}

function pictureOf(target: Element): HTMLImageElement | null {
  const host = target.closest<HTMLElement>('a, button, [data-flies]');
  if (!host) return null;
  const inside = host.querySelector<HTMLImageElement>('img:not([aria-hidden])');
  if (inside || !host.hasAttribute('data-flies')) return inside;
  return host.closest('.group')?.querySelector<HTMLImageElement>('img:not([aria-hidden])') ?? null;
}

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function rememberCover(image: HTMLImageElement | null) {
  const box = image?.getBoundingClientRect();
  if (!image || !box || box.width < 32 || Math.abs(box.width - box.height) > 2) {
    picked = null;
    return;
  }
  // The rounding usually sits on the box that clips the picture.
  const clip = [image, image.parentElement].find(
    (el) => el && getComputedStyle(el).borderTopLeftRadius !== '0px',
  );
  picked = {
    src: image.currentSrc,
    box,
    radius: clip ? getComputedStyle(clip).borderTopLeftRadius : '0px',
    at: performance.now(),
  };
}

/** Remembers the picture under every click; a page change right after it starts the flight. */
export function watchCovers() {
  const onClick = (e: MouseEvent) => {
    if (e.target instanceof Element) rememberCover(pictureOf(e.target));
  };
  document.addEventListener('click', onClick, true);
  return () => document.removeEventListener('click', onClick, true);
}

/** Call when the new page is in the document (or about to be: lazy pages are waited for). */
export function landCover(selector = '[data-cover-target]') {
  const cover = picked;
  picked = null;
  if (!cover || still() || performance.now() - cover.at > CLICK_LASTS) return;
  const since = performance.now();
  const look = () => {
    const target = document.querySelector<HTMLElement>(selector);
    if (target?.offsetWidth) fly(cover, target);
    else if (performance.now() - since < WAIT_FOR_PAGE) requestAnimationFrame(look);
  };
  look();
}

function fly(cover: NonNullable<typeof picked>, target: HTMLElement) {
  // Its own entrance would show the same cover twice.
  target.style.animation = 'none';
  const to = target.getBoundingClientRect();
  const copy = document.createElement('img');
  copy.src = cover.src;
  copy.alt = '';
  copy.className = 'cover-flight';
  Object.assign(copy.style, {
    left: `${to.left}px`,
    top: `${to.top}px`,
    width: `${to.width}px`,
    height: `${to.height}px`,
  });
  document.body.append(copy);
  target.style.visibility = 'hidden';

  const scale = cover.box.width / to.width;
  const move = copy.animate(
    [
      {
        transform: flightTransform(cover.box, to),
        // Drawn scaled, so the corner has to be larger by as much to look the same.
        borderRadius: `${Number.parseFloat(cover.radius) / scale}px`,
      },
      { transform: 'none', borderRadius: getComputedStyle(target).borderTopLeftRadius },
    ],
    { duration: FLIGHT, easing: 'cubic-bezier(0.22, 1, 0.3, 1)' },
  );
  const land = () => {
    target.style.visibility = '';
    // The page may show a sharper or another picture: the copy melts into it.
    copy
      .animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' })
      .finished.then(
        () => copy.remove(),
        () => copy.remove(),
      );
  };
  move.finished.then(land, land);
}
