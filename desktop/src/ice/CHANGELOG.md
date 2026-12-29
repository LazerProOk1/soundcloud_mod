# Changelog

The kit follows [Semantic Versioning](https://semver.org/): a major version changes markup, attributes, events or calls that a page may rely on, and says here what to replace.

## 2.9.0

What two more moves to the kit ran into, a site and a player in React with Tailwind.

**Added**

- Colors of a cover: `data-ice-cover` on a part in another theme gives it a page and an accent from a picture and follows it to the next one. `coverColors()` for a page of your own, `pictureColors()` in `theme.js` for raw pixels.
- On a phone a menu, a calendar and the list of a select with a search open as a drawer at the bottom. `data-ice-drawer="none"` keeps them at the trigger, `data-ice-drawer` makes a drawer of any other panel.
- `addIcons()`: icons of a project next to those of the kit, with types through `IceIcons`. The format is in the catalog.
- 22 icons, 229 in all: `repeat-one library compass headphones music lyrics pip thumb-down list-plus list-x list-start list-end to-top to-bottom enter tuning panel grip square phone2 command hash`. `repeat` flows into `repeat-one`.
- `mountIce(root, {parts:['icons', 'glare']})` mounts only what is named and leaves the rest of the markup to a framework. `mountIcons`, `mountLive`, `mountParts`, `mountData`, `mountCharts`, `mountSheets`, `mountSelect`, `mountDate`, `mountPages`, `mountCode`, `mountGrip` and `mountCover` do one part each.
- `data-ice-prefix` on `<body>`, or `prefix:true`: colors and sizes are written only as `--ice-ink`, `--ice-control`, for a page with an `--ink` of its own. Every style reads the long name first. The catalog lists what each file needs.
- The kit in a layer for Tailwind 4, `@import './ice/ice.css' layer(ice)`: described and tested.
- Colors are any color of CSS, `oklch()` and `var()` too. `toHex()` does it for your own code.
- Color of cards apart from the page: `lightPane`, `darkPane` and `pane` of `setTheme`, `data-ice-light-pane`, `data-ice-dark-pane`, the fourth argument of `themeTokens`.
- `.ice-glare-edge`: the light on the edge of a button for an element of your own.
- `data-ice-fade` on a row that scrolls sideways, and tabs that do not fit: the edge that hides something fades, by CSS alone.
- `.ice-progress` with a filled part written by hand, `--ice-at`, for a page without the script.
- Every module has types.

**Changed**

- `IconName` is now the names of the kit, `KitIconName`, and those a project has declared.
- `.ice-glare` no longer sets `position`: an element without a position gets `relative` only when the light comes to it, and one with a position keeps it.

**Fixed**

- A long tag in a narrow place was cut in the middle of a letter; it ends with an ellipsis now.
- On a phone a select and a date had smaller text than the fields next to them, and Safari zoomed the page: 16px like the others.
- The corner of a tick did not follow `--ice-r`.
- An icon that was changed while hidden could stay invisible in Safari.
- Digits of `data-ice-number` stood as wide as the widest one, with holes around a 1. A digit is as wide as it is drawn.
- `import { toast } from './ice/index.js'` pulled all the icons into a bundle.
- A part of a project's own icon without a motion broke the whole icon.
- The mark under a tab or a menu item stood up to half a pixel beside it.
- An `<svg>` of a project in an `.ice-note` had the color of the text and another size.
- `led-ui check` stopped with an error in a project with `"type": "commonjs"`, which `npm init` writes.
- `led-ui check` took thin lines, bars of an equalizer and empty cells for parts made by hand, and repeated the advice about an icon library for every file.

## 2.8.0

**Added**

- A part of the page in another theme: `data-ice-theme` on any element inside, with `data-ice-dark`, `data-ice-light` and `data-ice-accent` of its own. Menus, dialogs and tooltips opened in it take its colors along.
- `.ice-range` with `data-colors`: a line of colors, the rainbow or `--ice-range-colors`, and a thumb of the chosen one.
- A button takes a drawing of the project, `<img>`, `<canvas>` or an `<i>` with a class, for an icon and gives it the same paddings.
- 39 icons, 207 in all. For lists, dates and files: `list list-checks clipboard-list calendar-range calendar-plus calendar-heart file-down file-type cloud-download bookmark-check`; signs: `ban circle circle-dot search-x square-plus arrow-down-up arrow-left-right chevron-first chevron-last rotate-cw maximize replace import`; text, color and things: `text text-size text-larger text-smaller highlighter pipette cursor workflow presentation calculator lightbulb flame gift radio circle-user quote`.
- `circle` and `circle-dot` flow into `circle-check`: a task that is not started, in progress, done. `bookmark` flows into `bookmark-check`.

**Changed**

- The dark page of a warm accent, orange, red or yellow, is almost gray: a trace of the hue over a whole window looked brown.
- A bare `<i>` in a button is a sign and stands upright, it was slanted text.
- What fields, tags, cells of a code, dates, dialogs and the light on edges do differently in the dark are variables on `[data-tone]` now. A light root inside a dark one looked half dark.

## 2.7.1

**Fixed**

- An `.ice-prose` inside another one, or in a card or a comment that stands in one, was left bare: it is dressed like any other now.
- An `.ice-prose` in an item of `.ice-feed` kept the line breaks of its HTML and lost the look of its links; in an `.ice-note` every bold word took a line of its own.
- Rows of an `.ice-list` and items of an `.ice-feed` in a text got its space between points of a list.
- `<pre>` in a point of a list or in a quote had no background.
- The types of `theme.js` lacked `applyTokens` and `contrast`, those of `spring.js` lacked `speed`.

## 2.7.0

What two moves to the kit ran into, a study planner and a panel for agents.

**New**

- `.ice-tabbar`: the sections of an app at the bottom of a phone, an icon over a name.
- `.ice-prose`: text to read, a report or Markdown turned into HTML.
- `.ice-section`: one name over several cards. `.ice-head` takes an `<h2>` for it.
- `data-ice-tabs` on `role="radiogroup"` with `role="radio"`: the segmented choice as a field of a form, with `aria-checked`.
- `data-image` on an `<option>`: a photo in the list of a select, initials where there is none.
- `setCopy(el, text)`: a copy button gives what the page does not show, a key or a text that is fetched. `data-ice-copy` works on a whole `.ice-source` too.
- A diff names files without lines: pictures, new names, empty files, rights. A picture can be shown in `.ice-source`.
- `core.css`: the kit without the styles of rarely used parts, which are files of their own.
- Types for TypeScript: `index.d.ts`, `theme.d.ts`, `spring.d.ts`, `auto.d.ts`.

**Changed**

- `--ice-sheet-pad` is 16px in both styles, was 18px in soft and 14px in strict: the name of a sheet stands in one line with its rows. Settings and forms on a sheet too.
- Tags, tabs, menus, keys and counters are sized from `--ice-text`, `--ice-small` and `--ice-r`. With the values of the kit they look as before.
- Links in `.ice-feed` and `.ice-log` have the color of the text; in the words of a comment, a `<p>`, they stay links.
- The calendar is made of `<div>` instead of `<header>` and `<footer>`, so rules of a page for these tags do not reach it.

**Fixed**

- A layout of your own on `.ice-open` was overridden: `display` and `gap` of the kit have no weight now.
- A list of files or links inside an opened row was taken for a branch of a tree and got its step, two lines from `data-tall` and lines from `data-lines`.
- `data-lines` drew a line between a row and its own content.
- `rows` of a textarea had no effect.
- A diff of 20,000 lines took over a second to draw. The lines are drawn as they come into sight.
- `ice-copy` did not come from a copy button without the copy icon, and a second press while the tick was there spoiled the button with one.
- `update` and `check` find the kit in a folder with any name, `web/ice`, and ask when there are two. `check` leaves out what git ignores and other copies of the kit.

## 2.6.1

**Fixed**

- `next` and `prev` flew away as soon as the pointer came and did not answer the press. Now they stay still under it, and a press by mouse, finger or key sends the triangle into the bar with the next one after it; the bar stays. A press while they move starts them over.

## 2.6.0

What a panel for several agents had to make by itself, and a long form that could not be sent.

**New**

- `.ice-sheet`: a card with a name, content and actions. Lists, tables, settings and code in it go from edge to edge.
- `.ice-facts`: names and values of one thing. A value may be a button.
- `.ice-source`: code with a copy button. `data-ice-source="diff"` reads the text of `git diff`: numbers, colors, the words that changed, the count of lines.
- `.ice-log` with `data-ice-follow`: a journal that stays at its end while lines come and waits while a person reads above. `.ice-feed`: people, events and comments.
- Rows inside rows: `.ice-list` in a list, folded by an arrow, or `data-level` on the rows.
- `.ice-brand`: the name or the logo of the product over the menu.
- `.ice-fields`: fields side by side. `--ice-dialog-w` and `--ice-dialog-top`: the width of a dialog and the gap above it.
- `check` also finds parts a project made by itself, a `.card` with a background and corners of its own, and names the part of the kit to take. Tell it what belongs to the product with `ice-own:` in a comment.

**Changed**

- The dark page is no longer pure black. It is made from the accent, almost black with a breath of its hue, so that apps differ and layers are seen; with `ink` it is a plain gray. `data-ice-dark="#000000"`, or `dark` in `setTheme()`, brings the black back; a page color you have set stays. For other programs: `darkPage(accent)` in `theme.js`.
- In the dark the pane, sheets and tables are a little lighter over the page: `--ice-pane-bg` has 5.5% of the text color instead of 4%, `themeTokens()` too.

**Fixed**

- A form longer than the screen was cut off in a dialog, together with its buttons. The dialog scrolls now, its heading and actions stay in sight.
- Links had the blue and the underline of the browser: `a.ice-open` in a row, a link in a table cell, a plain link in a text.
- The browser's own margin around a page made of `.ice-app` alone is gone. `body { margin: 0 }` of your own is no longer needed.

## 2.5.0

What a site built with Vite from single parts of the kit ran into.

**New**

- Eleven icons: `book`, `notebook`, `note`, `task`, `calendar-days`, `shapes`, `dice`, `flask`, `reset`, `repost`, `link-horizontal`.

**Fixed**

- After a build step everything mounted without `mountIce` (`mountIcons`, `mountHighlight`, `mountDock`, `springTo`) moved a thousand times too fast. Vite and Lightning CSS write `--time:320ms` as `.32s`, and the number was read without its unit. Now both read the same.
- The icon on the cover of a tile stood still: `.ice-open` lies over it, so the pointer never reached it. It moves with the tile now, under the pointer, on focus and under a finger. Buttons on the cover and in the footer keep their own motion.

## 2.4.0

No lists of the system on a page any more, and never two lists at once.

**Changed**

- Every `<select>` in an `.ice-field` opens a list drawn by the kit, not only one with `data-ice-search`. The markup, the value, the events and forms stay the same. A search appears from nine lines on. A finger still gets the list of the phone. `data-ice-native` on a select leaves everything as it was.
- The chosen line has a tick, the field stays marked and its arrow turns while the list is open.

**Fixed**

- A press on the icon or the label of a select opened two lists in Chrome, ours and the one of the system. The whole field, its icon and its label are one button now, for a date too: the second press closes it.
- The mark in a list did not follow the arrows and the pointer.
- A list or a calendar inside a popover closed the popover. Now it opens above it, and Esc closes one at a time.
- Under a finger a button in `soft` was 36 px high instead of the promised 44.

## 2.3.0

What the first theme for another program, made from the kit, had to add by itself.

**New**

- `themeTokens()` also returns the colors of states and sheets: `ice-ok`, `ice-warn`, `ice-danger-ink`, `ice-pane-bg`, `ice-side-bg`. On a page nothing changes, the stylesheet still makes them and can be overridden.
- The catalog says how to take the colors, the springs and the face for a program that takes only CSS, see Tokens.

**Fixed**

- Onest had no letters like ł, š, ğ, қ, ә and no signs ₽, ₸, ₴: they came from a system face. Two more files, 39 KB together, load only when such a letter is on the page.
- `--label`, the accent as text, was too dark on a menu in the dark theme: 4.2 with the default accent, now at least 4.5.

## 2.2.0

The parts that admin panels and forms kept asking for, and three things that were in the way.

**New**

- `data-ice-date`: a calendar over one native date input, or a period over two, with quick choices in `data-ice-quick`. `setDate()` fills it from code.
- `data-ice-code`: a code from a message in cells, one real input under them.
- `.ice-path`: where the page stands. `data-ice-pages`: pages of a long list.
- `.ice-split` and `.ice-grip`: a line between two panels that can be pulled, also for the sidebar of `.ice-app`.
- `data-ice-card`: a card with details when the pointer rests on a name, one card for many names.
- `.ice-close`: the cross in the corner of a dialog.

**Changed**

- The tick of a checkbox is drawn at once; it waited 200 ms for the background.

**Fixed**

- A `data-ice-tabs` list that is filled after it was mounted threw an error on the first press.
- The chosen tab of a row that does not fit could stay behind its edge, on a phone most of all.

## 2.1.0

What the first real page moved to the kit was missing: its heading, sections and states had all become equal.

**New**

- `.ice-head`: the name of a page, a line about it, actions at the end. `data-ice-title="wide"` sets the name in Unbounded, 82 KB that load only when it is used.
- `data-ice-tabs="line"`: the sections of a page, underlined. Plain `data-ice-tabs` stays a switch inside a section. A trailing `<small>` is a number in both.
- `data-ice-tone` on `.ice-tag`: `info`, `success`, `warning`, `error`, or any `--ice-tint`; the text keeps its contrast.
- `.ice-list`: `data-sheet` puts it on a sheet, `data-tall` gives a second line.
- `--ice-warn`, a token next to `--ice-ok` and `--ice-danger-ink`.

**Changed**

- A plain `.ice-tag` has a soft fill instead of an outline: an outline in every row flickered.
- `.ice-list` sets its own text size, so it looks the same outside `.ice-app`.

**Fixed**

- The text of a narrow select went to a second line, now it ends with an ellipsis.
- An icon in a tab stuck to its word.

## 2.0.0

The look has grown up: denser, one typeface, real colors on buttons. Markup, events and calls are the same, so most pages only need a look after the update.

**What to replace**

- `background: var(--accent)` under `color: var(--on)` becomes `background: var(--solid)`. `--on` is now the text on `--solid`, not on `--accent`.
- The default accent is `#3366E6` in soft and the color of the text in strict; it was lavender in both. `data-ice-accent="#B8AEF6"` brings it back.
- Layouts that counted on the sizes of soft: a button is 36 px high instead of 44, a row 42 instead of 46, the bar 54 instead of 60, corners 10 and 14 px instead of 25 and 20. On touch screens a button is 44 px, as before.
- `.ice-hover` is for landing pages and has no dot. The main action of an app is `.ice-button` with `data-main`.

**New**

- `--solid`: the fill of an action. An accent that carries white text stays as it is; a pale one gets the depth of its own hue; yellow keeps dark text.
- `data-ice-accent="ink"`: the accent is the color of the text.
- `.ice-tools`: a search, filters and actions over a table or a list; the search takes a line of its own on a phone.
- `.ice-range-pair` and `setRange(pair, [from, to])`: two thumbs on one line, `data-ice-gap` keeps them apart. Sliders follow a form's `reset`.
- Icons `printer` and `tape`.
- A guide for moving an existing interface: `MOVE.md` next to the skill. Whole screens to copy from in `examples/`.

**Calmer**

- Both styles use Onest, three weights: 400, 500, 600. Marks, figures and avatars pass their place by a hint instead of a jump. A dialog rises instead of tilting.
- Fields are white with a visible edge, a grey one looked disabled. Areas of charts fade towards the axis. The layers of dark strict are told apart.
- `.ice-stat` stands two in a row on a phone, its note goes under the figure.

## 1.4.0

- `.ice-settings`, a sheet of `.ice-setting` rows: lines between them, a control without room goes under its words.
- `.ice-avatar` on an `<img>`, and `--ice-avatar-size`.
- A `.ice-field` in a setting keeps its layout: only a bare `<span>` stacks its lines now.
- A `<body>` with settings of the kit stays unseen until `auto.js` has dressed it, 1.5 seconds at most.
- A disabled slider looks disabled. `--ice-font` works in both styles.

## 1.3.0

- `check` also finds what a project made or brought although Ice has it: `<svg>` icons, literal colors and Tailwind ones, libraries of icons, parts, charts and motion. A comment `ice-own: why` lets through what belongs to the product, `ice-own-file: why` a whole file.
- The skill says what to do when a part is missing: it is added to led-ui and comes with an update, the project makes none of its own.
- For the AGENTS.md of a project: "Icons, controls and colors come only from Ice; what it lacks is added to github.com/LazerProOk1/led-ui, not made here."

## 1.2.0

- The main button keeps its fill under the pointer. It lost it on every surface with a plain accent, in the strict style on all of them.
- Progress is calmer: thinner bars and rings, a whole track instead of two arcs, an answer on a soft disc. A ring in a tag fits it. A bar without a value never looks empty.
- `data-ice-theme-toggle` keeps the sun and the moon right with `mountIce` and `setTheme` as well, not only with `auto.js`.
- `chevron` and `menu` show an open section from the first frame, and when motion is off.
- An icon renamed before it was mounted is drawn by its new name.

## 1.1.0

- Charts: `.ice-chart` draws a line, an area or bars from a plain table, `setChart()` feeds it from code, `.ice-spark` is the small one, `.ice-stat` a figure with its change.
- A select with a search, `<select data-ice-search>`. It stays a native select for the form and the code.
- A menu on a right click, `data-ice-context`; `ice-select` now carries `detail.source`.
- `.ice-tiles`, `.ice-note`, `.ice-drop`, `.ice-swatches`.
- Dialogs fade out in Safari as they do in Chrome.
- A field with a disabled option in its select no longer looks disabled.

## 1.0.0

First release: the parts listed in CATALOG.md, 155 icons, two styles, five materials.
