import { isDirectArtworkUrl, toImageCacheUrl } from './asset-url';

/** A cover whose pixels may be read; null when it cannot be had. */
export function loadCover(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    // Where the CDN is blocked, covers come through the image cache. The page's own recovery
    // (lib/scproxy) does not hear this image: it is not in the document.
    let fromCache = !isDirectArtworkUrl(url);
    img.onerror = () => {
      if (fromCache) {
        resolve(null);
        return;
      }
      fromCache = true;
      img.src = toImageCacheUrl(url);
    };
    img.src = url;
  });
}
