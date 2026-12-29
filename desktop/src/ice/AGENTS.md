# Ice

**In a project that uses Ice** (there is an `ice.lock.json` here) this folder is a copy. Do not edit it: the next update replaces it. Build with [CATALOG.md](./CATALOG.md), keep your styles and parts outside.

**In the led-ui repository** these are the rules for changing the kit.

## Where things are

| Change | File |
|---|---|
| Colors, contrast | `theme.js`; light and dark come from one page color and one accent |
| Springs | `spring.js`: `springTo` between two states, `follow` behind a moving target |
| Speed | `time.js`: the only place that reads `--time`, in ms or in s |
| Colors of a cover | `cover.js`; the formula is `pictureColors` in `theme.js` |
| Icons: shapes and motion, morphing | `icon-set.js`, `flow.js`; the engine is `icons.js` |
| Sizes and tokens, plain buttons and links, switches, Dock | `base.css` |
| Buttons; fields, shell, lists, dialog, palette | `button.*`; `parts.*` |
| Table, progress; tooltip, digits, sparks | `data.*`; `live.*` |
| Sheet, facts, code with changes, journal, feed; text to read | `sheet.*`; `prose.css` |
| Charts, sparks, figures; the list of a select | `chart.*`; `select.js`, its look is in `parts.css` |
| Page heading, tags; the two faces | `parts.css`; `fonts.css` |
| Menu, tabs, disclosure, toast, presets; Dock | `presets.*`; `dock.js` |
| Materials and light | `surface.*` |
| The strict style | `strict.css`, only differences |
| Words the kit says itself | `words.js` |
| Types | `index.d.ts`, by hand; every module has a `.d.ts` that passes them on. A test compares the names |

`index.js` mounts and exports everything, `auto.js` is the version with one script tag. `ice.css` is `core.css` and the sheets of single parts: a new part that few pages need gets a sheet of its own, and what `core.css` has must not rely on it.

`gallery.html`, `tracker.html`, `showcase.html`, `example.html`, `screens.js` and `pages*.js` are the site, not the kit. They are written in English; a new text also needs its Russian in `pages.ru.js`, and a test names the ones that are missing.

## Rules

- **Extend before adding.** A new attribute or variable on an existing part beats a new part. A new part is made for any app, not for the one that asked for it: none of its words, data or sizes are in the kit.
- **Markup is the interface.** A part is usable from HTML alone; JavaScript exists for data and events. State lives in `aria-*` where such an attribute exists, otherwise in `data-ice-*`. Events are `ice-*`, bubble and carry `detail`.
- **Native first.** `button`, `dialog`, `input`, `table`. Name, keyboard, focus ring, disabled state, `forced-colors`.
- **Colors only from tokens, materials only from `--ice-mat-*`.** The long name is read first, `var(--ice-ink, var(--ink))`, so a page with an `--ink` of its own can use the kit; what a file needs is in a table in [CATALOG.md](./CATALOG.md#names-of-variables), a test keeps it right. A variable for the inside of the kit is always `--ice-*`. A new floating layer joins the selector list in `surface.css`. A new material is declared both on `[data-ice-surface=…]` and on every `[data-tone]` inside it, because its mixes come from the nearest theme.
- **The dark is a value.** What differs between the themes is a variable on `[data-tone=light]` and `[data-tone=dark]`, never a rule `[data-tone=dark] .part`: a part of the page may have a theme of its own, and then both stand above it.
- **Motion only from springs or shared timing tokens.** Interrupted half-way it turns around from its place, it never jumps. `prefers-reduced-motion` and `.still` switch it off, the state still changes. Nothing moves by itself except work in progress.
- **Sizes from tokens.** Text from `--ice-text` and `--ice-small`, corners from `--ice-r`, so one variable changes all of it. Layout that a project may want to replace has no weight: `:where(…)`.
- **Self-contained.** No imports from outside, no network, no stored state.
- **Foreign code** only with a license that allows redistribution in a library (MIT, ISC, OFL). Pin the revision, keep the notice in a `*-LICENSE.txt`, add a line to [SOURCES.md](./SOURCES.md) with what was taken and what was changed. Aceternity UI does not qualify.
- **Clean up.** What `mountIce` mounted, the function it returns releases. `scan()` must pick up new markup and let go of removed.

## A new icon

One line in `icon-set.js`: shapes on a 24×24 grid with 2 px strokes, `data-m` on the parts that move, keyframes for them. A motion that shows what the press does, like a track that is skipped, takes `'press'` and leaves the pointer alone. Round joints, no spikes. Add the name to a group in [CATALOG.md](./CATALOG.md#icon-names) and in the gallery; join a family if it turns into another icon.

## A new part

1. Look at two or three live implementations and their licenses.
2. Write the markup you would like to copy. Then the CSS for `soft`, the differences for `strict`, the script.
3. A section in the gallery with its code, a section and an index row in `CATALOG.md`, a check in `tests/`.
4. Go through “Before you finish” in the [root rules](../AGENTS.md).
