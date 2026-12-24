/** A cover under the pointer turns towards it, and the light on it follows. One listener for all covers. */
export function tiltCovers(): () => void {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let cover: HTMLElement | null = null;
  let box: DOMRect | null = null;
  let at = { x: 0, y: 0 };
  let frame = 0;

  const drop = () => {
    for (const name of ['--tilt-x', '--tilt-y', '--glare-x', '--glare-y'])
      cover?.style.removeProperty(name);
    cover?.removeAttribute('data-tilt');
    cover = null;
  };
  const turn = () => {
    frame = 0;
    if (!cover || !box) return;
    const x = (at.x - box.left) / box.width;
    const y = (at.y - box.top) / box.height;
    cover.style.setProperty('--tilt-x', `${((x - 0.5) * 11).toFixed(2)}deg`);
    cover.style.setProperty('--tilt-y', `${((0.5 - y) * 11).toFixed(2)}deg`);
    cover.style.setProperty('--glare-x', `${(x * 100).toFixed(1)}%`);
    cover.style.setProperty('--glare-y', `${(y * 100).toFixed(1)}%`);
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || still.matches) return;
    const next = (e.target as Element).closest?.<HTMLElement>('.cover-art') ?? null;
    if (next !== cover) {
      drop();
      cover = next;
      box = next?.getBoundingClientRect() ?? null;
      next?.setAttribute('data-tilt', '');
    }
    if (!cover) return;
    at = { x: e.clientX, y: e.clientY };
    frame ||= requestAnimationFrame(turn);
  };
  document.addEventListener('pointermove', move, { passive: true });
  document.addEventListener('pointerleave', drop);
  document.addEventListener('wheel', drop, { passive: true });
  return () => {
    cancelAnimationFrame(frame);
    drop();
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerleave', drop);
    document.removeEventListener('wheel', drop);
  };
}
