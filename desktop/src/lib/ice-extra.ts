/**
 * Icons this app needs and the kit does not have, in the kit's own format: a drawing on a 24 grid with
 * `data-m` on the parts that move, their motion, and `'press'` for a motion that shows what a press does.
 * An `origin` is a place in the moving part's own box, not on the grid; without one it is its middle.
 * Shapes: Lucide (ISC), like the kit's.
 */
import { icons } from '../ice/index.js';

type Motion = Record<string, unknown>;
type Drawing = [shapes: string, motion: Record<string, Motion>, when?: 'press' | 'open'];

/** Lines; the ones with a name move. */
const lines = (...ends: [d: string, part?: string][]) =>
  ends.map(([d, m]) => `<path d="${d}"${m ? ` data-m="${m}"` : ''}/>`).join('');
const slide = { x: [0, -2.4, 0], time: 0.42 };
const frame = '<rect width="18" height="18" x="3" y="3" rx="2"/>';

const extra = {
  // The thumb of the kit, turned over: it presses down instead of up.
  'thumb-down': [
    '<g data-m="group"><path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/></g>',
    { group: { rotate: [0, 12, -5, 0], y: [0, 2, 0, 0], origin: '90% 30%', time: 0.5 } },
  ],
  // Books lean on one another and stand up again.
  library: [
    `${lines(['M4 4v16'], ['M8 8v12', 'b'], ['M12 6v14', 'c'])}<path d="m16 6 4 14" data-m="book"/>`,
    {
      book: { rotate: [0, -16, 4, 0], origin: 'bottom right', time: 0.62 },
      c: { y: [0, -1.6, 0], time: 0.42, delay: 0.06 },
      b: { y: [0, -1.6, 0], time: 0.42, delay: 0.12 },
    },
  ],
  compass: [
    '<circle cx="12" cy="12" r="10"/><path d="m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z" data-m="needle"/>',
    { needle: { rotate: [0, 150, 110, 200, 180], time: 0.95 } },
  ],
  headphones: [
    '<g data-m="group"><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/></g>',
    { group: { rotate: [0, -8, 7, -3, 0], origin: 'top center', time: 0.6 } },
  ],
  music: [
    '<g data-m="group"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></g>',
    { group: { rotate: [0, -9, 7, 0], y: [0, -1.4, 0, 0], time: 0.55 } },
  ],
  lyrics: [
    '<g data-m="group"><path d="m11 7.601-5.994 8.19a1 1 0 0 0 .1 1.298l.817.818a1 1 0 0 0 1.314.087L15.09 12"/><path d="M16.5 21.174C15.5 20.5 14.372 20 13 20c-2.058 0-3.928 2.356-6 2-2.072-.356-2.775-3.369-1.5-4.5"/><circle cx="16" cy="7" r="5"/></g>',
    { group: { rotate: [0, -12, 8, 0], origin: 'bottom left', time: 0.6 } },
  ],
  import: [
    '<path d="M8 5H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-4"/><g data-m="group"><path d="M12 3v12"/><path d="m8 11 4 4 4-4"/></g>',
    { group: { y: [0, -2.5, 1.4, 0], time: 0.55 } },
  ],
  pip: [
    '<path d="M21 9V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10c0 1.1.9 2 2 2h4"/><rect width="10" height="7" x="12" y="13" rx="2" data-m="card"/>',
    { card: { scale: [1, 0.72, 1.06, 1], origin: 'bottom right', time: 0.5 } },
  ],
  'list-plus': [
    `${lines(['M16 5H3'], ['M11 12H3'], ['M16 19H3'])}<g data-m="plus"><path d="M18 9v6"/><path d="M21 12h-6"/></g>`,
    { plus: { rotate: [0, 90], scale: [1, 1.18, 1], time: 0.42 } },
  ],
  'list-start': [
    `${lines(['M3 12h13'], ['M3 19h13'])}<path d="M3 5h6"/><g data-m="tip"><path d="m16 8-3-3 3-3"/><path d="M21 19V7a2 2 0 0 0-2-2h-6"/></g>`,
    { tip: slide },
  ],
  'list-end': [
    `${lines(['M16 5H3'], ['M16 12H3'])}<path d="M9 19H3"/><g data-m="tip"><path d="m16 16-3 3 3 3"/><path d="M21 5v12a2 2 0 0 1-2 2h-6"/></g>`,
    { tip: slide },
  ],
  'list-x': [
    `${lines(['M16 5H3'], ['M11 12H3'], ['M16 19H3'])}<g data-m="cross"><path d="m15.5 9.5 5 5"/><path d="m20.5 9.5-5 5"/></g>`,
    { cross: { rotate: [0, 90], time: 0.4 } },
  ],
  'to-bottom': [
    '<path d="M19 21H5"/><g data-m="group"><path d="M12 17V3"/><path d="m6 11 6 6 6-6"/></g>',
    { group: { y: [0, -2, 1, 0], time: 0.5 } },
  ],
  'to-top': [
    '<path d="M5 3h14"/><g data-m="group"><path d="m18 13-6-6-6 6"/><path d="M12 7v14"/></g>',
    { group: { y: [0, 2, -1, 0], time: 0.5 } },
  ],
  'repeat-one': [
    '<g data-m="group"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></g><path d="M11 10h1v4"/>',
    { group: { rotate: [0, 180], time: 0.5 } },
  ],
  panel: [`${frame}<path d="M15 3v18" data-m="line"/>`, { line: { x: [0, -2.6, 0], time: 0.45 } }],
  phone2: [
    '<g data-m="group"><rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/></g>',
    { group: { rotate: [0, -8, 8, -4, 0], time: 0.5 } },
  ],
  pipette: [
    '<g data-m="group"><path d="m12 9-8.414 8.414A2 2 0 0 0 3 18.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 3.828 21h1.344a2 2 0 0 0 1.414-.586L15 12"/><path d="m18 9 .4.4a1 1 0 1 1-3 3l-3.8-3.8a1 1 0 1 1 3-3l.4.4 3.4-3.4a1 1 0 1 1 3 3z"/></g>',
    { group: { x: [0, 1.6, -0.8, 0], y: [0, -1.6, 0.8, 0], time: 0.5 } },
  ],
  hash: [
    '<path d="M4 9h16"/><path d="M4 15h16"/><path d="M10 3 8 21" data-m="a"/><path d="m16 3-2 18" data-m="b"/>',
    { a: { x: [0, -1.4, 0], time: 0.4 }, b: { x: [0, 1.4, 0], time: 0.4 } },
  ],
  command: [
    '<g data-m="group"><path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3"/></g>',
    { group: { rotate: [0, 90], time: 0.5 } },
  ],
  enter: [
    '<g data-m="group"><path d="M20 4v7a4 4 0 0 1-4 4H4"/><path d="m9 10-5 5 5 5"/></g>',
    { group: { x: [0, -2, 0], time: 0.4 } },
  ],
  grip: [
    [5, 12, 19]
      .map((y) => `<circle cx="9" cy="${y}" r="1"/><circle cx="15" cy="${y}" r="1"/>`)
      .join(''),
    {},
  ],
  // These two of the kit are lower than the other icons, and look squashed beside them.
  tuning: [
    lines(
      ['M10 5H3'],
      ['M21 5h-7'],
      ['M14 3v4', 'a'],
      ['M8 12H3'],
      ['M21 12h-9'],
      ['M8 10v4', 'b'],
      ['M12 19H3'],
      ['M21 19h-5'],
      ['M16 17v4', 'c'],
    ),
    {
      a: { x: [0, -3, 0], time: 0.5 },
      b: { x: [0, 3, 0], time: 0.5, delay: 0.06 },
      c: { x: [0, -3, 0], time: 0.5, delay: 0.12 },
    },
  ],
  clip: [
    `${frame}<path d="M9 9.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997A1 1 0 0 1 9 14.996z" fill="currentColor" data-m="play"/>`,
    { play: { scale: [1, 0.7, 1.14, 1], time: 0.5 } },
  ],
  square: ['<rect width="18" height="18" x="3" y="3" rx="2"/>', {}],
} satisfies Record<string, Drawing>;

export type ExtraIconName = keyof typeof extra;

Object.assign(icons, extra);
