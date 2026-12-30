import { getProxyPort, getServerSecret, IMAGE_HOSTS } from './constants';
import { isMac } from './platform';
import { proxyInUse } from './proxy';

const ARTWORK_HOSTS = [
  'i.sndcdn.com',
  'i1.sndcdn.com',
  'i2.sndcdn.com',
  'i3.sndcdn.com',
  'i4.sndcdn.com',
];

export function isDirectArtworkUrl(url: string): boolean {
  try {
    const target = new URL(url);
    return (
      (target.protocol === 'https:' || target.protocol === 'http:') &&
      !target.username &&
      !target.password &&
      !target.port &&
      ARTWORK_HOSTS.includes(target.hostname)
    );
  } catch {
    return false;
  }
}

/** Resize only a known artwork filename, never a path component or token. */
export function resizeArtwork(url: string, size: string): string {
  // The covers that are found for tracks without one, see `artwork-fallback.ts`.
  const [, square] = /^t(\d+x\d+)$/.exec(size) ?? [];
  if (square && /^https:\/\/[\w-]+\.mzstatic\.com\//.test(url))
    return url.replace(/\d+x\d+(?=bb\.)/, square);
  if (!isDirectArtworkUrl(url)) return url;
  const target = new URL(url);
  const resized = target.pathname.replace(/-large(?=\.(?:jpe?g|png|webp)$)/i, () => `-${size}`);
  if (resized === target.pathname) return url;
  target.pathname = resized;
  return target.href;
}

/** Older SoundCloud artwork may exist at -large but not at the requested square size. */
export function originalArtworkSize(url: string): string | null {
  if (!isDirectArtworkUrl(url)) return null;
  const target = new URL(url);
  const original = target.pathname.replace(
    /-t(?:50x50|67x67|80x80|120x120|200x200|240x240|300x300|500x500|1080x1080)(?=\.(?:jpe?g|png|webp)$)/i,
    '-large',
  );
  if (original === target.pathname) return null;
  target.pathname = original;
  return target.href;
}

const THIS_COMPUTER = ['localhost', '127.0.0.1'];
const WHITELIST = [
  ...THIS_COMPUTER,
  'images.soundcloud.su',
  'api.soundcloud.su',
  'images.scdinternal.site',
  'api.scdinternal.site',
  'white.api.scdinternal.site',
  'white.images.scdinternal.site',
  'white.storage.scdinternal.site',
  'white.stream.scdinternal.site',
  'white.stream-premium.scdinternal.site',
  // Upstream mirrors (API, images, storage, relays) — every subdomain.
  'scnative.space',
  'unpkg.com',
  // SoundCloud CDN — load artwork directly, bypassing the image proxy
  ...ARTWORK_HOSTS,
];
const RETRY_BYPASS_CACHE_PARAM = '__scproxy_bust';
const LOCAL_PROXY_SHARDS = 20;

function withCacheBust(url: string): string {
  try {
    const next = new URL(url);
    next.searchParams.set(RETRY_BYPASS_CACHE_PARAM, `${Date.now()}`);
    return next.toString();
  } catch {
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}${RETRY_BYPASS_CACHE_PARAM}=${Date.now()}`;
  }
}

function hashShard(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 33 + value.charCodeAt(i)) >>> 0;
  }
  return hash % LOCAL_PROXY_SHARDS;
}

/** What the window may load by itself. It knows nothing of the listener's proxy: with one, nothing. */
export function isWhitelistedAssetUrl(url: string): boolean {
  try {
    const hostname = new URL(url).hostname;
    const allowed = proxyInUse() ? THIS_COMPUTER : WHITELIST;
    return allowed.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
  } catch {
    return true;
  }
}

function buildEncodedPayload(
  url: string,
  bypassCache: boolean,
): { encoded: string; target: string } {
  const target = bypassCache ? withCacheBust(url) : url;
  // Those who have a proxy take a picture where it lies; our servers help when it cannot be had there.
  const upstreams = proxyInUse() ? [url, ...IMAGE_HOSTS] : IMAGE_HOSTS;
  return {
    encoded: encodeURIComponent(btoa(JSON.stringify([target, ...upstreams]))),
    target,
  };
}

export function toScproxyUrl(url: string, { bypassCache = false } = {}): string {
  const { encoded, target } = buildEncodedPayload(url, bypassCache);

  const proxyPort = getProxyPort();
  if (proxyPort && !isMac()) {
    const shard = hashShard(target);
    return `http://scproxy-${shard}.localhost:${proxyPort}/${getServerSecret()}/p/${encoded}`;
  }

  return `scproxy://localhost/${encoded}`;
}

/**
 * Permanent on-disk image cache endpoint.
 * Stored in app_data_dir/images/, never cleared by idle/maintenance —
 * only by an explicit user action.
 */
export function toImageCacheUrl(url: string, { bypassCache = false } = {}): string {
  const { encoded, target } = buildEncodedPayload(url, bypassCache);

  const proxyPort = getProxyPort();
  if (proxyPort && !isMac()) {
    const shard = hashShard(target);
    return `http://scproxy-${shard}.localhost:${proxyPort}/${getServerSecret()}/img/${encoded}`;
  }

  return `scproxy://localhost/img/${encoded}`;
}

/** Recover the origin of a URL rewritten by proxiedAssetUrl before reaching an img. */
export function imageCacheOrigin(url: string): string | null {
  try {
    const cache = new URL(url);
    const match = /^(?:\/\w+)?\/img\/([^/]+)$/.exec(cache.pathname);
    if (!match) return null;
    const payload: unknown = JSON.parse(atob(decodeURIComponent(match[1])));
    if (!Array.isArray(payload) || typeof payload[0] !== 'string') return null;
    const origin = payload[0];
    const target = new URL(origin);
    if (
      (target.protocol !== 'https:' && target.protocol !== 'http:') ||
      target.username ||
      target.password ||
      isWhitelistedAssetUrl(origin)
    ) {
      return null;
    }
    // Prove it is the exact current app endpoint, port, secret, shard and payload, not a
    // remote path that merely looks like /img/... or the generic proxy endpoint.
    return toImageCacheUrl(origin) === url ? origin : null;
  } catch {
    return null;
  }
}

export function proxiedAssetUrl(
  url: string | null | undefined,
  { bypassCache = false } = {},
): string | null {
  if (!url) return null;
  if (!url.startsWith('http') || isWhitelistedAssetUrl(url)) return url;

  const proxyPort = getProxyPort();
  if (!proxyPort) {
    return url;
  }

  return toImageCacheUrl(url, { bypassCache });
}

/**
 * A picture for the system, which loads it itself and cannot find the local server by the names that
 * the window uses.
 */
export function onThisComputer(url: string | null): string | null {
  return (
    url?.replace(
      /^(?:scproxy:\/\/localhost|http:\/\/scproxy-\d+\.localhost:\d+\/\w+)(?=\/)/,
      `http://127.0.0.1:${getProxyPort()}/${getServerSecret()}`,
    ) ?? null
  );
}

/** The window loads a video by itself; with a proxy it has to ask the local server for it. */
export function videoUrl(url: string): string {
  if (!proxyInUse()) return url;
  return `http://127.0.0.1:${getProxyPort()}/${getServerSecret()}/video/${encodeURIComponent(url)}`;
}
