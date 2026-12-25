# Sources

Motion in Ice comes from working open implementations, rewritten without React and Motion. Every source is pinned to the revision whose license was checked. Check the license again before taking anything from a newer one: the current branch of Animate UI, for example, has added conditions.

| Source | Revision | License | Text |
|---|---|---|---|
| [Animate UI](https://github.com/imskyleen/animate-ui/tree/38b917762e3b6059c06a7af703071ba11a89091e) | 38b91776 | MIT | [ANIMATE](./ANIMATE-LICENSE.txt) |
| [Magic UI](https://github.com/magicuidesign/magicui/tree/1b6ac353c02eaff318a263b5a1a8dedd2f2c4b40) | 1b6ac353 | MIT | [MAGIC](./MAGIC-LICENSE.txt) |
| [Lucide](https://github.com/lucide-icons/lucide/tree/b13ca521ef61ef05e1ec08b9535d45e082168c6d) | b13ca521 | ISC, MIT | [LUCIDE](./LUCIDE-LICENSE.txt) |
| [Lucide 1.52.0](https://github.com/lucide-icons/lucide/tree/500620a2e8123f8d1db191538886dc0c223f69a9), 39 later icons | 500620a2 | ISC, MIT | [LUCIDE](./LUCIDE-LICENSE.txt) |
| [Lucide Animated](https://github.com/pqoqubbw/icons/tree/c7324af9a2c391b3f9e99694ba6e2b9650603e44) | c7324af9 | MIT | [ICONS](./ICONS-LICENSE.txt) |
| [Line MD](https://github.com/cyberalien/line-md/tree/2ed22555cee9c1e50d4269865681d01ee8cffd7c) | 2ed22555 | MIT | [ICONS](./ICONS-LICENSE.txt) |
| [Tabler](https://github.com/tabler/tabler-icons/tree/ab7315d660c76f97d4b9ae9b2ff2aacba1d61730) | ab7315d6 | MIT | [ICONS](./ICONS-LICENSE.txt) |
| [vanilla-colorful](https://github.com/web-padawan/vanilla-colorful/tree/7d889614) | 7d889614 | MIT | [COLOR](./COLOR-LICENSE.txt) |
| [d3-shape](https://github.com/d3/d3-shape/tree/48978638595cf677f6e6c0bdf195e132568fca58) | 48978638 | ISC | [CHART](./CHART-LICENSE.txt) |
| [Liveline](https://github.com/benjitaylor/liveline/tree/069899598a11e00094ea1eb6b838404825f828be) | 06989959 | MIT | [CHART](./CHART-LICENSE.txt) |
| [Onest](https://github.com/simpals/onest), files from `@fontsource-variable/onest` 5.3.1: latin, cyrillic and their -ext parts | 5.3.1 | OFL 1.1 | [ONEST](./ONEST-LICENSE.txt) |
| [Unbounded](https://github.com/googlefonts/unbounded/tree/f3ec43228a864a72487e41552e2140efab9884ea), files of Google Fonts, v12 | f3ec4322 | OFL 1.1 | [UNBOUNDED](./UNBOUNDED-LICENSE.txt) |

Keep these texts when you copy the kit. [Aceternity UI](https://ui.aceternity.com/licence) was studied for comparison; its terms do not allow redistribution and none of its code is here.

## Taken and changed

A spring is written as stiffness / damping / mass.

| Part | Source | Taken | Changed |
|---|---|---|---|
| Switch | Animate UI Switch | 300 / 25, the knob stretches 19:16 while held | CSS `linear()` instead of Motion |
| Checkbox | Animate UI Checkbox | The stroke is drawn over the filled box | It starts at once instead of after 200 ms; a dash for “some of them” |
| Radio | Animate UI Radio Group | 200 / 16 | |
| Highlight, tabs | Animate UI Highlight, Tabs | 350 / 35 under the pointer, 200 / 25 for the choice | One layer on four springs instead of a shared `layoutId` |
| Tooltip | Animate UI Tooltip | 300 / 35, one tooltip for the toolbar | Waits 500 ms instead of 700, grows from 0.5 |
| Menu, popover | Animate UI Popover | 300 / 25 | Grows from 0.7, closes at 500 / 45 |
| Dialog | Animate UI Dialog | 150 / 25, 20° tilt, 4 px blur | Closes in 0.2 s |
| Sidebar, side panel | Animate UI Sheet | 150 / 22 | Takes over the speed of the finger |
| Disclosure, changing heights | Animate UI Auto Height | 300 / 30 | |
| Moving rows | Animate UI Pinned List | 320 / 25 / 0.8 | The row that goes furthest is lifted by 2% |
| New and removed rows | Magic UI Animated List | 350 / 40 | Scale from 0.86 instead of 0 |
| Digits | Animate UI Sliding Number | 200 / 20 / 0.4 | Only changed digits roll, the short way |
| Progress bar | Animate UI Progress | 100 / 30 | 100 / 22; a light while work goes on, a state without a value |
| Progress ring | Magic UI Animated Circular Progress Bar | An arc over a second circle | On a spring, no gaps, own content inside, an answer at the end |
| Line of a chart | d3-shape `curveMonotoneX` | The tangents, so a curve never leaves the range of its points | Written for one array of points |
| Live line, readout | Liveline | The line slides as data comes; what lies after the pointer grows pale | SVG and springs, 110 / 21, instead of a canvas loop that never rests |
| Counting up | Magic UI Number Ticker | 100 / 60 | 100 / 20, about 0.8 s |
| Magnet, ripple, sparks | Animate UI Magnetic, Ripple Button, Particles | 100 / 10 / 0.5; a dot growing ×10; dots on a circle, 0.8 s | Half the pull; the ripple reaches the edges; 10 dots on two radii |
| Group of people | Animate UI Avatar Group | 300 / 17 | |
| Entrances | Animate UI Slide, Zoom, Blur; Magic UI Blur Fade | The effects | Softer, 110 / 15, about 0.8 s |
| Hover button, card light | Magic UI Interactive Hover Button, Magic Card | A fill from a dot; light on the edge and inside | The fill is a circle of `clip-path`; the light is limited by contrast |
| Edge light, shimmer | Magic UI Border Beam, Animated Shiny Text | The effects | Colors from the accent |
| Theme switch | Magic UI Animated Theme Toggler | A circle from the button | 560 ms |
| `data-ice-dock="magnify"` | Magic UI Dock | 0.1 / 150 / 12, 40 → 60 px within 140 px | Exact solution of the spring |
| Icons | Animate UI Icons, Lucide Animated; shapes of Lucide | Keyframes | Slower; easing for each step as in Motion |
| Play, pause, stop | Line MD | Points of the transition | On a spring, turns around half-way |
| Settings | Tabler | The gear with round teeth | A quarter turn at 90 / 12 |
| Color picker | vanilla-colorful | Field, hue, keyboard | Theme and names |

From Lucide Animated: `mic phone clip smile home link bookmark chart-line trend pie activity gauge server cpu terminal branch package rocket key wifi layers history timer wrench zap sparkles palette language keyboard shield-check folder-open file archive edit card expand sidebar loader`.

From Lucide 1.52.0, with motion written in a project that uses the kit: `list list-checks clipboard-list calendar-range calendar-plus calendar-heart file-down file-type cloud-download bookmark-check ban circle circle-dot search-x square-plus arrow-down-up arrow-left-right chevron-first chevron-last rotate-cw replace import highlighter pipette workflow presentation calculator lightbulb flame gift radio circle-user`. Renamed: `text` is `type`, `text-size` is `a-large-small`, `text-larger` and `text-smaller` are `a-arrow-up` and `a-arrow-down`, `maximize` is `maximize-2`, `cursor` is `mouse-pointer-2`, `quote` is `message-square-quote`.

Written here: morphing between icons ([flow.js](./flow.js), the idea of Line MD), the table, charts apart from the line, the select with search, the slider with two thumbs, toasts, materials, light behind the pointer, refraction (`feDisplacementMap` with a map drawn once per size), the calm Dock.

Written here after studying how others behave, without their code: the calendar and its period (the date grid of the [ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/examples/datepicker-dialog/), React DayPicker), the code field (input-otp), the line between panels (the window splitter of the same Practices), the card on hover (Radix Hover Card), the row of pages.
