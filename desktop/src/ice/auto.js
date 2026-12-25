// One line instead of a setup script: <script type="module" src="ice/auto.js"></script>
// Settings are attributes of <body> (or of the element marked data-ice-root); change one and the page follows.
//   data-ice-style="soft|strict"   data-ice-surface="solid|gloss|clear|acrylic|glass"   data-ice-accent="#3366E6|ink"
//   data-ice-theme="light|dark|system"   data-ice-light="#FFFFFF"   data-ice-dark="#000000", by itself made from the accent
//   data-ice-light-pane, data-ice-dark-pane: the color of cards, menus and windows, by itself made from the page. Any color of CSS will do, var() too
//   data-ice-cover="id of an img": the colors come from the picture   data-ice-prefix: the variables are called --ice-ink and not --ink
import * as Ice from './index.js'

const root = /** @type {HTMLElement} */ (document.querySelector('[data-ice-root]') ?? document.body)
const system = matchMedia('(prefers-color-scheme: dark)')
function colors() {
  const {iceTheme = 'system', iceLight, iceDark, iceAccent, iceLightPane, iceDarkPane} = root.dataset
  const dark = iceTheme === 'dark' || (iceTheme !== 'light' && system.matches)
  return {theme:/** @type {'dark'|'light'} */ (dark ? 'dark' : 'light'), light:iceLight, dark:iceDark, accent:iceAccent, lightPane:iceLightPane, darkPane:iceDarkPane}
}
Ice.mountIce(root, {...colors(), watch:true})
const update = () => Ice.setTheme(root, colors())
if (root.hasAttribute('data-ice-cover')) Ice.mountCover(root)
// data-ice-theme-toggle on a button: the other theme opens as a circle from it. "ice-theme" says which, to remember it.
root.addEventListener('click', event => {
  const button = /** @type {HTMLElement|null} */ (/** @type {Element} */ (event.target).closest('[data-ice-theme-toggle]'))
  if (!button) return
  const theme = root.dataset.tone === 'dark' ? 'light' : 'dark'
  Ice.transitionTheme(button, () => { root.dataset.iceTheme = theme; update() })
  button.dispatchEvent(new CustomEvent('ice-theme', {bubbles:true, detail:{theme}}))
})
system.addEventListener('change', update)
new MutationObserver(update).observe(root, {attributes:true, attributeFilter:['data-ice-style', 'data-ice-theme', 'data-ice-light', 'data-ice-dark', 'data-ice-accent', 'data-ice-light-pane', 'data-ice-dark-pane']})
// For scripts without modules: Ice.toast(…), Ice.busy(…).
Object.assign(window, {Ice})
