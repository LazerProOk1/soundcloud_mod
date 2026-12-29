# Ice catalog

Every part of the kit: what it is for, its markup, attributes, events and calls. Find the need in the index, open that section, copy the block, change the words. The `html` blocks are complete fragments and are mounted by `tests/ice-catalog.html`; the names in this file are compared with the code by `tests/ice-catalog.test.mjs`.

## Index

| You need | Take | Section |
|---|---|---|
| The two lines, theme, accent, density | `ice.css`, `auto.js`, `data-ice-*` on `<body>` | [Setup](#setup) |
| React, Vue, Svelte, a router | `mountIce(root, {watch:true})` | [Frameworks](#frameworks) |
| Only some parts next to a framework with its own switches and tabs | `mountIce(root, {parts:['icons', 'glare']})` | [Only some parts](#only-some-parts) |
| Less CSS on a page that needs a few parts; Tailwind and other layers | `core.css`, `layer(ice)` | [Styles in parts](#styles-in-parts) |
| The page has an `--ink` or a `--line` of its own | `data-ice-prefix` | [Names of variables](#names-of-variables) |
| Types of the calls and events | `index.d.ts` | [TypeScript](#typescript) |
| A page with a sidebar, a header, a side panel | `.ice-app` | [App shell](#app-shell) |
| Sections at the bottom of a phone, under the thumb | `.ice-tabbar` | [App shell](#app-shell) |
| The name or the logo of the product over the menu | `.ice-brand` | [App shell](#app-shell) |
| The name of a page, a line about it, its actions | `.ice-head` | [Page heading](#page-heading) |
| One name over several cards | `.ice-section` | [Page heading](#page-heading) |
| Where the page stands: Projects / Website / Settings | `.ice-path` | [Path and pages](#path-and-pages) |
| Pages of a long list | `data-ice-pages` | [Path and pages](#path-and-pages) |
| Two panels, the line between them can be pulled | `.ice-split`, `.ice-grip` | [Panels](#panels) |
| Any button; saving, sending, deleting | `.ice-button`, `.ice-quiet`, `busy()`, `data-ice-hold` | [Buttons](#buttons) |
| An icon, two icons that turn into each other | `data-ice-icon` | [Icons](#icons) |
| An icon the kit does not have | `addIcons()` | [Icons](#icons) |
| A hint for an icon button | `data-ice-tip` | [Tooltip](#tooltip) |
| Actions behind a button, a sort choice, a small form | `data-ice-popover` | [Menu and popover](#menu-and-popover) |
| Details of a person or a thing when the pointer rests on its name | `data-ice-card` | [Card on hover](#card-on-hover) |
| Actions on a right click | `data-ice-context` | [Menu and popover](#menu-and-popover) |
| Text, search, select, textarea, validation | `.ice-field`, `.ice-label` | [Fields](#fields) |
| Fields side by side in a form | `.ice-fields` | [Fields](#fields) |
| One of many: region, branch, a person with a photo, state | `<select>` in `.ice-field`, `data-ice-search`, `data-image` | [Select](#select) |
| A date, a period: due date, report from and to | `data-ice-date`, `setDate()` | [Dates](#dates) |
| A code from a message or an authenticator | `data-ice-code` | [Code](#code) |
| Files to upload | `.ice-drop` | [File drop](#file-drop) |
| On/off, one of several, a tick | `role="switch"`, `role="radio"`, `role="checkbox"` | [Switches](#switches) |
| One of a few colors | `.ice-swatches` | [Switches](#switches) |
| A value on a line: volume, zoom | `input.ice-range` | [Slider](#slider) |
| A hue, a temperature: a value on a line of colors | `input.ice-range` with `data-colors` | [Slider](#slider) |
| A range on a line, “from” and “to”: price, hours, dates | `.ice-range-pair` | [Slider](#slider) |
| Rows that open, move, appear and leave | `.ice-list`, `moveList()` | [List](#list) |
| Rows inside a row: subtasks, folders, answers | `.ice-list` in a list, `data-level` | [List](#list) |
| A card with a heading: a server, an order, a chart with its name | `.ice-sheet` | [Sheet](#sheet) |
| What is known about one thing: name and value | `.ice-facts` | [Facts](#facts) |
| Things with a picture: games, projects, files | `.ice-tiles`, `.ice-tile` | [Tiles](#tiles) |
| Data with columns, sorting, bulk actions | `.ice-table` | [Table](#table) |
| A search and filters over a table or a list | `.ice-tools` | [Table](#table) |
| Values over time or by group: requests, load, sales | `.ice-chart`, `setChart()` | [Charts](#charts) |
| Code, a command to copy, what changed in a file, a picture among them | `.ice-source`, `data-ice-source="diff"` | [Source](#source) |
| Text to read: a report, notes, Markdown turned into HTML | `.ice-prose` | [Text](#text) |
| Lines that keep coming: a build, a server, an agent at work | `.ice-log`, `data-ice-follow` | [Journal and feed](#journal-and-feed) |
| Who did or said what: history, comments, messages | `.ice-feed` | [Journal and feed](#journal-and-feed) |
| One figure with its change and trend | `.ice-stat`, `.ice-spark` | [Figures](#figures) |
| Sections of a page: orders and returns, open and closed | `data-ice-tabs="line"` | [Tabs](#tabs) |
| Switching a view in place; one of a few on screen: grid or list, day or week | `data-ice-tabs` | [Tabs](#tabs) |
| A row of the page that scrolls sideways and shows that there is more | `data-ice-fade` | [Tabs](#tabs) |
| The same choice as a field of a form | `data-ice-tabs` with `role="radio"` | [Tabs](#tabs) |
| A setting: words on the left, a control on the right; a sheet of them | `.ice-setting`, `.ice-settings` | [Switches](#switches) |
| Hidden details, FAQ | `data-ice-disclosure` | [Disclosure](#disclosure) |
| A form or a decision over the page | `dialog.ice-dialog`, `openDialog()` | [Dialog](#dialog) |
| ⌘K: find and run anything | `mountPalette()` | [Command palette](#command-palette) |
| “Saved”, “Could not send”, undo | `toast()`, `data-ice-toast` | [Toast](#toast) |
| A message that stays in the page: a warning, a failed setup | `.ice-note` | [Note](#note) |
| Download, upload, load, quota | `.ice-progress`, `.ice-ring`, `.ice-load` | [Progress](#progress) |
| Content or an answer is on its way | `.ice-skeleton`, `.ice-shine`, `data-ice-beam` | [Waiting](#waiting) |
| A number that changes | `data-ice-number`, `countTo()` | [Numbers](#numbers) |
| A floating strip of tools or choices | `.ice-dock` | [Dock](#dock) |
| A state or a kind in a row: late, ready, paid | `.ice-tag` with `data-ice-tone` | [Small pieces](#small-pieces) |
| Tags, counters, avatars, empty state | `.ice-tag`, `.ice-count`, `.ice-avatar`, `.ice-empty` | [Small pieces](#small-pieces) |
| Copy a text, also one the page does not show: a key, a link | `data-ice-copy`, `setCopy()` | [Small pieces](#small-pieces) |
| Something of yours should appear, leave or move | `enter()`, `exit()`, `springTo()` | [Motion](#motion) |
| A light/dark button | `data-ice-theme-toggle` | [Setup](#setup) |
| A dark part of a light page or the reverse: a player, a game table, a preview | `data-ice-theme` on it | [A part in another theme](#a-part-in-another-theme) |
| A player, an album, a game in the colors of its cover | `data-ice-cover`, `coverColors()` | [Colors of a cover](#colors-of-a-cover) |
| Glass, acrylic, plain | `data-ice-surface` | [Materials](#materials) |
| The light of a button on the edge of your own element | `.ice-glare-edge` | [Materials](#materials) |
| Colors and sizes for your own CSS | `var(--ink)`, `var(--ice-r)` | [Tokens](#tokens) |
| A color picker | `mountSpectrum()` | [Color picker](#color-picker) |

## Setup

```text
<link rel="stylesheet" href="ice/ice.css">
<script type="module" src="ice/auto.js"></script>

<body data-ice-style="strict" data-ice-surface="acrylic" data-ice-accent="#3366E6">
```

`auto.js` mounts everything inside `<body>` and whatever appears there later. To limit it to a part of the page, put `data-ice-root` on that element. Settings are live: change an attribute and the page follows. Use HTTP; modules do not load from `file://`, and `python3 -m http.server` drops some of these many small files: take `npx serve` or the server of the project.

| Attribute | Values |
|---|---|
| `data-ice-style` | `soft` (default): 14 px text, 42 px rows, larger radii, accent in controls. `strict`: 13 px, 36 px rows, small radii, accent only on the main action. Tools and dashboards read best in `strict` |
| `data-ice-surface` | `solid`, `gloss`, `clear`, `acrylic`, `glass`. Without it: opaque, no material |
| `data-ice-theme` | `system` (default), `light`, `dark` |
| `data-ice-accent` | The brand, or `ink`, the color of the text. Default: `#3366E6`, in strict `ink`. A pale color is deepened where it fills a button |
| `data-ice-title` | `wide`: the name of a page in Unbounded. Without it: Onest, like the rest. See [Page heading](#page-heading) |
| `data-ice-light`, `data-ice-dark` | Page color of each theme. Light is `#FFFFFF`; dark is made from the accent, almost black with a breath of its hue, plain with `ink`. Pure black: `data-ice-dark="#000000"` |
| `data-ice-light-pane`, `data-ice-dark-pane` | Color of cards, menus and windows of each theme, for a white card on a grey page. Without it they are made from the page. It has to be as light or as dark as the page, one text stands on both |
| `data-ice-prefix` | Colors and sizes are written only with long names, see [Names of variables](#names-of-variables) |

A color is any color of CSS: `#6E5FD8`, `rgb(110 95 216)`, `oklch(.6 .2 290)`, `var(--brand)`. A transparent one is read as if it were opaque.

A button that switches the theme needs one attribute with `auto.js`:

```html
<button class="ice-quiet ice-square" data-ice-theme-toggle data-ice-tip="Theme"><i data-ice-icon="moon"></i></button>
```

The kit swaps the sign itself; text next to the icon is fine. It sends `ice-theme` with `detail.theme`. To remember the choice, store it and set `data-ice-theme` on `<body>` before the page is drawn. A `<body>` with any of these attributes stays unseen until it is dressed; `<meta name="color-scheme" content="light dark">` keeps the moment before it dark in a dark system. With `mountIce` the attribute only keeps the sign right; switch the theme with `transitionTheme`, see [Motion](#motion).

Set `lang` on `<html>`. It picks the few words the kit says itself (English and Russian are built in, see `words.js`) and the format of numbers.

Calls come from the module, `import { toast, busy } from './ice/index.js'`, or from the global `Ice` that `auto.js` creates.

## A part in another theme

```html
<section class="ice-sheet" data-ice-theme="dark">…</section>
<section class="table" data-ice-theme="dark" data-ice-dark="#123B2C">…</section>
```

- `data-ice-theme` goes on any element inside the page: `dark`, `light` or `system`. `data-ice-dark`, `data-ice-light`, the two for cards and `data-ice-accent` next to it are the colors of this part; what it does not say comes from around it, so the part follows the accent and the style of the page. Everything in it, words, states and charts too, is counted for its own background and keeps the contrast.
- The part is painted in its page color. Corners and padding are yours, `.ice-sheet` brings its own.
- Menus, lists, dialogs and tooltips opened in it wear its theme, toasts the one of the page. `data-ice-theme-toggle` switches the page from anywhere.
- It works with `mountIce` too. Change the attribute or take it away at any time.

## Colors of a cover

```html
<section class="ice-sheet" data-ice-theme="dark" data-ice-cover>
  <img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80'%3E%3Crect width='80' height='80' fill='%23b3402e'/%3E%3C/svg%3E" alt="Cover" width="80" height="80"><strong>Night drive</strong>
  <button class="ice-button" data-main>Play</button>
</section>
```

`data-ice-cover` gives a [part in another theme](#a-part-in-another-theme) a page in the hue of the picture and an accent from it. The hue that covers the most of the picture wins, a small bright spot does not. The page stays calm and the text on it keeps its contrast whatever the picture is; a picture without colors gives grays and the accent `ink`.

- Empty, it takes the first `<img>` inside; with a value, the one of that `id`, which may lie anywhere on the page. On `<body>` it colors the whole page.
- Change `src`, or put another `<img>` there: the new colors come when the picture has loaded, and the background flows into them. When covers are skipped quickly, only the last one counts.
- The browser lets a page read only pictures of its own site. For one from elsewhere write `crossorigin="anonymous"`, and that site has to allow it with CORS; otherwise the colors stay and a warning is in the console.
- By hand, for a root of `mountIce`: `setTheme(root, {theme:'dark', ...await coverColors(img)})`. It returns `{light, dark, accent}`. `pictureColors(pixels)` in `theme.js` does the same from raw pixels, in Node too: count them once and keep them with the track.

## Frameworks

Mount once on an element that wraps the whole app. `watch:true` picks up everything rendered later and releases what left. React in full; Vue and Svelte do the same in their mounted hooks:

```jsx
import './ice/ice.css'
import { useLayoutEffect, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { busy, mountIce, moveList, openDialog, setTheme, toast } from './ice/index.js'

export default function App() {
  const root = useRef(null), list = useRef(null), dialog = useRef(null)
  const [theme, setMode] = useState('system'), [games, setGames] = useState([{id:'a', name:'Star Courier'}, {id:'b', name:'Night Relay'}])
  useLayoutEffect(() => mountIce(root.current, {style:'strict', surface:'acrylic', watch:true}), [])
  useLayoutEffect(() => { setTheme(root.current, {theme, accent:'#8FB3FF'}) }, [theme])

  // Rows are React's: it changes them, moveList animates the difference.
  const move = update => moveList(list.current, ':scope > li', row => row.dataset.id, () => flushSync(update))
  function remove(id) {
    move(() => setGames(all => all.filter(game => game.id !== id)))
    toast('Game removed', {action:{label:'Undo', onClick:() => move(() => setGames(games))}})
  }
  // ice-* events bubble and are not React events: one listener on the root, data-key says who sent it.
  useEffect(() => {
    const onChange = ({target, detail}) => { if (target.dataset.key === 'theme') setMode(detail.value) }
    const onSelect = ({target, detail}) => { if (detail.value === 'remove') remove(target.closest('[data-game]').dataset.game) }
    const el = root.current
    el.addEventListener('ice-change', onChange)
    el.addEventListener('ice-select', onSelect)
    return () => { el.removeEventListener('ice-change', onChange); el.removeEventListener('ice-select', onSelect) }
  })
  async function add(event) {
    event.preventDefault()
    const form = event.currentTarget, name = new FormData(form).get('name')
    await busy(form.querySelector('[data-main]'), () => new Promise(done => setTimeout(done, 800)))
    dialog.current.close()
    form.reset()
    move(() => setGames(all => [...all, {id:crypto.randomUUID(), name}]))
  }
  return <div ref={root}>
    <div role="tablist" aria-label="Theme" data-ice-tabs="" data-key="theme">
      {['light', 'dark', 'system'].map(value => <button key={value} role="tab" data-value={value} aria-selected={theme === value}>{value}</button>)}</div>
    <button className="ice-button" data-main="" onClick={() => openDialog(dialog.current)}><i data-ice-icon="plus" />Add game</button>
    <ul className="ice-list" ref={list}>{games.map(game => <li className="ice-row" key={game.id} data-id={game.id}>{game.name}
      <span className="ice-push">
        <button className="ice-quiet ice-square" data-ice-popover="" aria-controls={'menu-' + game.id} aria-label={'Actions for ' + game.name}><i data-ice-icon="ellipsis" /></button>
        <div id={'menu-' + game.id} data-game={game.id} role="menu" aria-label="Actions" hidden><button role="menuitem" data-value="remove" data-ice-danger="">Remove</button></div>
      </span></li>)}</ul>
    <dialog ref={dialog} className="ice-dialog ice-material" aria-labelledby="add-title"><form className="ice-form" onSubmit={add}>
      <h2 id="add-title">Add a game</h2>
      <label className="ice-label"><span>Name</span><span className="ice-field"><input name="name" required /></span></label>
      <footer><button type="button" className="ice-quiet" data-ice-close="">Cancel</button><button className="ice-button" data-main="">Add</button></footer>
    </form></dialog>
  </div>
}
```

`mountIce` returns the function that undoes it, which is what an effect wants. Options of both calls: `theme` (`light`, `dark`, `system`), `accent`, page colors `light` and `dark`, colors of cards `lightPane` and `darkPane`; `panel` and `pane` set them whatever the theme. Any color of CSS will do, a wrong one is a `TypeError`. Of `mountIce` alone: `style`, `surface`, `watch`, `rate` (speed, 1 by default), `enabled:false` for no motion, `parts`, `prefix`. Later: `setStyle(root, 'soft')`, `setSurface(root, 'glass')`.

The kit owns three things in the DOM; leave them to it:

1. **The inside of a mounted element.** Render `<i data-ice-icon="send" />`, `<button role="switch" />`, `<span data-ice-number={n} />`, `.ice-ring`, `.ice-progress` empty and change only their attributes.
2. **`aria-checked`, `aria-selected`, `aria-expanded`.** The kit flips them on a press and then sends the event. Copy the new value into state from the event. To drive them yourself, pass `controlled:true`; then colors are yours too.
3. **The place of an open menu.** On the first open the panel moves to the mounted root. Wrap a trigger and its panel in an element of their own, as above, and render nothing conditional beside them.

Rows of a sorted table: `ice-sort` with `event.preventDefault()`, then `moveList` around `flushSync(() => setSort(event.detail))`.

## Only some parts

A framework that has its own switches and tabs, Radix, Headless UI, takes from the kit only what it wants. The rest of the markup is left as it was drawn:

```js
useLayoutEffect(() => mountIce(root.current, {parts:['icons', 'glare'], watch:true}), [])
```

`iceParts` lists the names. `controls`: `role="switch"`, `checkbox`, `radio` and `.ice-hover`. `icons`: `data-ice-icon`. `live`: numbers, tooltips, copy buttons, sparks. `presets`: menus, tabs, disclosure, toasts, entrances. `parts`: fields, lists, dialogs, the shell. The others are called like their sections: `data` (table, progress), `charts`, `sheets`, `magic`, `glare`, `refraction`, `dock`, `hold`, `select`, `date`, `pages`, `code`, `grip`, `cover`. An unknown name is a `RangeError`. `data`, `sheets`, `date` and `pages` draw signs and bring `icons` along.

One part on one element, without a root that watches: `mountIcons(el)`, `mountLive(el)`, `mountParts(el)`, `mountData(el)`, `mountCharts(el)` and `mountSheets(el)` look inside `el`, return the function that undoes it, and its `scan()` picks up what came later. `mountSelect(select)`, `mountDate(field)`, `mountPages(nav)`, `mountCode(input)` and `mountGrip(line)` take the element itself and return `{destroy()}`, `mountCover(el)` returns the function. Colors come from `setTheme(el)` on any element around with the class `ice-ui`.

## Styles in parts

`ice.css` is everything, 40 KB gzipped. A site that counts them takes `core.css`, 31 KB, and adds the files of the parts it uses, in any order; the looks are the same:

```css
@import './ice/core.css';
@import './ice/sheet.css';
```

| File | Parts |
|---|---|
| `core.css` | Everything that is not below |
| `sheet.css` | Sheet, facts, source, journal and feed |
| `prose.css` | Text |
| `calendar.css` | Dates |
| `chart.css` | Charts and figures |
| `magic.css` | `.ice-magic`, `hoverLabel()` |
| `spectrum.css` | Color picker |

The scripts need no such care: a bundler takes from `index.js` what is imported, and `auto.js` is for pages without a bundler.

### Tailwind and other layers

The styles of the kit are in no layer, and what is in no layer wins over everything that is: a utility of Tailwind 4 on a button of the kit would do nothing. Put the kit into a layer of its own, after the reset and before the utilities:

```css
@layer theme, base, ice, components, utilities;
@import 'tailwindcss';
@import './ice/ice.css' layer(ice);
```

The order is decided by the first line, so keep it first. Then `<button class="ice-button px-10">` has the padding of the utility, and the kit looks as it does without layers. Any single file goes the same way: `@import './ice/button.css' layer(ice);`. A bundler has to see the kit through `@import` in CSS; an `import './ice/ice.css'` in JavaScript has no layer.

## Names of variables

Every style reads a variable by its long name first and by the short one after it: `var(--ice-ink, var(--ink))`. Usually the kit writes the short ones, which are pleasant in your own CSS, see [Tokens](#tokens). A page that has an `--ink`, a `--line` or a `--time` of its own takes `data-ice-prefix` on `<body>`, or `prefix:true` in `mountIce`: everything is then written only as `--ice-ink`, `--ice-line`, `--ice-control`, and neither side sees the variables of the other. Set it before mounting.

To take single files, give them these names, each as `--ice-…`. Colors come all at once from `setTheme` or `applyTokens`; sizes are defined in the file in brackets, or by you on `.ice-ui`. What is not listed has a value of its own.

| File | Colors | Sizes, fonts and curves |
|---|---|---|
| `animate.css` | none | none |
| `base.css` | accent focus idle ink line neutral on panel surface wash | mono text (`parts.css`) |
| `button.css` | faint ink line on panel | control press-in radius release (`base.css`), r small text (`parts.css`) |
| `calendar.css` | accent faint focus ink line on solid | control press-in release (`base.css`), r r-pane small text (`parts.css`) |
| `chart.css` | accent danger-ink faint focus ink line ok pane-bg panel | r-pane small text (`parts.css`) |
| `data.css` | accent danger-ink faint ink line on panel solid | row small text (`parts.css`) |
| `highlight.css` | none | none |
| `live.css` | accent faint ink panel | small (`parts.css`) |
| `magic.css` | accent line on panel | none |
| `parts.css` | accent danger-ink faint focus idle ink line ok on panel shade solid warn | control font press-in release (`base.css`) |
| `presets.css` | accent faint focus idle ink line panel wash | r r-pane text (`parts.css`) |
| `prose.css` | faint idle ink line | mono r small text (`parts.css`) |
| `sheet.css` | accent danger-ink faint focus idle ink line ok panel warn | font (`base.css`), mono r r-pane row sheet-pad small text (`parts.css`) |
| `spectrum.css` | none | none |
| `surface.css` | ink line panel solid | none |

`core.css` and `ice.css` need nothing: they contain `base.css` and `parts.css`.

## TypeScript

`index.d.ts` lies next to `index.js`, nothing to set up: names of icons, surfaces and appearances are checked, and `addEventListener` knows the events of the kit.

```ts
import { mountIce, icon, type Command, type IceOptions } from './ice/index.js'

const options: IceOptions = {style:'strict', surface:'acrylic', watch:true}
const undo = mountIce(document.body, options)
document.addEventListener('ice-select', ({detail}) => console.log(detail.value, detail.rows?.length))
```

Every module has types of its own, `ice/icons.js` as well as `ice/select.js`; after `import './ice/auto.js'` the global `Ice` is typed too. `IconName` is the names of the kit, `KitIconName`, and those a project has declared, see [Icons](#icons).

## App shell

A sidebar and one pane; an optional panel on the right. Below 820 px the sidebar becomes a drawer that follows the finger.

```html
<div class="ice-app">
  <aside class="ice-side" id="side">
    <a class="ice-brand" href="#home"><i>N</i><span>North</span></a>
    <nav class="ice-nav" aria-label="Sections">
      <a href="#home" aria-current="page"><i data-ice-icon="home"></i>Overview</a>
      <a href="#deploys"><i data-ice-icon="rocket"></i>Deploys<b>12</b></a>
    </nav>
    <section><h2>Projects</h2><nav class="ice-nav" aria-label="Projects"><a href="#site">Website</a></nav></section>
    <footer><button class="ice-quiet"><i data-ice-icon="settings"></i>Settings</button></footer>
  </aside>
  <main class="ice-pane">
    <div class="ice-main">
      <header class="ice-bar">
        <button class="ice-quiet ice-square ice-side-button" data-ice-side="side" aria-label="Menu"><i data-ice-icon="sidebar"></i></button>
        <h1>Overview</h1>
        <button class="ice-button ice-push" data-main><i data-ice-icon="plus"></i>New project</button>
      </header>
      <div class="ice-scroll">Content</div>
    </div>
    <aside class="ice-aside" id="details" hidden>Details</aside>
  </main>
</div>
```

- `.ice-app` fills the window; `.ice-scroll` is the part that scrolls. `.ice-push` sends an item and everything after it to the right end of a bar. An `.ice-field` in a bar is 240 px wide; `data-wrap` on the bar moves it to a line of its own below 560 px.
- `.ice-brand` stands level with the bar beside it. First a picture: `<i>` with a letter (`--ice-tint` colors it), `<i data-ice-icon>`, `<img>` or your own `<svg>`; then the name in a `<span>`, a `<small>` in it is a second line. A button may follow. It works in `.ice-bar` too, on a page without a sidebar.
- `.ice-nav` moves its mark to the item with `aria-current`. Change the attribute, the mark glides. A trailing `<b>` or `<small>` is a counter. `data-tall` on the nav gives two-line items: `.ice-avatar` or `<img>`, then `<span><strong>…</strong><small>…</small></span>`.
- `data-ice-side="id"` opens the drawer. Esc, a press outside, a choice in `.ice-nav` or `data-ice-side-close` close it.
- `togglePanel(aside)` opens and closes `.ice-aside`, pushing the content.
- Variables: `--ice-side-w` (248px).

A menu under the thumb for a phone: four or five sections, an icon over a name. It is the last child of `.ice-app`, or of `<body>` on a page that scrolls as a whole. Wider than 820 px it is not there, so the sidebar, or a row of links above, has the same sections.

```html
<nav class="ice-tabbar" aria-label="Sections">
  <a href="#today" aria-current="page"><i data-ice-icon="home"></i><span>Today</span></a>
  <a href="#week"><i data-ice-icon="calendar"></i><span>Schedule</span><b class="ice-count">3</b></a>
  <a href="#files"><i data-ice-icon="folder"></i><span>Files</span><b class="ice-count" role="img" aria-label="new"></b></a>
  <a href="#people"><i data-ice-icon="users"></i><span>Group</span></a>
</nav>
```

- Names of one word: a long one is cut. The mark glides after `aria-current`. `.ice-count` is a number at the icon, an empty one a dot.
- With `viewport-fit=cover` in the viewport of the page the bar keeps clear of the line at the bottom of an iPhone. Toasts stand above it. Variable: `--ice-tabbar` (56px).

## Page heading

```html
<header class="ice-head">
  <div><h1>Releases</h1><p>What is being prepared and what people already have.</p></div>
  <button class="ice-button" data-main><i data-ice-icon="plus"></i>New release</button>
</header>
```

- For a page that scrolls as a whole or opens with its name. An app with a sidebar has the name in `.ice-bar`; do not repeat it.
- `data-ice-title="wide"` on `<body>` or on the header sets the name in Unbounded, a wide face with a character. It suits a site, a launcher, an app for a club or a group; in an admin panel leave it out. The face is for the name of the page only, not for headings inside it.
- Another face: `--ice-title-font` next to `@font-face` of your own. `--ice-title` is the size, 28px in soft and 24px in strict.
- Below it, in this order: sections (`data-ice-tabs="line"`), a search and filters (`.ice-tools`), then the list or the table.

One name over several cards is the same heading, a level lower, in an `.ice-section`:

```html
<section class="ice-section" aria-labelledby="agents" style="--ice-section:260px">
  <header class="ice-head"><div><h2 id="agents">Connect an orchestrator</h2><p>One of them runs the agents.</p></div>
    <button class="ice-button">Check all</button></header>
  <section class="ice-sheet"><header><h3>Codex</h3><span class="ice-tag" data-ice-tone="success">Connected</span></header><p>Works in a folder of its own.</p></section>
  <section class="ice-sheet"><header><h3>OpenCode</h3><span class="ice-tag">Off</span></header><p>Any model by its key.</p></section>
</section>
```

Cards stand one under another; `--ice-section`, the least width of a card, puts them side by side while there is room. Cards, lists and tables all work in it.

## Path and pages

```html
<nav class="ice-path" aria-label="Path"><ol>
  <li><a href="/projects">Projects</a></li>
  <li><a href="/projects/7">Website</a></li>
  <li aria-current="page"><span>Settings</span></li></ol></nav>

<nav data-ice-pages="24" data-ice-page="4"></nav>
```

`.ice-path` is markup only: levels above are links, the last one is the page. On a phone the parent stays as the way back. It is for three levels and more; with two a heading is enough.

`data-ice-pages` is how many pages there are, `data-ice-page` the one on the screen. Change either and the row is drawn again. It always has the same number of places, seven or five in a narrow parent, so the arrow stays where it was. A press changes `data-ice-page` and sends `ice-change` with `detail.value`. With `data-ice-href="?page=*"` the numbers are links; `preventDefault()` on `ice-change` keeps the browser on the page.

## Panels

```html
<div class="ice-split" style="height:240px">
  <div id="files">Files</div>
  <div class="ice-grip" role="separator" aria-label="Width of the files" aria-controls="files" aria-valuemin="160" aria-valuemax="420" aria-valuenow="240"></div>
  <div>Text</div></div>
```

The line sizes the panel named in `aria-controls`; the rest takes what is left. `aria-valuenow` is the size in pixels, the limits are `aria-valuemin` and `aria-valuemax`. Arrows, Home and End move it, a double press or Enter returns the first size. `ice-change` with `detail.value` comes when the hand lets go: keep the number and write it into `aria-valuenow` next time.

- One above the other: `data-rows` on `.ice-split`, `aria-orientation="horizontal"` on the line.
- The sidebar of `.ice-app`: put the line right after `.ice-side` with its `id` in `aria-controls`. It is gone on a phone, where the sidebar is a drawer.

## Buttons

```html
<button class="ice-button" data-main><i data-ice-icon="send"></i>Publish</button>
<button class="ice-button">Save <kbd>⌘S</kbd></button>
<button class="ice-button" data-danger data-ice-hold>Delete project</button>
<button class="ice-quiet">Cancel</button>
<button class="ice-quiet ice-square" data-ice-tip="Refresh"><i data-ice-icon="refresh"></i></button>
<div class="ice-group"><button class="ice-button">Download</button><button class="ice-button ice-square" aria-label="Other format"><i data-ice-icon="chevron"></i></button></div>
```

| Markup | Meaning |
|---|---|
| `.ice-button` | A button with a surface |
| `data-main` | The main action. One per screen or dialog |
| `data-danger` | Destructive |
| `.ice-quiet` | No surface: toolbars, cancel |
| `.ice-square`, `.ice-round` | Icon only; `.ice-round` with `.ice-square` makes a circle. Needs `aria-label` or `data-ice-tip` |
| `.ice-group` | Several `.ice-button` joined into one |

- An icon after the text needs the text in a `<span>`.
- **A drawing of your own** stands where the icon would, with the same paddings: `<img>`, `<svg>`, `<canvas>`, or an `<i>` with your class, `<i class="suit">♥</i>`. A picture is as tall as an icon until your class says otherwise, the size of an `<i>` is yours.
- **Work.** `busy(button, () => promise)` shows progress in the button, then a tick or a cross. Width and focus stay, presses are ignored while it works (a second `busy()` returns the first promise), and after an error it can be pressed again at once. It returns the result and throws the error on, so report it: `busy(save, send).catch(() => toast('Could not save', {tone:'error'}))`.
- **Hold.** `data-ice-hold` replaces “Are you sure?”. Holding for 700 ms (or `data-ice-hold="1200"`) sends `ice-hold`; a short press shows the hint (`data-ice-hint`). Listen to `ice-hold`, not to `click`.
- `.ice-hover` is a call to action for a landing page: under the pointer its fill grows from the start of the button. Plain text only. In an app the main action is `data-main`.

## Icons

```html
<button class="ice-quiet ice-square" aria-label="Play"><i data-ice-icon="play"></i></button>
<i data-ice-icon="loader" data-ice-live></i>
```

The icon moves when its button is hovered or focused. **To change an icon, change the attribute**: icons of one family flow into each other and can turn back half-way, others swap through a dot.

```js
icon.dataset.iceIcon = playing ? 'pause' : 'play'
```

- `data-ice-live` repeats the motion while it is present: `loader`, `wave`, `typing`, `terminal`, `disc`, `radio`. Remove it and the icon finishes its turn.
- `menu` and `chevron` follow `aria-expanded` of their button by themselves, from the first frame and without motion too: do not turn them in your CSS.
- `next` and `prev` answer the press and not the pointer, by mouse, finger and key: nothing has been skipped before it.
- `data-ice-burst` on a button adds sparks when it is pressed (with `aria-pressed`, only when switched on). `heart`, `star`, `bookmark`, `thumb` fill with color in a pressed button.
- Size follows `font-size`, color follows `color`. From code: `playIcon(el)`, `swapIcon(el, name)`, `flows('play', 'pause')`.

### Families

| For | Icons that flow into each other |
|---|---|
| Playback | `play pause stop` |
| Signs, arrows, menu | `arrow arrow-left arrow-up arrow-down arrow-out chevron chevron-up chevron-left chevron-right plus minus x check checks menu search ellipsis` |
| Waiting, the state of a task, the answer | `loader circle circle-dot circle-check circle-x circle-plus circle-minus circle-alert circle-info circle-help` |
| A file | `download upload downloaded` |
| Pairs | `volume mute`, `repeat repeat-one`, `sun moon`, `lock unlock`, `bookmark bookmark-check`, `shield shield-check`, `expand collapse`, `sidebar sidebar-open`, `grid rows`, `sort sort-up`, `folder folder-open`, `trend trend-down` |
| Access | `user-plus user-check user-x` |
| Crossed out | `bell cloud eye link mic phone pin shield video wifi`, each has an `-off` |

### Icons of a project

An icon the kit does not have is added by a call, once, before or after the page is mounted. `icon-set.js` is not touched, an update would replace it:

```js
import { addIcons } from './ice/index.js'

addIcons({
  turntable:['<circle cx="10" cy="12" r="7"/><path d="M20 4v7l-5 5" data-m="arm"/>', {arm:{rotate:[0, -14, 0], origin:'100% 0%', time:.6}}],
  logo:['<path d="M4 4h16v16H4z"/>']
})
```

A drawing is `[shapes, motion, trigger]`:

- **Shapes**: the inside of an `<svg>` on a 24×24 grid. Lines are drawn by the kit, 2 px, round, in the color of the text; what is filled says `fill="currentColor" stroke="none"`. `data-m="arm"` names a part that moves.
- **Motion**, may be left out: for every named part any of `x` and `y` in px, `rotate` in degrees, `scale` (`1.2`, or `'1 .5'` for two sides), `opacity` and `draw`, a line drawn from `[0, 1]`. An array plays through once and should end where it began; a single value is held while the pointer stays. `time` and `delay` in seconds, `spring:[300, 20]` instead of a time, `ease` of every step, `at` with the moments of the steps from 0 to 1, `loop:true` to go on while the pointer stays.
- **`origin`** is the point it turns or grows around, counted **from the box of the part itself, not from the 24×24 grid**: `'100% 0%'` is the upper right corner of the arm, wherever it lies. Default: the middle of the part.
- **Trigger**: `'press'` for a motion that shows what the press does and leaves the pointer alone; `'open'` for a sign that follows `aria-expanded`.

A name of the kit replaces its drawing. With TypeScript declare the names, and `icon()` and `swapIcon()` check them:

```ts
declare global { interface IceIcons { turntable: true, logo: true } }
```

An icon that any app could use belongs to the kit: one more line in `icon-set.js` of its repository, see [AGENTS.md](./AGENTS.md).

### Icon names

These are all of them; another name draws nothing.

- signs and arrows: `plus minus x check chevron chevron-up chevron-left chevron-right arrow arrow-left arrow-up arrow-down arrow-out external undo redo refresh reset menu ellipsis search ban square-plus arrow-down-up arrow-left-right chevron-first chevron-last rotate-cw maximize replace import to-top to-bottom enter`;
- dashboards and lists: `home dashboard settings sliders grid rows sidebar sidebar-open expand collapse sort sort-up filter table calendar calendar-days clock list list-checks calendar-range calendar-plus calendar-heart workflow list-plus list-x list-start list-end tuning panel grip square`;
- numbers: `chart chart-line pie trend trend-down activity gauge database calculator`;
- states: `loader circle-check circle-x circle-plus circle-minus circle-alert circle-info circle-help alert lock unlock shield shield-check shield-off eye eye-off bell bell-off circle circle-dot search-x`;
- system and games: `server cpu disk terminal code bug branch package puzzle rocket flask gamepad dice trophy power key globe wifi wifi-off cloud cloud-off monitor window keyboard layers history timer wrench bot radio cursor phone2 command hash`;
- files and tasks: `file note notebook book task folder folder-open archive save edit copy trash download upload downloaded share link link-off link-horizontal tag bookmark pin pin-off mail inbox card cart wallet receipt printer tape place image file-down file-type cloud-download clipboard-list bookmark-check presentation lightbulb gift`;
- people and messages: `user users user-plus user-check user-x message typing send smile clip mic mic-off phone phone-off video video-off checks reply repost thumb logout circle-user quote`;
- player: `play pause stop prev next shuffle repeat repeat-one queue wave disc volume mute heart star thumb-down library compass headphones music lyrics pip`;
- appearance: `sun moon zap sparkles palette shapes language text text-size text-larger text-smaller highlighter pipette flame`.

## Tooltip

```html
<button class="ice-quiet ice-square" data-ice-tip="Pin" data-ice-key="P"><i data-ice-icon="pin"></i></button>
```

One tooltip travels along a toolbar instead of blinking. It also names a button without text. `data-ice-key` adds a key, `data-ice-tip-side="bottom"` puts it below. An empty `data-ice-tip` takes the text from `aria-label`.

## Menu and popover

```html
<button class="ice-button" data-ice-popover aria-controls="sort"><span>Newest first</span><i data-ice-icon="chevron"></i></button>
<div id="sort" role="menu" aria-label="Sorting">
  <button role="menuitemradio" data-value="new" aria-checked="true">Newest first</button>
  <button role="menuitemradio" data-value="name" aria-checked="false">By name</button>
  <hr role="separator">
  <button role="menuitemcheckbox" data-value="archive" aria-checked="false">Show archive</button>
  <button role="menuitem" data-value="trash" data-ice-danger>Delete <kbd>⌫</kbd></button>
</div>
```

- `role="menu"` gives arrows, Home, End, Esc and the gliding highlight. With `role="dialog"` the panel holds any content.
- `ice-select` arrives from the item with `detail.value` (`data-value` or the text) and `detail.source`, the element the menu was opened from. Radio and checkbox items flip `aria-checked` themselves.
- `data-ice-hold` on an item (“Delete all”): it is chosen only when held; a short press shows the hint and keeps the menu open.
- `[data-ice-close]` inside a panel closes it. From code press the trigger: `trigger.click()`.
- `data-ice-placement`: `bottom-start` (default), `bottom-end`, `top-start`, `top-end`. The panel flips when there is no room. `data-ice-anchor` on a bar lines the panel up with the bar.
- `data-ice-context="id"` on a row, a tile or a whole list opens that menu at the pointer on a right click, the menu key or a long press (not on iPhone, where the browser does not report it). One menu serves many rows: `detail.source` is the row. Text fields and Shift keep the browser's own menu. The actions must also be reachable another way, for example from a “More” button with `data-ice-popover` and the same `aria-controls`.
- **On a phone**, up to 600 px, the menu is a drawer at the bottom, with a page dimmed behind it: it is pulled down by its handle or closed by a tap outside. A calendar and our own list of a select do the same. `data-ice-drawer="none"` on the trigger or around it keeps the panel at the trigger; `data-ice-drawer` on a `role="dialog"` panel makes a drawer of it too.
- On the first open the panel moves to the mounted root, so style it by its own class, not through a parent. Listen for `ice-select` on the panel or on the root.

## Card on hover

```html
<p>Reviewed by <a href="/people/vera" data-ice-card="person" data-id="vera">Vera Orlova</a></p>
<div id="person" hidden><h3>Vera Orlova</h3><p>Design, since 2024</p></div>
```

Opens when the pointer rests on the element or the keyboard gets there, stays while the pointer goes into it. One card serves many elements: before it opens it sends `ice-card` with `detail.source`, fill it there. There is no hover on a touch screen, so the card only repeats what the link leads to. For one line of text take `data-ice-tip`, for a press `data-ice-popover`.

## Fields

```html
<label class="ice-label"><span>Email</span>
  <span class="ice-field"><i data-ice-icon="mail"></i><input type="email" placeholder="nika@example.com"></span>
  <small>We only write about deploys</small></label>
<label class="ice-label"><span>Region</span><span class="ice-field"><select><option>Europe</option><option>Asia</option></select></span></label>
<label class="ice-field"><i data-ice-icon="search"></i><input type="search" aria-label="Search" placeholder="Search"><kbd>/</kbd></label>
<label class="ice-label"><span>Note</span><span class="ice-field"><textarea placeholder="Grows with the text"></textarea></span></label>
```

The border belongs to `.ice-field`, so icons, keys and buttons go inside. For an error set `aria-invalid="true"` on the control and put the reason into `<small>`: both turn red. `disabled` works as usual. A textarea is as tall as its `rows` and grows with the text.

`<div class="ice-fields">` puts two or three `.ice-label` side by side, and one under another where there is no room. `--ice-fields` is the least width of one, 180px.

## Select

```html
<label class="ice-label"><span>Role</span><span class="ice-field">
  <select name="role"><option value="">Any role</option><option>Editor</option><option>Reader</option></select></span></label>
<label class="ice-label"><span>Region</span><span class="ice-field"><i data-ice-icon="globe"></i>
  <select data-ice-search="Find a region" name="region">
    <optgroup label="Europe"><option value="fra" data-note="18 ms">Frankfurt</option><option value="ams">Amsterdam</option></optgroup>
    <optgroup label="Asia"><option value="sin">Singapore</option><option value="bom" disabled>Mumbai</option></optgroup>
  </select></span></label>
```

A native `<select>` in an `.ice-field` is all you write. It stays a real one: read `select.value`, listen for `change`, use it in a form, change its options at any time. Only its list is drawn by the kit, with groups, a tick on the chosen line and a `data-note` on the right. It works inside dialogs and popovers.

- **Photos.** `data-image="vera.jpg"` on an option puts a face before the name, in the list and not in the field. With an empty value, or when the picture does not load, initials stand there: give the attribute to every person of the list.
- **Search.** It appears by itself from nine lines on and ignores case and accents. `data-ice-search` gives it to a shorter list too, its value is the hint of the search field and may be empty. An `<option value="">` is left out of the results.
- **Keys.** Enter, Space, arrows and letters open the list. In a list without a search letters go to the line that begins with them, Home and End to its ends.
- **A finger** gets the list of the phone, which is made for it. With `data-ice-search` it gets ours, on a phone as a drawer that stands on the keyboard, see [Menu and popover](#menu-and-popover).
- `data-ice-native` on the select leaves the list of the system everywhere. A `multiple` select and one with a `size` are left alone too.

## Dates

```html
<label class="ice-label"><span>Due</span><span class="ice-field" data-ice-date><i data-ice-icon="calendar"></i>
  <input type="date" name="due" min="2026-12-01"></span></label>
<label class="ice-label"><span>Period</span><span class="ice-field" data-ice-date="Any time" data-ice-quick="today 7 30 month"><i data-ice-icon="calendar"></i>
  <input type="date" name="from"><input type="date" name="to"></span></label>
<div data-ice-date><input type="date" aria-label="Day of the visit"></div>
```

One native date input is a date, two are a period. They stay real: `name`, `min`, `max`, `required`, `disabled`, `change` and forms work, a value is `2026-12-24` in any language. Only the text of the field and the calendar are drawn by the kit; months, days and the first day of the week follow `lang`. Without `.ice-field` the calendar stays open in place.

- The value of `data-ice-date` is the text of an empty field; without it the kit has its own.
- `data-ice-quick` on a period: any of `today`, `month` and numbers of last days. A choice outside `min` and `max` is hidden.
- `ice-change` on the field: `detail.value`, for a period `detail.from` and `detail.to`; it comes once, when both ends are chosen. An empty text means cleared.
- From code: `setDate(field, '2026-12-24')`, `setDate(field, ['2026-12-01', '2026-12-24'])`, `setDate(field, '')`. It sends no events.
- Keys: arrows, Home and End for the week, PageUp and PageDown for the month, with Shift for the year.
- For a birthday or any date known by heart use a plain `<input type="date">` in `.ice-field`: typing is faster than turning months.

## Code

```html
<label class="ice-label"><span>Code from the email</span>
  <input inputmode="numeric" autocomplete="one-time-code" maxlength="6" data-ice-code data-ice-group="3" name="code">
  <small>We sent it to nika@example.com</small></label>
```

One input under a row of cells, so pasting “123-456”, autofill of a phone and screen readers work. `maxlength` is the number of cells, `data-ice-group` puts a gap after every so many. Letters are allowed with `inputmode="text"`. When all cells are full the input sends `ice-change` with `detail.value`: check the code there, no button is needed. A wrong one: `aria-invalid="true"`, the row shakes, the text is selected to be typed over, the first new digit takes the error away.

## File drop

```html
<label class="ice-drop"><i data-ice-icon="upload"></i><strong>Drop files here or choose them</strong>
  <small>Archives up to 200 MB</small><input type="file" multiple accept=".zip"></label>
```

A file field that fills the block. `change` on the `<input>` comes for both ways, the files are in `input.files`. A dropped file is not checked against `accept`: check it yourself. Show the way of the upload with [Progress](#progress).

## Switches

```html
<button role="switch" aria-label="Notifications" aria-checked="true"></button>
<button role="checkbox" aria-label="Show hints" aria-checked="false"></button>
<div role="radiogroup" aria-label="Density">
  <button role="radio" value="compact" aria-label="Compact" aria-checked="true"></button>
  <button role="radio" value="regular" aria-label="Regular" aria-checked="false"></button>
</div>
```

No `type` is needed, inside a form neither. With words next to them:

```html
<label class="ice-setting"><span><strong>Email alerts</strong><small>When a deploy fails</small></span><button role="switch" aria-checked="true"></button></label>
<div class="ice-label"><span id="env">Environment</span>
  <div role="radiogroup" aria-labelledby="env">
    <label class="ice-choice"><button role="radio" name="env" value="staging" aria-checked="true"></button>Staging</label>
    <label class="ice-choice"><button role="radio" name="env" value="production" aria-checked="false"></button>Production</label></div></div>
```

They are buttons: leave them empty and name them with `aria-label` or a `<label>` around or `for` them. `ice-change` carries `detail.checked` and `detail.value`. In a form they behave like native ones: with a `name` they are in `new FormData(form)` while checked, and `form.reset()` brings the first state back. Arrows move between radios. A checkbox may be `aria-checked="mixed"`.

A settings page is sheets of such rows, each with its heading. A control that does not fit goes under its words; any other block may be a row too, for example `.ice-load`:

```html
<section><h2>Downloads</h2>
  <div class="ice-settings">
    <label class="ice-setting"><span><strong>Update games</strong><small>While they are closed</small></span><button role="switch" aria-checked="true"></button></label>
    <div class="ice-setting"><span><strong>Folder</strong><small>/games</small></span><button class="ice-button"><i data-ice-icon="folder"></i>Change</button></div>
    <label class="ice-setting"><span>Language</span><span class="ice-field"><select><option>English</option><option>Русский</option></select></span></label></div></section>
```

Setting `aria-checked` from code is enough to change the look, for example to show what was saved; it sends no event.

One of a few colors, the same radios:

```html
<div class="ice-swatches" role="radiogroup" aria-label="Label color">
  <button role="radio" value="violet" aria-label="Violet" aria-checked="true" style="--ice-tint:#7C6CF0"></button>
  <button role="radio" value="mint" aria-label="Mint" aria-checked="false" style="--ice-tint:#35B58A"></button>
</div>
```

## Slider

```html
<input type="range" class="ice-range" min="0" max="100" value="40" aria-label="Volume">
```

A native range input with native events. After changing it from code call `setRange(input, 70)`. `disabled` works as on any input. `data-quiet` hides the thumb until the pointer comes, for playback lines.

A line of colors, the thumb shows the one of its value:

```html
<input type="range" class="ice-range" data-colors min="0" max="360" value="200" aria-label="Hue">
<input type="range" class="ice-range" data-colors style="--ice-range-colors:#2F7BFF, #FFC93C, #F0443A" min="0" max="40" value="22" aria-label="Temperature">
```

By itself it is the rainbow: with `max="360"` the value is a hue as CSS counts it. `--ice-range-colors` takes your colors, from the least value to the greatest. For one thumb, not for a pair; a whole color is chosen in the [color picker](#color-picker).

Two thumbs on one line, “from” and “to”:

```html
<div class="ice-range-pair" role="group" aria-label="Price" data-ice-gap="10">
  <input type="range" class="ice-range" name="from" min="0" max="200" step="5" value="40" aria-label="From">
  <input type="range" class="ice-range" name="to" min="0" max="200" step="5" value="120" aria-label="To">
</div>
```

- Both inputs have the same `min`, `max` and `step`. A press on the line moves the nearest thumb, neither passes the other.
- `data-ice-gap` is the least distance between them in units of the value, a multiple of `step`; without it they may meet.
- `input` and `change` come from the thumb that moved and bubble: listen on the box and read both. A value is already corrected when the event arrives.
- From code set both at once, `setRange(pair, [40, 120])`. `setRange(input, 40)` moves one and stops at the other.
- The kit does not show the values: put an `<output>` next to it. When a number is not what a person reads (a time, a date), set `aria-valuetext` on each input as well.
- `form.reset()` moves the thumbs of both kinds back.

## List

```html
<ul class="ice-list" data-lines>
  <li class="ice-row" data-id="1"><button role="checkbox" class="ice-above" aria-label="Done" aria-checked="false"></button>
    <button class="ice-open"><span>Reply to Nika</span></button><span class="ice-tag"><i></i>Today</span></li>
  <li class="ice-row" data-id="2" data-current><button class="ice-open"><span>Check the report</span></button></li>
</ul>
```

```html
<ul class="ice-list" data-lines data-sheet data-tall>
  <li class="ice-row"><button class="ice-open"><span><strong><span class="ice-tag" data-ice-tone="info">Web</span> Search across projects</strong>
    <small>Dec 19, Vera</small></span></button><span class="ice-tag" data-ice-tone="error">3 days late</span></li>
</ul>
```

`.ice-open` stretches over the row, so the whole line opens it, and a layout of your own class on it wins over the kit's; other buttons in the row need `.ice-above`. `data-lines` draws separators, `data-current` marks the opened row. `data-tall` gives two lines, a name and a `<small>`. `data-sheet` puts the list on a sheet, for a list that stands on the page by itself; inside `.ice-pane` it is not needed.

Rows inside a row are a list of their own in the next `<li>`:

```html
<ul class="ice-list" data-lines data-sheet>
  <li class="ice-row"><button class="ice-quiet ice-square ice-above" data-ice-disclosure aria-controls="sub-app" aria-expanded="false" aria-label="Tasks of the app"><i data-ice-icon="chevron-right"></i></button>
    <button class="ice-open"><span>New version of the app</span></button></li>
  <li id="sub-app"><ul class="ice-list" data-lines>
    <li class="ice-row"><a class="ice-open" href="#offline"><span>Offline mode</span></a></li></ul></li>
  <li class="ice-row"><button class="ice-open"><span>Move the mail</span></button></li>
</ul>
```

A list right in an `<li>` is a branch of the tree. A row may also open its own content, text, a form, a list of files: put the `.ice-row` and the content into one `<li>`, `<li><div class="ice-row">…</div><div id="more">…</div></li>`. No line comes between them, and a list deeper inside is a list of its own.

Three steps deep at most. Without folding leave the arrow out. Rows that lie in one list, a table of contents or a tree drawn from data, take the same step from `data-level="1"` to `"3"`.

`moveList(container, selector, key, update)` animates any re-render, even a full `innerHTML`: rows that stay travel to their new places, new ones grow in, removed ones shrink away.

```js
moveList(list, '.ice-row', row => row.dataset.id, () => { tasks.sort(byDate); draw() })
```

## Table

```html
<div class="ice-table" id="services">
  <div class="ice-scroll"><table>
    <thead><tr>
      <th class="ice-pick"><button role="checkbox" aria-label="Select all"></button></th>
      <th data-ice-sort="text" data-key="name" class="ice-grow">Service</th>
      <th data-ice-sort="text" data-key="state" class="ice-mid">Status</th>
      <th data-ice-sort="number" data-key="load" class="ice-num">Load</th>
      <th data-ice-sort="date" data-key="date" class="ice-num ice-wide">Updated</th>
    </tr></thead>
    <tbody>
      <tr data-id="mail"><td class="ice-pick"><button role="checkbox" aria-label="Email"></button></td><td class="ice-grow"><span class="ice-cell"><i data-ice-icon="mail"></i><span>Email</span></span></td><td class="ice-mid"><span class="ice-tag"><i style="--ice-tint:#35B36B"></i>Running</span></td><td class="ice-num" data-value="88">88%</td><td class="ice-num ice-wide" data-value="2026-12-22">today</td></tr>
      <tr data-id="search"><td class="ice-pick"><button role="checkbox" aria-label="Search"></button></td><td class="ice-grow"><span class="ice-cell"><i data-ice-icon="search"></i><span>Search</span></span></td><td class="ice-mid"><span class="ice-tag"><i style="--ice-tint:#E5636A"></i>Down</span></td><td class="ice-num" data-value="3">3%</td><td class="ice-num ice-wide" data-value="2026-11-30">Nov 30</td></tr>
    </tbody>
  </table></div>
  <div class="ice-picked" hidden><span>Selected <span data-ice-number="0"></span></span>
    <button class="ice-quiet" data-danger><i data-ice-icon="trash"></i>Remove</button>
    <button class="ice-quiet ice-square" data-ice-unpick data-ice-tip="Clear selection"><i data-ice-icon="x"></i></button></div>
</div>
```

| Markup | Meaning |
|---|---|
| `data-ice-sort="text\|number\|date"` on `<th>` | A sortable column. Words start from A, numbers and dates from the largest, the third press restores the first order. Empty cells stay last |
| `data-value` on `<td>` | What to sort by when the text is for people: `2026-12-22` under “today” |
| `data-key` on `<th>` | The column's name in `ice-sort`; its number without it |
| `.ice-pick` | The column of checkboxes: Shift takes a range, the head takes all, Esc clears. A row whose checkbox is `disabled` is skipped |
| `.ice-picked` | Actions for the chosen rows. Appears over the headings; `data-ice-number` inside shows how many |
| `.ice-grow` | The column that takes the free space and is cut with “…” first. Give it to one |
| `.ice-num` | Numbers: right-aligned, even digits |
| `.ice-mid`, `.ice-wide` | Hidden when the table is narrower than 480 and 640 px. Put on both `<th>` and `<td>` |
| `.ice-no-mid`, `.ice-no-wide` | The opposite: text shown only while those columns are hidden, for the second line: `<small>Production<span class="ice-no-mid"> · Running</span></small>` |

A search and filters go over the table in `.ice-tools`. They have no labels above them: name each with `aria-label`. `ice-push` starts the actions at the far end.

```html
<div class="ice-tools">
  <span class="ice-field"><i data-ice-icon="search"></i><input type="search" aria-label="Search services" placeholder="Search services"></span>
  <span class="ice-field"><select aria-label="Status"><option value="">Any status</option><option>Running</option></select></span>
  <button class="ice-button ice-push"><i data-ice-icon="download"></i>Export</button>
</div>
```

- Inside a cell: `.ice-cell` holds an icon and a `<span>` with the name, `<small>` in that span is a second line, `.ice-progress` becomes a small bar.
- `ice-select` bubbles from the table with `detail.rows`. `tableOf(box)` returns `{picked(), pick(rows), put(rows), sort(column, order)}`: `pick` chooses exactly these rows, `pick([])` none; `put` adds rows, each at its place in the current order; `sort()` without arguments repeats the order after values changed.
- A search hides rows with the `hidden` attribute: hidden rows are not chosen by “Select all” and are not counted.
- `ice-sort` carries `detail.key` and `detail.order` (`ascending`, `descending`, `none`). `preventDefault()` leaves the rows to you or to the server.
- Other changes of the rows go into `moveList(tbody, ':scope > tr', row => row.dataset.id, update)`; the count follows. To remove with an undo:

```js
const table = tableOf(box), rows = table.picked()
table.pick([])
moveList(tbody, ':scope > tr', row => row.dataset.id, () => rows.forEach(row => row.remove()))
toast(`${rows.length} removed`, {action:{label:'Undo', onClick:() => table.put(rows)}})   // back to their places
```

- `--ice-table-height` limits the height; the headings stay in view.

## Sheet

A card: a thing or a topic with its name, on a sheet of its own.

```html
<section class="ice-sheet" aria-labelledby="server-name">
  <header><h2 id="server-name">api-fra-01</h2><span class="ice-tag" data-ice-tone="success">Running</span>
    <button class="ice-quiet ice-square ice-push" data-ice-tip="More"><i data-ice-icon="ellipsis"></i></button></header>
  <dl class="ice-facts"><dt>Region</dt><dd>Frankfurt</dd><dt>Address</dt><dd>10.0.4.12</dd></dl>
  <footer><small>Checked a minute ago</small><button class="ice-button">Restart</button></footer>
</section>
<section class="ice-sheet" aria-labelledby="duty-name">
  <header><h2 id="duty-name">On duty</h2><small>this week</small></header>
  <ul class="ice-list" data-lines><li class="ice-row"><a class="ice-open" href="#vera"><span>Vera Orlova</span></a><span class="ice-tag">Mon to Wed</span></li></ul>
</section>
```

- Every part is optional. What stands between the header and the footer keeps away from the edge by itself: text, `.ice-chart`, `.ice-tools`, `.ice-note`. `.ice-list`, `.ice-table`, `.ice-settings`, `.ice-source`, `.ice-log` and `.ice-form` go from edge to edge, without a frame of their own.
- A form that is a card: both classes, `<form class="ice-sheet ice-form">`.
- Where the cards stand is your grid. A sheet does not go into a sheet; inside use a heading or `.ice-facts`.
- A card with a picture that opens something is a [tile](#tiles), one figure is `.ice-stat`, a hint on hover is [Card on hover](#card-on-hover).
- Variable: `--ice-sheet-pad`, 16px, the same step from the edge as in a row of a list.

## Facts

```html
<dl class="ice-facts">
  <dt>Status</dt><dd><button class="ice-quiet"><i data-ice-icon="activity"></i>In progress</button></dd>
  <dt>Due</dt><dd>Dec 28</dd>
  <dt>Project</dt><dd><a href="#site">New website</a></dd>
</dl>
<dl class="ice-facts" data-lines data-ends><dt>Delivery</dt><dd>$18</dd><dt>Total</dt><dd><strong>$1,198</strong></dd></dl>
```

The names take as much as the longest of them, the values the rest. An `.ice-quiet` as a value stands in line with plain ones: give it a menu to change the value in place. `data-lines` parts the pairs, `data-ends` moves the values to the far side, for sums. A pair may be wrapped in a `<div>`.

## Tiles

```html
<ul class="ice-tiles">
  <li class="ice-tile" data-ice-context="game-menu"><div class="ice-cover" style="--ice-tint:#6E5FD8"><i data-ice-icon="rocket"></i></div>
    <button class="ice-open">Orbit</button><small>Played yesterday</small></li>
  <li class="ice-tile"><div class="ice-cover"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=" alt=""></div>
    <button class="ice-open">Tangram</button><small>Update ready, 84 MB</small>
    <footer><button class="ice-button">Update</button><button class="ice-quiet ice-square" data-ice-tip="More" data-ice-popover aria-controls="game-menu"><i data-ice-icon="ellipsis"></i></button></footer></li>
</ul>
<div id="game-menu" role="menu" aria-label="Game"><button role="menuitem" data-value="play">Play</button><button role="menuitem" data-value="remove" data-ice-danger>Remove</button></div>
```

`.ice-open` stretches over the tile, buttons in `<footer>` and `.ice-above` stay separate. A tile that opens nothing takes `<strong>` for its name. `--ice-tile` on the list is the smallest width (190 px), `--ice-cover` the proportions of the picture (`16 / 10`; a box of a game is `3 / 4`). `aria-busy="true"` pales the picture. Without a picture the cover takes the color `--ice-tint` and an icon; the icon moves when `.ice-open` is hovered or focused.

## Charts

```html
<div class="ice-chart" data-ice-chart="area">
  <table><caption>Requests this week</caption>
    <thead><tr><th></th><th>This week</th><th data-quiet>Last week</th></tr></thead>
    <tbody><tr><td>Mon</td><td>4,210</td><td>3,980</td></tr>
      <tr><td>Tue</td><td>5,180</td><td>4,420</td></tr>
      <tr><td>Wed</td><td>4,890</td><td>4,710</td></tr></tbody></table>
</div>
<div class="ice-chart" data-ice-chart="bars" style="--ice-chart-height:160px">
  <table><caption>Builds by month</caption><thead><tr><th></th><th>Passed</th><th>Failed</th></tr></thead>
    <tbody><tr><td>Nov</td><td>231</td><td>16</td></tr><tr><td>Dec</td><td>219</td><td>9</td></tr></tbody></table>
</div>
```

The table is the data: the first column names the points, every other column is a series. It stays for screen readers; `data-table` on the chart shows it under the picture. Change the cells and the picture travels to the new values, or write them from code:

```js
setChart(chart, {labels:['Mon', 'Tue'], series:[{name:'Load', values:[42, 58]}], format:value => value + '%'})
```

- `data-ice-chart`: `area` (default), `line`, `bars`. Areas and bars start at zero. A line starts near its lowest value when that is far from zero.
- One series wears the accent. Several take six fixed colors in the order of the columns; more than six belong in several charts. `data-quiet` on a `<th>` (or `quiet:true`) makes a gray series to compare with. `style="--ice-tint:#…"` on a `<th>` (or `tint`) sets a color of your own.
- Text such as `$1,240` or `38 ms` is read by the page's `lang` and lends its signs to the axis; `data-value` on a cell gives the exact number. An empty cell breaks the line.
- Live data: call `setChart` with the window moved by a few points, the same labels kept. The line slides, new points come in from the right. Up to about 200 points draw smoothly.
- The readout follows the pointer, a finger and the arrow keys. A click or Enter sends `ice-point` with `detail.index` and `detail.label`.
- `--ice-chart-height` is the height of the picture, 220 px. `aria-busy="true"` pales it while new data loads. Two measures with different units are two charts, not two axes.

## Figures

```html
<div class="ice-stats">
  <div class="ice-stat"><span>Requests</span><strong data-ice-number="39280"></strong>
    <small data-good><i data-ice-icon="trend"></i>12% to last week</small><span class="ice-spark" data-ice-values="21 24 23 28 26 31 30 34"></span></div>
  <div class="ice-stat"><span>Response time</span><strong>184 ms</strong><small data-bad><i data-ice-icon="trend"></i>9 ms slower</small></div>
</div>
```

`data-good` and `data-bad` say whether the change is good news, not where it went. `--ice-stat` on the group is the smallest width of one, 190 px. `.ice-spark` works alone too, in a row or a table cell: numbers with a point, separated by spaces, in `data-ice-values`; change the attribute and it moves. It is decoration next to a number; where it stands alone give it an `aria-label`.

## Source

Code, a command, or the changes in a file.

```html
<figure class="ice-source"><pre><code>npm run build</code></pre></figure>
<figure class="ice-source" data-ice-source="diff"><figcaption><span>server/limits.js</span></figcaption>
<pre><code>@@ -8,3 +8,3 @@ export const limits = {
   people:40,
-  wait:30,
+  wait:60,
   size:25e6</code></pre></figure>
```

- The copy button comes by itself: in the `<figcaption>`, or over the code when there is no name. Buttons of your own go into the `<figcaption>`, the first with `ice-push`.
- `data-ice-source="diff"` reads what `git diff` prints, one file or many, and bare lines that begin with `+` and `-`. A file without lines, a picture, a new name, an empty file, has a note in words. Tens of thousands of lines are drawn as they come into sight; the count is always of the whole text. It adds numbers, colors, the words that changed and the count in the name. The text stays the same, so what is copied is the diff itself. `"lines"` only numbers the lines, from `data-ice-from`.
- To show something else set the text: `code.textContent = diff`. In React and Vue it is `{diff}` inside `<code>`.
- Code is escaped like any text. The language is not colored; without `data-ice-source` the inside is left alone, so the output of a highlighter works.
- A file that is a picture is shown as one: `<img>` right after the `<figcaption>`, or two of them in a `<div>`, before and after. A `<p>` there is a note.
- What the button copies when the page shows something else, a key behind dots or a short form of a long text: `data-ice-copy="…"` on the `.ice-source`, or [`setCopy()`](#small-pieces).
- `data-wrap` breaks long lines instead of scrolling. A name with `<button data-ice-disclosure aria-controls="id of the pre">` folds the code away. Variable: `--ice-source-height`.

## Journal and feed

```html
<ol class="ice-log" data-ice-follow aria-label="Deploy" style="--ice-log-height:240px">
  <li><time>12:04:31</time><span>Building the page</span></li>
  <li data-quiet><time>12:04:34</time><span>142 files, 1.8 MB</span></li>
  <li data-ice-tone="error"><time>12:04:36</time><span>Singapore does not answer</span></li>
</ol>
<ol class="ice-feed">
  <li><span class="ice-avatar">VO</span><div><strong>Vera Orlova</strong> asked for a review<time>09:20</time><p>The page of orders is ready.</p></div></li>
  <li><i data-ice-icon="circle-check" data-ice-tone="success"></i><div><strong>Checks</strong> passed<time>09:24</time></div></li>
</ol>
```

`.ice-log` is for a machine: dense lines, a time and a text. `data-quiet` for what is rarely read, `data-ice-tone` for the rest: `success`, `warning`, `error`, `info`. `data-ice-follow` keeps the end in sight while lines are added with `append`, and lets go when a person scrolls up. It goes on whatever scrolls: the journal with `--ice-log-height`, or your own `.ice-scroll` around it. Keep the last few hundred lines and remove the older ones. To have new lines read aloud add `role="log"`; not for a journal that never stops.

`.ice-feed` is for people: a face or an icon, who and what, the time, a `<p>` with the words. A quote, `.ice-source` or `.ice-note` may follow in the same `<div>`. `data-small` is for a side panel. A link next to the name has the color of the text and is underlined under the pointer; in the `<p>` it is an ordinary link. New items: `enter(item)` or `moveList()`.

## Text

A report, notes of a release, an answer of a model, an article: what is read, not worked with.

```html
<article class="ice-prose">
  <h2>What was done</h2>
  <p>The search looks through <a href="#projects">all projects</a> and answers in <code>40 ms</code>.</p>
  <h3>Changes</h3>
  <ul><li>An index of names, rebuilt at night</li><li>Filters are kept in the address</li></ul>
  <blockquote><p>The first letters matter most.</p></blockquote>
  <div class="ice-note" data-ice-tone="warning"><i data-ice-icon="alert"></i><p>The old address works until March.</p></div>
</article>
```

- Bare tags are dressed, so Markdown turned into HTML goes in as it is: headings, lists, quotes, `code`, `pre`, pictures, small tables. Whatever has a class is left alone, so parts of the kit stand between paragraphs.
- Clean HTML that came from people or from a model before it gets here; the kit does not do it.
- The class goes on the element that holds the paragraphs themselves. A text inside a part that stands in another text, a comment or a card in a report, is an `.ice-prose` again.
- `data-small` is the size of the interface, for a dialog or a side panel. Variable: `--ice-prose`, the width of a line, `68ch`; `none` fills the place.
- Data to sort and choose from is `.ice-table`, the words of a card are a `<p>` in `.ice-sheet`.

## Tabs

```html
<div role="tablist" aria-label="Period" data-ice-tabs>
  <button role="tab" aria-controls="day" aria-selected="true" data-value="day">Day</button>
  <button role="tab" aria-controls="week" data-value="week">Week</button>
</div>
<div id="day" role="tabpanel">12 tasks</div>
<div id="week" role="tabpanel" hidden>48 tasks</div>
```

```html
<div role="tablist" aria-label="Section" data-ice-tabs="line">
  <button role="tab" aria-selected="true" data-value="open">Open <small>8</small></button>
  <button role="tab" data-value="closed">Closed <small>1</small></button>
</div>
```

Two levels, do not mix them up. `data-ice-tabs="line"`: the sections of a page, once, under its name. Plain `data-ice-tabs`: a switch inside a section, a view, a period, a filter. Two plain ones under each other look equal, and nobody sees which one rules the page. An `<i data-ice-icon>` before the word and a trailing `<small>` with a number work in both.

The panel slides in from the side of travel. `ice-change` carries `detail.value`. Without `aria-controls` it is a segmented choice: act on the event. Icons alone work too, each with `aria-label`.

A choice that is a field, a theme or a size, is a group of radios with the same looks:

```html
<div role="radiogroup" aria-label="Theme" data-ice-tabs>
  <button type="button" role="radio" aria-checked="true" data-value="light">Light</button>
  <button type="button" role="radio" aria-checked="false" data-value="dark">Dark</button>
</div>
```

The state is `aria-checked`, and nothing may be chosen at first. A `disabled` one is passed over.

Tabs that do not fit scroll sideways and fade at the edge that hides some. `data-ice-fade` does the same for a row of your own, filters, days, covers:

```html
<div data-ice-fade style="display:flex;gap:8px"><span class="ice-tag" style="flex:none">All projects</span><span class="ice-tag" style="flex:none">Website</span></div>
```

It is CSS alone, it works before the script and without it. A browser without scroll timelines shows the row unfaded.

## Disclosure

```html
<button class="ice-quiet" data-ice-disclosure aria-controls="answer" aria-expanded="false"><span>Do I need a build step?</span><i data-ice-icon="chevron"></i></button>
<div id="answer">No. Copy the folder and add two lines.</div>
```

## Dialog

```html
<dialog class="ice-dialog ice-material" id="project" aria-labelledby="project-title">
  <form method="dialog" class="ice-form">
    <h2 id="project-title">New project</h2>
    <label class="ice-label"><span>Name</span><span class="ice-field"><input name="name"></span><small></small></label>
    <footer><button type="button" class="ice-quiet" data-ice-close>Cancel</button><button class="ice-button" data-main>Create</button></footer>
  </form>
</dialog>
```

```js
const dialog = document.querySelector('#project'), form = dialog.querySelector('form')
openDialog(dialog)
form.addEventListener('submit', async event => {
  event.preventDefault()                      // without it method="dialog" closes at once
  const {name} = form.elements, empty = !name.value.trim()
  name.setAttribute('aria-invalid', String(empty))
  form.querySelector('small').textContent = empty ? 'Enter a name' : ''
  if (empty) return name.focus()
  try { await busy(form.querySelector('[data-main]'), () => send(new FormData(form))); dialog.close(); form.reset() }
  catch { toast('Check the connection and try again', {title:'Could not create', tone:'error'}) }
})
```

A window is as wide as `--ice-dialog-w` on it says, 480px by itself; about 620px for fields side by side (`.ice-fields`). When the form is longer than the screen the window scrolls, the heading and the `<footer>` stay in sight: put the heading first and the footer last, straight into `.ice-form`.

Open with `openDialog(dialog)`. Esc, a press outside, `[data-ice-close]` and `dialog.close()` close it, all with the same motion. Give Cancel `type="button"`: Enter in a field presses the first submit button of the form. Menus, tooltips and toasts work over an open dialog. `.ice-form` lays out a heading, a `<p>` under it that says what the dialog is for, fields and a `<footer>` with the actions; it works outside a dialog too. A cross in the corner is `<button type="button" class="ice-quiet ice-square ice-close" data-ice-close aria-label="Close"><i data-ice-icon="x"></i></button>`, the last thing in the form, so that the focus starts in the first field. Take it when there is no Cancel. Variables: `--ice-dialog-w`, `--ice-dialog-top` (the gap above it, 14vh), `--ice-dialog-fill`, `--ice-scrim`.

## Command palette

```html
<dialog id="commands"></dialog>
```

```js
mountPalette(document.querySelector('#commands'), {
  items: query => commands.filter(({name}) => name.toLowerCase().includes(query.toLowerCase()))
})
```

`items` returns `{name, run, group?, hint?, icon?}`. `icon` is inserted as markup (`icon('rocket')` from the module makes it), the rest as text. ⌘K and Ctrl+K open it in any keyboard layout; `hotkey:false` turns that off. Returns `{open, close, destroy}`.

## Toast

```html
<button class="ice-button" data-ice-toast="Changes saved" data-ice-tone="success">Save</button>
```

```js
toast('Deploy cancelled', {action:{label:'Undo', onClick:restore}})
toast('Check the connection and try again', {title:'Could not save', tone:'error'})
```

`toast()` returns `{dismiss()}`: call it when the undo makes no sense any more. Options: `title`, `tone` (`info`, `success`, `error`), `duration` in ms, `action`, `theme` (whose colors to take, only when a page has several mounted elements). `--ice-toast-bottom` lifts the stack above a Dock.

## Note

```html
<div class="ice-note" data-ice-tone="warning"><i data-ice-icon="alert"></i>
  <div><strong>The disk is 91% full</strong>Backups stop at 95%. Remove old ones or add space.</div>
  <button class="ice-button">Clean up</button></div>
```

It stays until the cause is gone; what passes by is a [toast](#toast). `data-ice-tone`: none for news, `success`, `warning`, `error`. Say what happened, why and what to do. Add `role="alert"` when it appears after an action. An `<svg>` of your own in the place of the icon takes the same size and color.

## Progress

```html
<div class="ice-load"><b>Build 2.4</b><span><span data-ice-number="42"></span>%</span>
  <div class="ice-progress" data-ice-value="42" data-ice-live aria-label="Download"></div><small>148 of 352 MB</small></div>
<div class="ice-ring" data-ice-value="64" aria-label="Disk"></div>
<div class="ice-ring" data-ice-value="42" aria-label="Download"><button class="ice-quiet ice-square ice-round" aria-label="Pause"><i data-ice-icon="pause"></i></button></div>
<span class="ice-tag"><span class="ice-ring" data-small aria-label="Syncing"></span>Syncing</span>
```

```js
bar.dataset.iceValue = 80      // travels there on a spring, so rare updates do not jerk
ring.dataset.iceState = 'done' // green, and the number in a ring becomes a tick; 'error' is red. Same for a bar
```

- No `data-ice-value`: the end is unknown. `data-ice-max` when the value is not a percent. `data-ice-live` runs a light along the bar while work goes on; take it off on a pause.
- `data-ice-state` is the result of work; remove the attribute to start again. A high load is not an error: `style="--ice-progress:var(--ice-danger-ink)"` only changes the color.
- A ring shows the percent, or your own content, for example a button. `data-small` is a 20 px ring for a line of text, in a tag it takes 12; `--ice-ring-size` sets any size, `--ice-ring-line` its line in percent of it. `--ice-progress-height` is the bar's.
- `.ice-load` lays out a name, a number, a bar and a note.
- Without the script, in a list of a hundred bars or in markup from a server, write the filled part yourself and move it with `--ice-at`, 0 to 100:

```html
<span class="ice-progress" role="progressbar" aria-valuenow="60" aria-valuemin="0" aria-valuemax="100" aria-label="Quiz"><span class="ice-progress-now" style="--ice-at:60"></span></span>
```

The kit leaves such a bar alone; `aria-valuenow` is yours to change with it.

## Waiting

```html
<p class="ice-shine">Building the weekly report</p>
<div class="ice-skeleton" style="width:240px;height:14px"></div>
<div class="ice-material" data-ice-beam style="padding:16px">This block is busy</div>
```

Text that is being prepared, a placeholder for content, a light running along the edge of a busy block. Remove the class or the attribute when done. For a known share of work take [Progress](#progress), for one button [`busy()`](#buttons).

## Numbers

```html
<span data-ice-number="1280"></span>
```

Change the attribute: only the digits that changed roll. The format follows `lang`. `rollTo(el, value, {style:'currency', currency:'EUR'})` takes Intl options. `countTo(el, 2280)` counts up once, for a figure that appears.

## Dock

```html
<nav class="ice-dock" aria-label="View">
  <button aria-label="Grid" aria-pressed="true"><i data-ice-icon="grid"></i></button>
  <button aria-label="Rows" aria-pressed="false"><i data-ice-icon="rows"></i></button>
</nav>
```

A floating strip that keeps its size; the highlight and the tooltip glide between the buttons. If two or more buttons have `aria-pressed`, or one has `aria-current`, they are one choice and its mark glides too. The page sets `aria-pressed` itself on `click`. `data-ice-dock="magnify"` makes icons grow towards the pointer, for an app launcher.

## Small pieces

```html
<span class="ice-tag"><i style="--ice-tint:#35B36B"></i>Running</span> <span class="ice-count">3</span>
<span class="ice-tag" data-ice-tone="error">3 days late</span> <span class="ice-tag" data-ice-tone="info">Web</span>
<span class="ice-avatars"><span class="ice-avatar">AK</span><span class="ice-avatar" data-online style="--ice-tint:#6E5FD8">MR</span></span>
<div class="ice-empty"><strong>Nothing here yet</strong>Create a task or choose another section.</div>
<button class="ice-button" data-ice-copy="npm test"><i data-ice-icon="copy"></i>Copy</button>
<button class="ice-button" data-ice-magnetic>Pulls towards the pointer</button>
<span class="ice-sr">Only for screen readers</span>
```

A plain `<a href>` is a link in the color of the accent. In `.ice-open`, in a table cell and in every part that is a link itself it keeps the looks of that part.

`data-ice-tone` colors the whole tag: `info` (the accent), `success`, `warning`, `error`; `--ice-tint` on it gives any other color, the text stays readable. In a narrow place a tag is cut with an ellipsis. Take it for what must be noticed in a row, and no dot with it. A plain tag with a dot is for a state that is fine most of the time.

`.ice-avatar` also goes on an `<img>`; `--ice-avatar-size:72px` makes a large one. `data-ice-copy` takes text or `#id` of an element and sends `ice-copy`. `data-ice-ripple` adds a wave to any button; `data-main` has it already. `.ice-magic` lights the edge of a card under the pointer.

What must not lie in the page, a key or a text that is fetched, is given to the button by a call. It is asked for on the press, may be a promise, and `null` brings the usual text back:

```js
setCopy(button, key)
setCopy(document.querySelector('#log.ice-source'), async () => (await fetch('/log.txt')).text())
```

## Motion

Everything moves on interruptible springs: pressed again half-way, it turns around from where it is. Use these for elements of your own instead of CSS keyframes.

```js
await enter(card, 'fade-up')          // fade, fade-up, fade-down, slide-left, slide-right, scale, surface, pop, blur
await exit(card, 'scale'); card.remove()
springTo(card, open ? 1 : 0, p => ({translate:`0 ${(1 - p) * 24}px`, opacity:p}), {stiffness:300, damping:25})
const dot = follow(root, {x:0, y:0}, ({x, y}) => { el.style.translate = `${x}px ${y}px` }, {stiffness:200, damping:20})
dot.to({x:120, y:40})                 // chases a moving target and keeps its speed
transitionTheme(button, () => setTheme(root, {theme:'dark', accent}))   // opens as a circle from the button
```

- `data-ice-reveal="blur"` on a container shows its children one after another when it scrolls into view. Use it once per page at most.
- `reveal(list)`, `easeHeight(box, update)`, `mountHighlight(container, {mode:'hover'})` do the same for your own markup.
- Presses in your CSS: `transition: scale var(--ice-release)` and, on `:active`, `scale: var(--ice-press); transition: scale var(--ice-press-in)`.
- `prefers-reduced-motion` and the class `still` on any ancestor switch motion off; states then change at once. `motionAllowed(el)` tells which it is.

## Materials

`data-ice-surface` on the page changes menus, dialogs, the Dock, toasts, buttons and `.ice-material` at once. On one element it changes only that element.

| Value | Look | Cost |
|---|---|---|
| `solid` | Flat, a hairline edge | None |
| `gloss` | Light of glass on an opaque surface | None |
| `clear` | Thin transparency, light blur | One blur per layer |
| `acrylic` | Strong blur and grain. A safe choice for tools | One blur per layer |
| `glass` | Nearly transparent, bright edge. Needs color behind it | One blur per layer |

- Material is for what floats over the page: menus, dialogs, a player, a strip of tools. What the page is made of, lists, tables, settings, lies on a sheet: `.ice-list[data-sheet]`, `.ice-table`, `.ice-settings`, or `background: var(--ice-pane-bg)` of your own. A long list on a grey or glass plate is hard to read.
- A panel of your own: `<div class="ice-material">`. Do not write `backdrop-filter` or a translucent background by hand. `ice-thin` keeps a sample as thin as the Dock.
- `data-ice-refract` bends the background at the edge like a thick lens. Chromium only, others show plain glass; use it on one or two elements.
- `--ice-blur` and `--ice-glass`, `--ice-acrylic`, `--ice-clear` tune the materials; text layers have their own, `--ice-blur-text`, `--ice-glass-text`, `--ice-acrylic-text`, `--ice-clear-text`.
- Reduced transparency in the system turns every material into `solid`.

The light that runs along the edge of a button under the pointer is there for your own elements too, in every material:

```html
<button class="ice-glare-edge" style="border:1px solid var(--line);border-radius:12px;padding:10px 16px">Mine</button>
```

`.ice-glare-edge` needs a border radius and nothing else, and leaves `position` as you set it. `--ice-shine` is the color of the light, the text color by default. The light lies over a border of 1 px; without a border, or with `overflow:hidden`, write `--ice-shine-inset:0px`. It uses `::before`.

## Tokens

Use these in your own CSS instead of literal colors; they follow the theme, the accent and the style, and text tokens keep a contrast of at least 4.5.

| Token | For |
|---|---|
| `--panel`, `--ice-pane-bg`, `--pop`, `--wash` | Page, sheet over it, floating layer, soft fill |
| `--ink`, `--faint` | Text, secondary text |
| `--line`, `--edge` | Separator, border of a control |
| `--solid`, `--on` | The fill of an action, made from the accent, and the text on it |
| `--accent` | The accent as it was given: a tint, a picture. Not under text |
| `--label`, `--mark` | Accent as text, accent as a thin line or a sign |
| `--ice-ok`, `--ice-warn`, `--ice-danger-ink` | Success, warning, danger |
| `--ice-text`, `--ice-small`, `--ice-font`, `--ice-mono` | Text sizes, font, font of code. Tags, tabs and menus are sized from the first two: `--ice-text:16px` makes the whole interface larger |
| `--ice-title`, `--ice-title-font` | Size and face of the name of a page |
| `--control`, `--ice-row`, `--ice-bar` | Heights of a control, a row, a bar |
| `--ice-r`, `--ice-r-pane` | Radius of a control and of a sheet. What lies inside a control takes its own from the first |
| `--ice-ease-out`, `--ice-release` | Curves |

`data-tone="light\|dark"` appears on the mounted root and on every [part in another theme](#a-part-in-another-theme). For the rare thing that differs between the two, set a variable on it, `[data-tone=dark] { --felt: … }`, and not a rule `[data-tone=dark] .felt`: a light part of a dark page has both around it.

For a program that takes only CSS, a theme of a player or a game client, the same colors come without a page: `themeTokens(panel, accent, style, pane)` from `ice/theme.js` runs in Node, takes HEX and returns them by the names above without the dashes, `tokens['ice-ok']`, `tokens.solid`. `applyTokens` of the same file puts them on an element of a page that is not mounted. `darkPage(accent)` next to it is the page color of the dark theme, to give as `panel`. `toHex(color, el)` turns any color of CSS into HEX, with `var()` read from `el`, and gives `null` for what is not a color; `parseHex(text)` does it for HEX alone, without a page. `springEase({stiffness, damping})` from `ice/spring.js` gives `duration` and `easing` of a spring for a CSS transition. The face is in `ice/fonts`, its license goes with it: `ONEST-LICENSE.txt`.

## Color picker

```html
<div id="picker"></div>
```

```js
const picker = mountSpectrum(document.querySelector('#picker'), '#3366E6', hex => setTheme(root, {panel, accent:hex}))
```

A field of saturation and brightness and a line of hue, both with keyboard. Returns `{set(hex), destroy()}`.
