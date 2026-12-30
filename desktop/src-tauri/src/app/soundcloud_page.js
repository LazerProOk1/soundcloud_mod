// Runs in the window of soundcloud.com (soundcloud.rs) with `press` set to true or false.
// Tells what the page shows, and presses the like button of the open song when asked to.
// Nothing of the sign-in is read here but the number of the account, which the page itself holds.
((press) => {
  const seen = (e) => !!e && e.getClientRects().length > 0;
  // Signed in, SoundCloud shows a newer page of the song in a frame of the old one.
  const frames = [...document.querySelectorAll('iframe')].filter(seen);
  const inner = frames.flatMap((frame) => {
    try {
      return frame.contentDocument ? [frame.contentDocument] : [];
    } catch {
      return [];
    }
  });
  const pages = [document, ...inner];

  const called = (b) => (b.ariaLabel || b.title || b.textContent || '').trim();
  const likes = (page) => {
    const old = page.querySelector('.listenEngagement .sc-button-like');
    if (seen(old)) return old;
    // Comments and the player have hearts too: the one of the song shares the smallest block with
    // the name of the song.
    const hearts = [...page.querySelectorAll('button')].filter(
      (b) => seen(b) && b.querySelector('svg') && /^(like|unlike|liked)\b/i.test(called(b)),
    );
    const outside = hearts.filter((b) => !b.closest('.playControls, [class*=omment]'));
    let block = [...page.querySelectorAll('h1')].find(seen);
    for (; block; block = block.parentElement) {
      const heart = outside.find((b) => block.contains(b));
      if (heart) return heart;
    }
    return null;
  };
  const heart = pages.map(likes).find(Boolean) ?? null;
  const liked = heart
    ? heart.classList.contains('sc-button-selected') || /^(unlike|liked)\b/i.test(called(heart))
    : null;
  if (press && heart) heart.click();

  const told = (name) => (window.__sc_hydration ?? []).find((it) => it.hydratable === name)?.data;
  const asked = pages.flatMap(
    (page) => page.defaultView?.performance.getEntriesByType('resource') ?? [],
  );
  // As text: Windows tells a number over 2147483647, as newer songs have, with a ".0" at its end.
  return JSON.stringify({
    // Set before the window goes to the next song: such a page is the last one still.
    ready: document.readyState === 'complete' && !window.scModLeft,
    account: told('meUser')?.id ?? null,
    signedIn: seen(document.querySelector('.header__userNavUsernameButton')),
    signedOut: [...document.querySelectorAll('.loginButton')].some(seen),
    song: told('sound')?.id ?? null,
    liked,
    // Until the page has read the likes of the listener, every heart is empty.
    likesKnown: asked.some((it) => /\/track_likes\/ids/.test(it.name)),
    check: pages.some((page) =>
      [...page.querySelectorAll('iframe')].some(
        (f) => /^https:\/\/[\w.-]*captcha-delivery\.com\//.test(f.src) && seen(f),
      ),
    ),
  });
})
