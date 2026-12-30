import {
  imageCacheOrigin,
  isDirectArtworkUrl,
  isWhitelistedAssetUrl,
  originalArtworkSize,
  toImageCacheUrl,
  toScproxyUrl,
} from './asset-url';
import { proxyInUse } from './proxy';

// Retry URLs belong to a particular source, not to the lifetime of a recycled image.
const attempts = new WeakMap<HTMLImageElement, { expected: string; remaining: string[] }>();
const hiddenByRecovery = new WeakMap<HTMLImageElement, string>();
const imgSrcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!;

/** The last way to a picture: from where it lies, unless that would go past the listener's proxy. */
function lastWay(url: string): string[] {
  if (!proxyInUse()) return [url];
  const original = originalArtworkSize(url);
  return original ? [toImageCacheUrl(original)] : [];
}

function restoreDisplay(img: HTMLImageElement) {
  const previous = hiddenByRecovery.get(img);
  if (previous !== undefined) {
    if (img.style.display === 'none') img.style.display = previous;
    hiddenByRecovery.delete(img);
  }
}

Object.defineProperty(HTMLImageElement.prototype, 'src', {
  set(this: HTMLImageElement, url: string) {
    restoreDisplay(this);
    attempts.delete(this);
    if (url?.startsWith('http') && !isWhitelistedAssetUrl(url)) {
      const first = toImageCacheUrl(url);
      attempts.set(this, {
        expected: first,
        remaining: [toImageCacheUrl(url, { bypassCache: true }), ...lastWay(url)],
      });
      imgSrcDesc.set!.call(this, first);
    } else {
      imgSrcDesc.set!.call(this, url);
    }
  },
  get() {
    return imgSrcDesc.get!.call(this);
  },
});

// React writes the attribute and does not come through `src` above.
const setAttribute = HTMLImageElement.prototype.setAttribute;
HTMLImageElement.prototype.setAttribute = function (name: string, value: string) {
  const past =
    name === 'src' &&
    !!proxyInUse() &&
    String(value).startsWith('http') &&
    !isWhitelistedAssetUrl(value);
  setAttribute.call(this, name, past ? toImageCacheUrl(value) : value);
};

document.addEventListener(
  'error',
  (event) => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement)) return;
    const source = img.currentSrc || img.src;
    let attempt = attempts.get(img);
    if (attempt?.expected !== source) {
      // React/markup may use setAttribute instead of the JS src setter.
      attempt = undefined;
      if (isDirectArtworkUrl(source)) {
        const original = originalArtworkSize(source);
        attempt = {
          expected: source,
          remaining: [toImageCacheUrl(source), ...(original ? [toImageCacheUrl(original)] : [])],
        };
      } else {
        const origin = imageCacheOrigin(source);
        if (origin) attempt = { expected: source, remaining: lastWay(origin) };
      }
    }
    const next = attempt?.remaining.shift();
    if (next && attempt) {
      // The failed attempt is internal: let component onError run only after retries are exhausted.
      event.stopPropagation();
      restoreDisplay(img);
      attempt.expected = next;
      attempts.set(img, attempt);
      imgSrcDesc.set!.call(img, next);
      return;
    }
    if (!hiddenByRecovery.has(img)) hiddenByRecovery.set(img, img.style.display);
    img.style.display = 'none';
  },
  true,
);

document.addEventListener(
  'load',
  (event) => {
    if (event.target instanceof HTMLImageElement) restoreDisplay(event.target);
  },
  true,
);

// Hook fetch()
const origFetch = window.fetch.bind(window);
window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  if (typeof input === 'string' && input.startsWith('http') && !isWhitelistedAssetUrl(input)) {
    input = toScproxyUrl(input);
  } else if (
    input instanceof Request &&
    input.url.startsWith('http') &&
    !isWhitelistedAssetUrl(input.url)
  ) {
    input = new Request(toScproxyUrl(input.url), input);
  }
  return origFetch(input, init);
}) as typeof fetch;
