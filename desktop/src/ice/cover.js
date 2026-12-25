// The colors of a picture: a page in its hue, light and dark, and an accent. theme.js finds them among the pixels and keeps every text readable on them, see CATALOG.md.
import { pictureColors } from './theme.js'

/** Colors of a picture for setTheme(): a calm page for each theme and an accent. The browser must be allowed to read the picture: the same site, or crossorigin="anonymous" and CORS.
 * @param {HTMLImageElement} img */
export async function coverColors(img) {
  await img.decode()
  const canvas = img.ownerDocument.createElement('canvas'), brush = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d', {willReadFrequently:true}))
  // The browser averages the picture down by itself, so noise and thin lines weigh little.
  canvas.width = canvas.height = 40
  brush.drawImage(img, 0, 0, 40, 40)
  let pixels
  try { pixels = brush.getImageData(0, 0, 40, 40).data }
  catch { throw new TypeError(`The colors of a picture from another site cannot be read. Give the img crossorigin="anonymous"; the site has to allow it too: ${img.currentSrc}`) }
  return pictureColors(pixels)
}

/** data-ice-cover="id of an img", or empty for the first img inside: the part of the page takes the colors of the picture, and of the next one when that has loaded.
 * The colors are written as data-ice-light, data-ice-dark and data-ice-accent, which the page watches anyway.
 * @param {HTMLElement} el */
export function mountCover(el) {
  const doc = el.ownerDocument, picture = () => /** @type {HTMLImageElement|null} */ (el.dataset.iceCover ? doc.getElementById(el.dataset.iceCover) : el.querySelector('img'))
  let turn = 0
  const read = async () => {
    const img = picture(), now = ++turn
    if (!img?.complete || !img.naturalWidth) return
    try {
      const {light, dark, accent} = await coverColors(img)
      // A quick listener skips a track: only the last picture counts.
      if (now === turn) Object.assign(el.dataset, {iceLight:light, iceDark:dark, iceAccent:accent})
    } catch (error) { if (now === turn) console.warn('Ice: ' + /** @type {Error} */ (error).message, el) }
  }
  // The event does not bubble. A framework may put another img in the place of this one, so the page is listened to and not the picture.
  const loaded = event => { if (event.target === picture()) read() }
  doc.addEventListener('load', loaded, true)
  read()
  return () => { turn++; doc.removeEventListener('load', loaded, true) }
}
