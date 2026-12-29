// Drawings and motion of the icons; icons.js moves them. Shapes: Lucide (ISC, MIT). Motion data: Animate UI (MIT, 38b91776), registry/icons;
// where marked, Lucide Animated by pqoqubbw (MIT, c7324af9), Line MD (MIT, 2ed22555) and Tabler (MIT, ab7315d6). See SOURCES.md.
// https://github.com/imskyleen/animate-ui/tree/38b917762e3b6059c06a7af703071ba11a89091e/apps/www/registry/icons
// An array plays through once and ends where it began; a single value is held while the pointer stays.
// A path of absolute points ("M6 9 12 15 18 9") keeps its corners when it flows into another icon (flow.js).

/* Two plates make a triangle, two bars or a square: the points of Line MD's play-filled-to-pause-transition, a little larger. */
const plates = (...sides) => `<g data-m="group" data-keep fill="currentColor" stroke-width="2.2"><path d="${sides.map(side => `M${side}Z`).join('')}"/></g>`
/* A bar with round ends as a rect, so its length can move in every browser. */
const bar = (x, top, bottom, name) => `<rect x="${x - .9}" y="${top - .9}" width="1.8" height="${+(bottom - top + 1.8).toFixed(2)}" rx=".9" fill="currentColor" stroke="none" data-m="${name}"/>`
const beat = (tops, bottoms) => ({top:tops.map(v => +(v - .9).toFixed(2)), height:bottoms.map((v, i) => +(v - tops[i] + 1.8).toFixed(2)), time:1.5, ease:'linear', loop:true})
const speaker = '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/>'
/* The same arrow turned: it flies the way it points, and one direction turns into another. */
const arrow = turn => `<g${turn ? ` data-turn="${turn}" transform="rotate(${turn} 12 12)"` : ''}><g data-m="group"><path d="M12 19 19 12 12 5"/><path d="M5 12 19 12"/></g></g>`
const forward = {group:{x:'25%', time:.3}}
const skip = way => ({go:{x:[0, 5 * way, -6 * way, .7 * way, 0], scale:[1, .45, .45, 1, 1], opacity:[1, 0, 0, 1, 1], at:[0, .24, .25, .62, 1], time:.46, ease:'cubic-bezier(.3, .3, .5, 1)'},
  bar:{x:[0, 0, 1.3 * way, 0], at:[0, .1, .34, 1], time:.46, ease:'ease-out'}})
const tray = '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>'
const person = '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" data-m="path"/><circle cx="9" cy="7" r="4" data-m="circle"/>'
const nod = {path:{y:[0, 2, -2, 0], time:.6}, circle:{y:[0, 4, -2, 0], time:.6}}
const armour = '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>'
const ring = '<circle cx="12" cy="12" r="10"/>'
/* A mark that draws itself, stroke after stroke. */
const mark = (...lines) => lines.map((d, i) => `<path d="${d}" data-m="mark${i || ''}"/>`).join('')
const marked = {mark:{draw:[0, 1], opacity:[0, 1], time:.5}, mark1:{draw:[0, 1], opacity:[0, 1], time:.4, delay:.2}}
/* The holes of a notebook. */
const rings = '<path d="M2 6h4"/><path d="M2 10h4"/><path d="M2 14h4"/><path d="M2 18h4"/>'
const pop = {group:{scale:[1, .92, 1.06, 1], time:.6}}

/* The file only declares: a call that runs when it is read would keep all the drawings in the bundle of a project that takes one function of the kit. */
const drawn = () => ({
  arrow:[arrow(0), forward],
  bell:['<g data-m="group"><path d="M10.268 21a2 2 0 0 0 3.464 0" data-m="path1"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/></g>',
    {group:{rotate:[0, 20, -10, 10, -5, 3, 0], origin:'top center', time:.9}, path1:{x:[0, -6, 5, -5, 4, -3, 2, 0], time:1.1}}],
  bot:['<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2" data-m="path4"/><path d="M9 13v2" data-m="path5"/>',
    {path4:{x:[0, -1.5, 1.5, 0], y:[0, 1.5, 1.5, 0], time:1.3}, path5:{x:[0, -1.5, 1.5, 0], y:[0, 1.5, 1.5, 0], time:1.3}}],
  check:['<path d="M4 12 9 17 20 6" data-m="path"/>',
    {path:{draw:[0, 1], opacity:[0, 1], scale:[1, 1.1, 1], time:.6}}],
  chevron:['<path d="M6 9 12 15 18 9" data-m="path"/>',
    {path:{rotate:180, spring:[300, 25]}}, 'open'],
  clock:['<circle cx="12" cy="12" r="10"/><line x1="12" y1="12" x2="16" y2="14" data-m="line1"/><line x1="12" y1="6" x2="12" y2="12" data-m="line2"/>',
    {line1:{rotate:[0, 20, 0], origin:'top left', time:.6}, line2:{rotate:360, origin:'bottom left', time:.6}}],
  copy:['<rect width="14" height="14" x="8" y="8" rx="2" data-m="rect"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" data-m="path"/>',
    {rect:{y:-3, x:-3, time:.3}, path:{y:3, x:3, time:.3}}],
  dashboard:['<rect width="7" height="9" x="3" y="3" rx="1" data-m="rect1"/><rect width="7" height="5" x="14" y="3" rx="1" data-m="rect2"/><rect width="7" height="9" x="14" y="12" rx="1" data-m="rect3"/><rect width="7" height="5" x="3" y="16" rx="1" data-m="rect4"/>',
    {rect1:{height:5, time:.3}, rect2:{height:9, time:.3}, rect3:{height:5, y:4, time:.3}, rect4:{height:9, y:-4, time:.3}}],
  download:[tray + '<g data-m="group"><path d="M7 10 12 15 17 10"/><path d="M12 3 12 15"/></g>',
    {group:{y:2, time:.3}}],
  ellipsis:['<g data-m="group"><circle cx="19" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></g>',
    {group:{rotate:180, spring:[60, 10]}}],
  heart:['<g data-m="group"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></g>',
    {group:{scale:[1, .9, 1.2, 1], time:.6}}],
  lock:['<g data-m="group"><rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4" data-m="path"/></g>',
    {group:{rotate:[0, -5, 7, 0], scale:[1, .9, 1, 1], time:1.2}, path:{draw:[1, .8, 1, 1], time:1.2}}],
  logout:['<g data-m="group"><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></g><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>',
    {group:{x:2, time:.3}}],
  menu:['<path d="M4 6 20 6" data-m="line1"/><path d="M4 18 20 18" data-m="line3"/><path d="M4 12 20 12" data-m="line2"/>',
    {line1:{rotate:-45, x:-2.35, y:.35, origin:'top right', spring:[200, 20]}, line2:{opacity:0, time:.2}, line3:{rotate:45, x:-2.35, y:-.35, origin:'bottom right', spring:[200, 20]}}, 'open'],
  message:['<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" data-m="path"/>',
    {path:{rotate:[0, 8, -8, 2, 0], origin:'bottom left', at:[0, .4, .6, .8, 1], time:.8}}],
  moon:['<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" data-m="path"/>',
    {path:{rotate:[0, -30, 400, 360], at:[0, .25, .75, 1], time:1.2}}],
  pause:[plates('9.4 19 6.8 19 6.8 5 9.4 5', '14.6 5 17.2 5 17.2 19 14.6 19'), {group:{scale:[1, .86, 1.06, 1], time:.5}}],
  pin:['<g data-m="group"><line x1="12" y1="17.1" x2="12" y2="22"/><path d="M9,10.8c0,.8-.4,1.5-1.1,1.8l-1.8.9c-.7.3-1.1,1-1.1,1.8v.8c0,.6.4,1,1,1h12c.6,0,1-.4,1-1v-.8c0-.8-.4-1.5-1.1-1.8l-1.8-.9c-.7-.3-1.1-1-1.1-1.8v-3.8c0-.6.4-1,1-1,1.1,0,2-.9,2-2s-.9-2-2-2h-8c-1.1,0-2,.9-2,2s.9,2,2,2,1,.4,1,1v3.8Z"/></g>',
    {group:{scale:[1, .75, 1, 1], rotate:[0, 30, -15, 0], y:[0, -6, 0, 0], origin:'bottom center', time:1}}],
  play:[plates('13 15.8 6.8 19.6 6.8 4.4 13 8.2', '13 8.2 19.2 12 19.2 12 13 15.8'), {group:{scale:[1, .86, 1.06, 1], time:.5}}],
  plus:['<path d="M12 5 12 19" data-m="line1"/><path d="M5 12 19 12" data-m="line2"/>',
    {line1:{rotate:90, time:.4, delay:.1}, line2:{rotate:90, time:.4}}],
  refresh:['<g data-m="group"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></g>',
    {group:{rotate:45, spring:[150, 25]}}],
  search:['<g data-m="group"><path d="M16.66 16.66 21 21"/><circle cx="11" cy="11" r="8"/></g>',
    {group:{rotate:[0, 17, -10, 5, -1, 0], origin:'bottom right', time:.8}}],
  send:['<g data-m="group"><path d="M14.5,21.7c.1.3.4.4.7.3.1,0,.2-.2.3-.3L22,2.7c0-.3,0-.5-.3-.6-.1,0-.2,0-.3,0L2.3,8.5c-.3,0-.4.4-.3.6,0,.1.2.2.3.3l7.9,3.2c.5.2.9.6,1.1,1.1l3.2,7.9Z"/><path d="M21.9,2.1l-10.9,10.9"/></g>',
    {group:{scale:[1, .8, 1, 1, 1], x:[0, '-10%', '100%', '-125%', 0], y:[0, '10%', '-100%', '125%', 0], at:[0, .25, .5, .5, 1], time:1.2}}],
  // Tabler: a gear with round teeth. A quarter turn on a spring looks the same when it stops.
  settings:['<g data-m="group"><path d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 0 0-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 0 0-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 0 0-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 0 0-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 0 0 1.066-2.573c-.94-1.543.826-3.31 2.37-2.37c1 .608 2.296.07 2.572-1.065"/></g><circle cx="12" cy="12" r="3"/>',
    {group:{rotate:90, spring:[90, 12]}}],
  star:['<g data-m="group"><path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/></g>',
    {group:{scale:[1, .9, 1.2, 1], time:.6}}],
  sun:['<g data-turn="90" transform="rotate(90 12 12)"><circle cx="12" cy="12" r="4"/><line x1="12" y1="2" x2="12" y2="4" data-m="r0"/><line x1="17.7" y1="6.3" x2="19.1" y2="4.9" data-m="r1"/><line x1="20" y1="12" x2="22" y2="12" data-m="r2"/><line x1="17.7" y1="17.7" x2="19.1" y2="19.1" data-m="r3"/><line x1="12" y1="20" x2="12" y2="22" data-m="r4"/><line x1="6.3" y1="17.7" x2="4.9" y2="19.1" data-m="r5"/><line x1="4" y1="12" x2="2" y2="12" data-m="r6"/><line x1="6.3" y1="6.3" x2="4.9" y2="4.9" data-m="r7"/></g>',
    {r0:{opacity:[0, 1], draw:[0, 1], time:.6}, r1:{opacity:[0, 1], draw:[0, 1], time:.6, delay:.15}, r2:{opacity:[0, 1], draw:[0, 1], time:.6, delay:.3}, r3:{opacity:[0, 1], draw:[0, 1], time:.6, delay:.45}, r4:{opacity:[0, 1], draw:[0, 1], time:.6, delay:.6}, r5:{opacity:[0, 1], draw:[0, 1], time:.6, delay:.75}, r6:{opacity:[0, 1], draw:[0, 1], time:.6, delay:.9}, r7:{opacity:[0, 1], draw:[0, 1], time:.6, delay:1.05}}],
  trash:['<g data-m="group"><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><path d="M3 6h18"/></g><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" data-m="path3"/><line x1="10" x2="10" y1="11" y2="17" data-m="line1"/><line x1="14" x2="14" y1="11" y2="17" data-m="line2"/>',
    {group:{y:-1, time:.3}, path3:{y:1, d:'M19 8v12c0 1-1 2-2 2H7c-1 0-2-1-2-2V8', time:.3}, line1:{y:1, time:.3}, line2:{y:1, time:.3}}],
  upload:[tray + '<g data-m="group"><path d="M7 8 12 3 17 8"/><path d="M12 3 12 15"/></g>',
    {group:{y:-2, time:.3}}],
  user:['<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" data-m="path"/><circle cx="12" cy="7" r="4" data-m="circle"/>',
    {path:{y:[0, 2, -2, 0], time:.6}, circle:{y:[0, 4, -2, 0], time:.6}}],
  users:['<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" data-m="path1"/><path d="M16 3.128a4 4 0 0 1 0 7.744" data-m="path2"/><path d="M22 21v-2a4 4 0 0 0-3-3.87" data-m="path3"/><circle cx="9" cy="7" r="4" data-m="circle"/>',
    {path1:{y:[0, 2, -2, 0], time:.6, delay:.1}, path2:{y:[0, 4, -2, 0], time:.6}, path3:{y:[0, 2, -2, 0], time:.6}, circle:{y:[0, 4, -2, 0], time:.6, delay:.1}}],
  volume:[speaker + '<path d="M16 9a5 5 0 0 1 0 6" data-m="path1"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728" data-m="path2"/>',
    {path1:{opacity:[1, 0, 0, 1], scale:[1, 0, 0, 1], at:[0, .33, .67, 1], time:.6}, path2:{opacity:[1, 0, 0, 1], scale:[1, 0, 0, 1], at:[0, .33, .67, 1], time:.6, delay:.2}}],
  x:['<path d="M18 6 6 18" data-m="line1"/><path d="M6 6 18 18" data-m="line2"/>',
    {line1:{rotate:90, time:.4}, line2:{rotate:90, time:.4, delay:.1}}],

  /* Music. next, prev, shuffle, repeat and queue move by our own keyframes, there is no source for them. */
  // The triangle goes into the bar and the next one comes after it. Before the press nothing has been skipped, so they wait for it.
  next:['<path d="M21 4v16" data-m="bar"/><path d="M6.029 4.285A2 2 0 0 0 3 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z" fill="currentColor" data-m="go"/>', skip(1), 'press'],
  prev:['<path d="M3 20V4" data-m="bar"/><path d="M17.971 4.285A2 2 0 0 1 21 6v12a2 2 0 0 1-3.029 1.715l-9.997-5.998a2 2 0 0 1-.003-3.432z" fill="currentColor" data-m="go"/>', skip(-1), 'press'],
  shuffle:['<path d="m18 14 4 4-4 4" data-m="tip"/><path d="m18 2 4 4-4 4" data-m="tip"/><path d="M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22" data-m="long"/><path d="M2 6h1.972a4 4 0 0 1 3.6 2.2" data-m="near"/><path d="M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45" data-m="far"/>',
    {tip:{x:[0, -3, 0], opacity:[1, 0, 1], time:.7}, long:{draw:[0, 1], time:.7}, near:{draw:[0, 1], time:.3}, far:{opacity:[0, 0, 1], time:.7}}],
  repeat:['<g data-m="group"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></g>',
    {group:{rotate:180, spring:[90, 13]}}],
  queue:['<path d="M16 5H3" data-m="a"/><path d="M11 12H3" data-m="b"/><path d="M11 19H3" data-m="c"/><g data-m="note"><path d="M21 16V5"/><circle cx="18" cy="16" r="3"/></g>',
    {a:{draw:[0, 1], time:.5}, b:{draw:[0, 1], time:.4, delay:.1}, c:{draw:[0, 1], time:.4, delay:.2}, note:{y:[0, -3, 0, -1.2, 0], time:.8}}],
  wave:[[[2, 10, 13], [6, 6, 17], [10, 3, 21], [14, 8, 15], [18, 5, 18], [22, 10, 13]].map(([x, top, bottom], i) => bar(x, top, bottom, 'line' + (i + 1))).join(''),
    {line1:beat([10, 5, 8, 6, 10], [13, 18, 15, 17, 13]), line2:beat([6, 2, 10, 6], [17, 22, 13, 17]), line3:beat([3, 6, 3, 8, 3], [21, 17, 21, 15, 21]),
      line4:beat([8, 4, 7, 2, 8], [15, 19, 16, 22, 15]), line5:beat([5, 10, 4, 8, 5], [18, 13, 19, 15, 18]), line6:beat([10, 8, 5, 10], [13, 15, 18, 13])}],
  // A record at 33 1/3 turns a minute.
  disc:['<g data-m="group"><circle cx="12" cy="12" r="10"/><path d="M6 12c0-1.7.7-3.2 1.8-4.2"/><circle cx="12" cy="12" r="2"/><path d="M18 12c0 1.7-.7 3.2-1.8 4.2"/></g>',
    {group:{rotate:[0, 360], time:1.8, ease:'linear', loop:true}}],
  mute:[speaker + '<path d="m16 9 6 6" data-m="a"/><path d="m22 9-6 6" data-m="b"/>',
    {a:{draw:[0, 1], time:.3}, b:{draw:[0, 1], time:.3, delay:.15}}],

  /* Conversations. mic, phone, clip, smile: Lucide Animated. */
  mic:['<path d="M12 19v3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><rect x="9" y="2" width="6" height="13" rx="3" data-m="capsule"/>',
    {capsule:{y:[0, -3, 0, -2, 0], time:.6}}],
  phone:['<g data-m="group"><path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384"/></g>',
    {group:{rotate:[0, 10, 20, -10, 10, 0], scale:[1, 1.05, 1.1, 1.05, 1, 1], time:.9}}],
  clip:['<path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551" data-m="path"/>',
    {path:{draw:[0, 1], time:.7}}],
  // The face leans in, the smile widens and one eye winks.
  smile:['<g data-m="face"><circle cx="12" cy="12" r="10"/><path d="M9 8.7v.9" data-m="left" stroke-width="2.1"/><path d="M15 8.7v.9" data-m="right" stroke-width="2.1"/><path d="M8 14s1.5 2 4 2 4-2 4-2" data-m="mouth"/></g>',
    {face:{rotate:[0, -9, -9, 5, 0], scale:[1, 1.08, 1.08, 1.03, 1], at:[0, .28, .6, .82, 1], time:1}, left:{y:[0, -.8, -.8, 0, 0], at:[0, .28, .6, .82, 1], time:1},
      right:{scale:['1 1', '1.5 .25', '1.5 .25', '1 1.1', '1 1'], at:[0, .3, .58, .8, 1], time:1},
      mouth:{d:['M8 14s1.5 2 4 2 4-2 4-2', 'M7 13.2s2 4 5 4 5-4 5-4', 'M7 13.2s2 4 5 4 5-4 5-4', 'M8 14s1.5 2 4 2 4-2 4-2'], at:[0, .3, .65, 1], time:1}}],
  thumb:['<g data-m="group"><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88"/><path d="M7 10v12"/></g>',
    {group:{rotate:[0, -20, -12, 0], origin:'bottom left', time:.6}}],
  reply:['<path d="M20 18v-2a4 4 0 0 0-4-4H4" data-m="tail"/><path d="m9 17-5-5 5-5" data-m="head"/>',
    {tail:{x:[0, -2, 0], time:.5}, head:{x:[0, -3, 0], time:.5}}],
  checks:['<g data-m="group"><path d="m2 12 5 5L18 6" data-m="path1"/><path d="m13 16 1.5 1.5L22 10" data-m="path2"/></g>',
    {group:{scale:[1, 1.1, 1], time:.8}, path1:{draw:[0, 1], opacity:[0, 1], time:.6}, path2:{draw:[0, 1], opacity:[0, 1], time:.6, delay:.2}}],
  typing:['<g><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>' + [8, 12, 16].map((x, i) => bar(x, 12, 12, 'dot' + (i + 1))).join('') + '</g>',
    Object.fromEntries([1, 2, 3].map(n => ['dot' + n, {y:[0, -2.4, 0, 0], at:[0, .25, .5, 1], time:1.1, delay:(n - 1) * .14}]))],

  /* Everyday. home, link, bookmark: Lucide Animated. */
  sliders:['<path d="M14 17H5" data-m="line1"/><path d="M19 7h-9" data-m="line2"/><circle cx="17" cy="17" r="3" fill="currentColor" data-m="knob1"/><circle cx="7" cy="7" r="3" fill="currentColor" data-m="knob2"/>',
    {line1:{x:5, spring:[160, 15]}, line2:{x:-5, spring:[160, 15]}, knob1:{x:-10, spring:[160, 15]}, knob2:{x:10, spring:[160, 15]}}],
  home:['<path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" data-m="door"/>',
    {door:{draw:[0, 1], opacity:[0, 1], time:.6}}],
  calendar:['<path d="M8 2v3" data-m="a"/><path d="M16 2v3" data-m="b"/><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18" data-m="line"/>',
    {a:{y:[0, -1.6, 0], time:.4}, b:{y:[0, -1.6, 0], time:.4, delay:.12}, line:{draw:[0, 1], time:.5, delay:.1}}],
  eye:['<g data-m="group"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></g>',
    {group:{scale:['1 1', '1 .1', '1 1'], time:.45}}],
  link:['<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" data-m="a"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" data-m="b"/>',
    {a:{x:[0, 1.6, 0], y:[0, -1.6, 0], rotate:[0, -5, 0], time:.6}, b:{x:[0, -1.6, 0], y:[0, 1.6, 0], rotate:[0, -5, 0], time:.6}}],
  bookmark:['<path d="M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z" data-m="path"/>',
    {path:{scale:['1 1', '.9 1.2', '1.1 .9', '.95 1.05', '1 1'], time:.6}}],
  undo:['<g data-m="group"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11"/></g>',
    {group:{rotate:[0, -24, 5, 0], time:.7}}],
  redo:['<g data-m="group"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5 5.5 5.5 0 0 0 9.5 20H13"/></g>',
    {group:{rotate:[0, 24, -5, 0], time:.7}}],
  place:['<g data-m="group"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></g>',
    {group:{y:[0, -5, 0, -1.8, 0], time:.8}}],
  image:['<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2" data-m="sun"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" data-m="hill"/>',
    {sun:{y:[6, -1, 0], opacity:[0, 1, 1], time:.8}, hill:{draw:[0, 1], time:.6}}],

  /* Directions and signs. All of them are lines, so any one flows into any other. */
  'arrow-left':[arrow(180), forward],
  'arrow-up':[arrow(270), forward],
  'arrow-down':[arrow(90), forward],
  'arrow-out':[arrow(315), forward],
  'chevron-up':['<path d="M6 15 12 9 18 15" data-m="path"/>', {path:{y:[0, -3, 0], time:.5}}],
  'chevron-left':['<path d="M15 18 9 12 15 6" data-m="path"/>', {path:{x:[0, -3, 0], time:.5}}],
  'chevron-right':['<path d="M9 18 15 12 9 6" data-m="path"/>', {path:{x:[0, 3, 0], time:.5}}],
  minus:['<path d="M5 12 19 12" data-m="path"/>', {path:{scale:['1 1', '.6 1', '1 1'], time:.5}}],
  stop:[plates('12 17.4 6.6 17.4 6.6 6.6 12 6.6', '12 6.6 17.4 6.6 17.4 17.4 12 17.4'), {group:{scale:[1, .86, 1.06, 1], time:.5}}],

  /* States. The ring of the loader closes and the answer draws itself. */
  loader:['<g data-m="group"><circle cx="12" cy="12" r="10" data-arc=".7" pathLength="1" stroke-dasharray=".7 1"/></g>',
    {group:{rotate:[0, 360], time:1, ease:'linear', loop:true}}],
  'circle-check':[ring + mark('M8 12 10.5 14.5 16 9'), marked],
  'circle-x':[ring + mark('M15 9 9 15', 'M9 9 15 15'), marked],
  'circle-plus':[ring + mark('M12 8 12 16', 'M8 12 16 12'), marked],
  'circle-minus':[ring + mark('M8 12 16 12'), marked],
  'circle-alert':[ring + mark('M12 7.5 12 12.5', 'M12 16.3 12 16.31'), {mark:{y:[0, -1.5, 0, -.8, 0], time:.7}, mark1:{scale:[1, 1.5, 1], time:.7}}],
  'circle-info':[ring + mark('M12 16.5 12 11.5', 'M12 7.7 12 7.71'), {mark:{y:[0, -1.2, 0], time:.6}, mark1:{y:[0, -2, 0], time:.6, delay:.08}}],
  'circle-help':[ring + '<path d="M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5" data-m="mark"/><path d="M12 17 12 17.01"/>', marked],
  alert:['<g data-m="group"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></g>',
    {group:{rotate:[0, -7, 7, -4, 0], origin:'bottom center', time:.7}}],
  downloaded:[tray + '<path d="M7 8.5 11 12.5 17.5 5" data-m="mark"/>', marked],
  unlock:['<g data-m="group"><rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1" data-m="path"/></g>',
    {group:{rotate:[0, 5, -4, 0], time:.7}, path:{y:[0, -1.2, 0], time:.7}}],
  shield:['<g data-m="group">' + armour + '</g>', pop],
  'shield-check':['<g data-m="group">' + armour + mark('M9 12 11 14 15 10') + '</g>', {...marked, ...pop}],
  'user-plus':[person + mark('M19 8 19 14', 'M16 11 22 11'), {...nod, ...marked}],
  'user-check':[person + mark('M16 11 18 13 22 9'), {...nod, ...marked}],
  'user-x':[person + mark('M22 8 17 13', 'M17 8 22 13'), {...nod, ...marked}],

  /* Views of an app. The same parts, laid out differently. */
  expand:['<path d="M8 3H5a2 2 0 0 0-2 2v3" data-m="a"/><path d="M21 8V5a2 2 0 0 0-2-2h-3" data-m="b"/><path d="M3 16v3a2 2 0 0 0 2 2h3" data-m="c"/><path d="M16 21h3a2 2 0 0 0 2-2v-3" data-m="d"/>',
    {a:{x:-1.5, y:-1.5, spring:[250, 18]}, b:{x:1.5, y:-1.5, spring:[250, 18]}, c:{x:-1.5, y:1.5, spring:[250, 18]}, d:{x:1.5, y:1.5, spring:[250, 18]}}],
  collapse:['<path d="M8 3v3a2 2 0 0 1-2 2H3" data-m="a"/><path d="M21 8h-3a2 2 0 0 1-2-2V3" data-m="b"/><path d="M3 16h3a2 2 0 0 1 2 2v3" data-m="c"/><path d="M16 21v-3a2 2 0 0 1 2-2h3" data-m="d"/>',
    {a:{x:1.2, y:1.2, spring:[250, 18]}, b:{x:-1.2, y:1.2, spring:[250, 18]}, c:{x:1.2, y:-1.2, spring:[250, 18]}, d:{x:-1.2, y:-1.2, spring:[250, 18]}}],
  sidebar:['<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3 9 21"/><path d="M16 15 13 12 16 9" data-m="tip"/>', {tip:{x:[0, -1.5, 0], time:.5}}],
  'sidebar-open':['<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3 9 21"/><path d="M14 15 17 12 14 9" data-m="tip"/>', {tip:{x:[0, 1.5, 0], time:.5}}],
  grid:[[[3, 3], [3, 14], [14, 3], [14, 14]].map(([x, y], i) => `<rect width="7" height="7" x="${x}" y="${y}" rx="1" data-m="r${i}"/>`).join(''),
    {r0:{scale:[1, .8, 1], time:.5}, r2:{scale:[1, .8, 1], time:.5, delay:.07}, r3:{scale:[1, .8, 1], time:.5, delay:.14}, r1:{scale:[1, .8, 1], time:.5, delay:.21}}],
  rows:['<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/><path d="M14 4 21 4" data-m="a"/><path d="M14 15 21 15" data-m="c"/><path d="M14 9 21 9" data-m="b"/><path d="M14 20 21 20" data-m="d"/>',
    {a:{draw:[0, 1], time:.4}, b:{draw:[0, 1], time:.4, delay:.08}, c:{draw:[0, 1], time:.4, delay:.16}, d:{draw:[0, 1], time:.4, delay:.24}}],
  sort:['<g data-m="tip"><path d="M3 16 7 20 11 16"/><path d="M7 4 7 20"/></g><path d="M11 4 21 4"/><path d="M11 8 18 8"/><path d="M11 12 15 12"/>', {tip:{y:[0, 2, 0], time:.5}}],
  'sort-up':['<g data-m="tip"><path d="M3 8 7 4 11 8"/><path d="M7 4 7 20"/></g><path d="M11 12 15 12"/><path d="M11 16 18 16"/><path d="M11 20 21 20"/>', {tip:{y:[0, -2, 0], time:.5}}],
  folder:['<g data-m="group"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></g>',
    {group:{rotate:[0, -6, 4, -2, 0], origin:'bottom center', time:.6}}],
  'folder-open':['<g data-m="group"><path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/></g>',
    {group:{rotate:[0, -8, 6, -4, 0], time:.6}}],

  /* Numbers. Drawing of charts, the pie and the needle: Lucide Animated. */
  chart:['<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M8 17v-3" data-m="a"/><path d="M13 17V5" data-m="b"/><path d="M18 17V9" data-m="c"/>',
    {a:{draw:[0, 1], opacity:[0, 1], time:.4}, b:{draw:[0, 1], opacity:[0, 1], time:.5, delay:.1}, c:{draw:[0, 1], opacity:[0, 1], time:.5, delay:.2}}],
  'chart-line':['<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m7 13 3-3 4 4 5-5" data-m="line"/>', {line:{draw:[0, 1], opacity:[0, 1], time:.7}}],
  trend:['<g data-m="group"><path d="M16 7 22 7 22 13"/><path d="M2 17 8.5 10.5 13.5 15.5 22 7" data-m="line"/></g>', {group:{x:[0, 1.5, 0], y:[0, -1.5, 0], time:.7}, line:{draw:[0, 1], time:.7}}],
  'trend-down':['<g data-m="group"><path d="M16 17 22 17 22 11"/><path d="M2 7 8.5 13.5 13.5 8.5 22 17" data-m="line"/></g>', {group:{x:[0, 1.5, 0], y:[0, 1.5, 0], time:.7}, line:{draw:[0, 1], time:.7}}],
  pie:['<path d="M21.21 15.89A10 10 0 1 1 8 2.83"/><path d="M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z" data-m="slice"/>',
    {slice:{x:1.2, y:-1.2, spring:[250, 15]}}],
  activity:['<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2" data-m="path"/>', {path:{draw:[0, 1], opacity:[.2, 1], time:.9}}],
  gauge:['<path d="M3.34 19a10 10 0 1 1 17.32 0"/><path d="m12 14 4-4" data-m="needle"/>', {needle:{rotate:52, origin:'bottom left', spring:[110, 9]}}],
  table:['<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18" data-m="a"/><path d="M9 3v18" data-m="b"/>', {a:{draw:[0, 1], time:.5}, b:{draw:[0, 1], time:.5, delay:.12}}],
  filter:['<g data-m="group"><path d="M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z"/></g>',
    {group:{scale:['1 1', '1.08 .88', '.94 1.08', '1 1'], origin:'top center', time:.6}}],
  database:['<path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0" data-m="a"/><ellipse cx="12" cy="5" rx="9" ry="3" data-m="b"/>', {a:{y:[0, -2, 0], time:.6, delay:.08}, b:{y:[0, -1.6, 0], time:.6}}],

  /* Machines and tools. cpu, server, terminal, branch, rocket, key, layers, history, timer, wrench, keyboard, palette: Lucide Animated, some slower. */
  server:['<g data-m="top"><rect width="20" height="8" x="2" y="2" rx="2"/><path d="M6 6h.01"/></g><g data-m="low"><rect width="20" height="8" x="2" y="14" rx="2"/><path d="M6 18h.01"/></g>',
    {top:{y:[0, 12, 12, 0], at:[0, .4, .6, 1], time:1.2}, low:{y:[0, -12, -12, 0], at:[0, .4, .6, 1], time:1.2}}],
  cpu:['<path d="M12 20v2" data-m="v"/><path d="M12 2v2" data-m="v"/><path d="M17 20v2" data-m="v"/><path d="M17 2v2" data-m="v"/><path d="M7 20v2" data-m="v"/><path d="M7 2v2" data-m="v"/><path d="M2 12h2" data-m="h"/><path d="M2 17h2" data-m="h"/><path d="M2 7h2" data-m="h"/><path d="M20 12h2" data-m="h"/><path d="M20 17h2" data-m="h"/><path d="M20 7h2" data-m="h"/><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="8" y="8" width="8" height="8" rx="1" data-m="core"/>',
    {v:{scale:['1 1', '1 1.6', '1 1'], time:.6}, h:{scale:['1 1', '1.6 1', '1 1'], time:.6}, core:{scale:[1, .86, 1], time:.6}}],
  disk:['<path d="M2.212 11.577a2 2 0 0 0-.212.896V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5.527a2 2 0 0 0-.212-.896L18.55 5.11A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><path d="M21.946 12.013H2.054"/><path d="M6 16h.01" data-m="a"/><path d="M10 16h.01" data-m="b"/>',
    {a:{opacity:[1, .1, 1, .1, 1], time:.8}, b:{opacity:[1, .1, 1, .1, 1], time:.8, delay:.15}}],
  terminal:['<path d="M4 17 10 11 4 5"/><path d="M12 19 20 19" data-m="cursor"/>', {cursor:{opacity:[1, 0, 1], time:.9, loop:true}}],
  code:['<path d="M18 16 22 12 18 8" data-m="right"/><path d="M6 8 2 12 6 16" data-m="left"/><path d="m14.5 4-5 16"/>', {right:{x:1.5, spring:[250, 15]}, left:{x:-1.5, spring:[250, 15]}}],
  bug:['<g data-m="group"><path d="M12 20v-9"/><path d="M14 7a4 4 0 0 1 4 4v3a6 6 0 0 1-12 0v-3a4 4 0 0 1 4-4z"/><path d="M14.12 3.88 16 2"/><path d="M21 21a4 4 0 0 0-3.81-4"/><path d="M21 5a4 4 0 0 1-3.55 3.97"/><path d="M22 13h-4"/><path d="M3 21a4 4 0 0 1 3.81-4"/><path d="M3 5a4 4 0 0 0 3.55 3.97"/><path d="M6 13H2"/><path d="m8 2 1.88 1.88"/><path d="M9 7.13V6a3 3 0 1 1 6 0v1.13"/></g>',
    {group:{rotate:[0, -9, 9, -6, 4, 0], y:[0, -1, 0, -1, 0, 0], time:.8}}],
  branch:['<circle cx="6" cy="18" r="3"/><path d="M6 15V3" data-m="a"/><path d="M6 15a9 9 0 0 1 9-9" data-m="b"/><circle cx="18" cy="6" r="3" data-m="c"/>', {a:{draw:[0, 1], time:.35}, b:{draw:[0, 1], time:.45, delay:.15}, c:{scale:[0, 0, 1.15, 1], at:[0, .4, .8, 1], time:.8}}],
  package:['<g data-m="group"><path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12" data-m="a"/><path d="M3.29 7 12 12 20.71 7" data-m="b"/></g>',
    {group:{y:[0, -1.5, 0], time:.6}, a:{draw:[0, 1], time:.6}, b:{draw:[0, 1], time:.6}}],
  puzzle:['<g data-m="group"><path d="M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z"/></g>',
    {group:{rotate:[0, 14, -4, 0], scale:[1, .92, 1.04, 1], time:.7}}],
  rocket:['<g data-m="group"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09" data-m="fire"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/><path d="M9 12a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.4 22.4 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 .05 5 .05"/></g>',
    {group:{x:[0, 1.6, .8, 1.8, 0], y:[0, -1.6, -2, -1.2, 0], time:1.1}, fire:{scale:[1, 1.35, .8, 1.25, 1], origin:'top right', time:1.1}}],
  gamepad:['<g data-m="group"><path d="M6 11h4"/><path d="M8 9v4"/><path d="M15 12h.01" data-m="a"/><path d="M18 10h.01" data-m="b"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59l-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258q-.01-.075-.017-.151A4 4 0 0 0 17.32 5"/></g>',
    {group:{rotate:[0, -9, 9, -4, 0], time:.8}, a:{opacity:[1, .1, 1], time:.4, delay:.15}, b:{opacity:[1, .1, 1], time:.4, delay:.35}}],
  trophy:['<g data-m="group"><path d="M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2"/><path d="M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2"/><path d="M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3"/><path d="M4 22h16"/><path d="M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z"/><path d="M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3"/></g>',
    {group:{scale:['1 1', '1.06 .9', '.95 1.06', '1 1'], origin:'bottom center', time:.7}}],
  power:['<path d="M18.4 6.6a9 9 0 1 1-12.77.04" data-m="ring"/><path d="M12 2v10" data-m="line"/>', {ring:{draw:[0, 1], time:.7}, line:{y:[0, -1.5, 0], time:.5}}],
  key:['<g data-m="group"><path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/></g>',
    {group:{rotate:[0, -30, -20, -24, 0], origin:'75% 30%', time:.9}}],
  globe:[ring + '<path d="M2 12h20"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" data-m="line"/>', {line:{scale:['1 1', '-1 1'], time:.9}}],
  wifi:['<path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0" data-m="a"/><path d="M5 12.859a10 10 0 0 1 14 0" data-m="b"/><path d="M2 8.82a15 15 0 0 1 20 0" data-m="c"/>',
    {a:{opacity:[1, 0, 1], time:.6}, b:{opacity:[1, 0, 0, 1], time:.8}, c:{opacity:[1, 0, 0, 0, 1], time:1}}],
  cloud:['<g data-m="group"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9"/></g>', {group:{x:[0, 1.8, -1.2, 0], time:1}}],
  monitor:['<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8" data-m="foot"/><path d="M12 17v4"/>', {foot:{scale:['1 1', '1.5 1', '1 1'], time:.6}}],
  window:['<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M2 8h20"/><path d="M14 4v4" data-m="a"/><path d="M18 4v4" data-m="b"/>', {a:{x:[0, -2, 0], time:.6}, b:{x:[0, -1, 0], time:.6}}],
  keyboard:['<rect width="20" height="16" x="2" y="4" rx="2"/><path d="M7 16h10"/>' + [[6, 8], [10, 8], [14, 8], [18, 8], [8, 12], [12, 12], [16, 12]].map(([x, y], i) => `<path d="M${x} ${y}h.01" data-m="k${i}"/>`).join(''),
    Object.fromEntries([3, 0, 5, 1, 6, 2, 4].map((order, i) => ['k' + i, {opacity:[1, .1, 1], time:.3, delay:order * .09}]))],
  layers:['<path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" data-m="low"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" data-m="mid"/><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/>',
    {low:{y:[0, -9, 1, 0], time:.9}, mid:{y:[0, -4.5, .5, 0], time:.9}}],
  history:['<g data-m="group"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></g><path d="M12 7v5l4 2" data-m="hands"/>', {group:{rotate:-45, spring:[180, 15]}, hands:{rotate:[0, -30, 0], origin:'top left', time:.7}}],
  timer:['<path d="M10 2h4" data-m="button"/><circle cx="12" cy="14" r="8"/><path d="m12 14 3-3" data-m="hand"/>', {hand:{rotate:[0, 360], origin:'bottom left', time:.9}, button:{y:[0, 1, 0], time:.35}}],
  wrench:['<g data-m="group"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z"/></g>',
    {group:{rotate:[0, 12, -14, 4, 0], at:[0, .42, .68, .88, 1], time:1.05}}],
  zap:['<g data-m="group"><path d="M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z" data-m="path"/></g>', {path:{draw:[0, 1], opacity:[.3, 1], time:.7}, ...pop}],
  sparkles:['<path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z" data-m="star"/><g data-m="a"><path d="M20 2v4"/><path d="M22 4h-4"/></g><circle cx="4" cy="20" r="2" data-m="b"/>',
    {star:{scale:[1, .85, 1.06, 1], rotate:[0, 12, 0, 0], time:.9}, a:{scale:[1, 0, 1.2, 1], rotate:[0, 90, 90, 90], time:.9}, b:{scale:[1, 0, 1.2, 1], time:.9, delay:.15}}],
  palette:['<path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z"/>' + [[6.5, 12.5], [8.5, 7.5], [13.5, 6.5], [17.5, 10.5]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r=".6" fill="currentColor" data-m="d${i}"/>`).join(''),
    Object.fromEntries([0, 1, 2, 3].map(i => ['d' + i, {scale:[1, 2, 1], time:.45, delay:i * .1}]))],
  language:['<path d="m5 8 6 6" data-m="a"/><path d="m4 14 6-6 2-3" data-m="a"/><path d="M2 5h12"/><path d="M7 2h1"/><g data-m="b"><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></g>', {a:{draw:[0, 1], opacity:[0, 1], time:.6}, b:{y:[0, -2, 0], time:.6, delay:.15}}],
  video:['<rect x="2" y="6" width="14" height="12" rx="2"/><path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" data-m="lens"/>', {lens:{x:[0, 1.6, 0], time:.5}}],

  /* Things people work with. file, edit, card, archive: Lucide Animated. */
  file:['<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M8 13h8" data-m="a"/><path d="M8 17h8" data-m="b"/>', {a:{draw:[1, 0, 1], time:.8}, b:{draw:[1, 0, 1], time:.8, delay:.15}}],
  archive:['<rect width="20" height="5" x="2" y="3" rx="1" data-m="lid"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4" data-m="slot"/>', {lid:{y:-1.5, spring:[200, 14]}, slot:{y:1.5, spring:[200, 14]}}],
  save:['<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" data-m="a"/><path d="M7 3v4a1 1 0 0 0 1 1h7" data-m="b"/>', {a:{draw:[0, 1], time:.7}, b:{y:[0, 1.2, 0], time:.5}}],
  edit:['<g data-m="group"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/></g>', {group:{x:[0, -1.2, 1.6, 0], y:[0, 1.4, -1, 0], rotate:[0, -5, 4, 0], origin:'bottom left', time:.8}}],
  share:['<path d="m8.59 13.51 6.83 3.98" data-m="line"/><path d="m8.59 10.49 6.82-3.98" data-m="line"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3" data-m="far"/><circle cx="18" cy="19" r="3" data-m="far"/>', {line:{draw:[0, 1], time:.5}, far:{scale:[1, .6, 1.12, 1], time:.7}}],
  external:['<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><g data-m="group"><path d="M15 3h6v6"/><path d="M10 14 21 3"/></g>', {group:{x:1.6, y:-1.6, spring:[250, 15]}}],
  tag:['<g data-m="group"><path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/></g>', {group:{rotate:[0, 12, -8, 4, 0], origin:'26% 26%', time:.9}}],
  mail:['<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" data-m="flap"/>', {flap:{scale:['1 1', '1 -.4', '1 1'], origin:'top center', time:.7}}],
  inbox:['<path d="M22 12 16 12 14 15 10 15 8 12 2 12" data-m="slot"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11"/>', {slot:{y:[0, 1.8, -.5, 0], time:.6}}],
  card:['<g data-m="group"><rect width="20" height="14" x="2" y="5" rx="2"/><path d="M2 10h20"/><path d="M6 14h2"/></g>', {group:{x:[0, -3, 1.5, 0], at:[0, .4, .75, 1], time:.7}}],
  cart:['<g data-m="group"><path d="m2.05 2.05 1.099-.028a1 1 0 0 1 1.008.815l2.69 14.347A1 1 0 0 0 7.83 18H18"/><path d="M4.563 5h16.435a1 1 0 0 1 .981 1.204l-1.026 6.226A2 2 0 0 1 18.962 14H6.25"/><circle cx="18" cy="20" r="2"/><circle cx="8" cy="20" r="2"/></g>', {group:{x:[0, 3, -1, 0], rotate:[0, -6, 2, 0], time:.8}}],
  wallet:['<path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4"/><path d="M21 12h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" data-m="clasp"/>', {clasp:{x:[0, -1.6, 0], time:.5}}],
  receipt:['<g data-m="group"><path d="M12 17V7"/><path d="M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8" data-m="sign"/><path d="M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z"/></g>', {group:{y:[0, -2, 0], time:.6}, sign:{draw:[0, 1], time:.7}}],
  printer:['<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1" data-m="sheet"/>', {sheet:{height:[8, 4, 4, 8], at:[0, .3, .4, 1], time:.9}}],

  /* Study, notes and games, two more arrows and a link. Motion written for the kit. */
  book:['<g data-m="group"><path d="M12 5v16"/><path d="M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z"/></g>',
    {group:{scale:['1 1', '.8 1.06', '1.05 .98', '1 1'], time:.6}}],
  notebook:['<path d="M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4"/>' + rings + '<path d="M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z" data-m="pen"/>',
    {pen:{x:[0, -1.2, 1.4, 0], y:[0, 1.2, -.8, 0], rotate:[0, -6, 4, 0], origin:'bottom left', time:.8}}],
  note:[rings + '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M9.5 8h5" data-m="a"/><path d="M9.5 12H16" data-m="b"/><path d="M9.5 16H14" data-m="c"/>',
    {a:{draw:[0, 1], time:.4}, b:{draw:[0, 1], time:.4, delay:.12}, c:{draw:[0, 1], time:.4, delay:.24}}],
  task:['<rect width="18" height="18" x="3" y="3" rx="2"/>' + mark('M8 12 10.5 14.5 16 9'), marked],
  'calendar-days':['<path d="M8 2v3" data-m="a"/><path d="M16 2v3" data-m="b"/><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/>' + [[8, 13], [12, 13], [16, 13], [8, 17], [12, 17], [16, 17]].map(([x, y], i) => `<path d="M${x} ${y}h.01" data-m="d${i}"/>`).join(''),
    {a:{y:[0, -1.6, 0], time:.4}, b:{y:[0, -1.6, 0], time:.4, delay:.12}, ...Object.fromEntries([0, 1, 2, 3, 4, 5].map(i => ['d' + i, {opacity:[1, .1, 1], time:.4, delay:.07 + i * .07}]))}],
  shapes:['<path d="M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1Z" data-m="a"/><rect x="3" y="14" width="7" height="7" rx="1" data-m="b"/><circle cx="17.5" cy="17.5" r="3.5" data-m="c"/>',
    {a:{y:[0, -1.6, .6, 0], time:.6}, b:{rotate:[0, 90], time:.5, ease:'cubic-bezier(.22, 1, .36, 1)'}, c:{scale:[1, .78, 1.1, 1], time:.6, delay:.1}}],
  dice:['<g data-m="a"><rect width="12" height="12" x="2" y="10" rx="2"/><path d="M6 18h.01"/><path d="M10 14h.01"/></g><g data-m="b"><path d="m17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6"/><path d="M15 6h.01"/><path d="M18 9h.01"/></g>',
    {a:{rotate:[0, -12, 6, 0], y:[0, -1, .4, 0], time:.7}, b:{rotate:[0, 14, -7, 0], y:[0, -1.4, .4, 0], time:.7, delay:.08}}],
  // The liquid stays level, and its line slides along so that its ends keep to the glass.
  flask:['<g data-m="group"><path d="M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2"/><path d="M6.453 15h11.094" data-m="liquid"/><path d="M8.5 2h7"/></g>',
    {group:{rotate:[0, -12, 9, -4, 0], origin:'top center', time:.9}, liquid:{rotate:[0, 12, -9, 4, 0], x:[0, .65, -.48, .21, 0], y:[0, .14, .08, 0, 0], time:.9}}],
  reset:['<g data-m="group"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></g>', {group:{rotate:-45, spring:[180, 15]}}],
  repost:['<g data-m="group"><path d="m2 9 3-3 3 3"/><path d="M13 18H7a2 2 0 0 1-2-2V6"/><path d="m22 15-3 3-3-3"/><path d="M11 6h6a2 2 0 0 1 2 2v10"/></g>', {group:{rotate:180, spring:[90, 13]}}],
  'link-horizontal':['<path d="M9 17H7A5 5 0 0 1 7 7h2" data-m="a"/><path d="M15 7h2a5 5 0 1 1 0 10h-2" data-m="b"/><path d="M8 12h8"/>', {a:{x:[0, 1.4, -.6, 0], time:.5}, b:{x:[0, -1.4, .6, 0], time:.5}}],

  // Drawn for the kit. The reels turn.
  tape:['<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M7 16h10"/><g data-m="left"><circle cx="8" cy="10" r="2"/><path d="M8 8.5v3"/></g><g data-m="right"><circle cx="16" cy="10" r="2"/><path d="M16 8.5v3"/></g>', {left:{rotate:[0, 360], time:1.2, ease:'linear'}, right:{rotate:[0, 360], time:1.2, ease:'linear'}}],

  // Shapes of Lucide 1.52.0, motion written in a project that uses the kit.
  list:['<path d="M3 5h.01"/><path d="M3 12h.01"/><path d="M3 19h.01"/><path d="M8 5h13" data-m="a"/><path d="M8 12h13" data-m="b"/><path d="M8 19h13" data-m="c"/>',
    {a:{draw:[0, 1], opacity:[0, 1], time:.35}, b:{draw:[0, 1], opacity:[0, 1], time:.35, delay:.1}, c:{draw:[0, 1], opacity:[0, 1], time:.35, delay:.2}}],
  'list-checks':['<path d="M13 5h8"/><path d="M13 12h8"/><path d="M13 19h8"/><path d="m3 17 2 2 4-4" data-m="b"/><path d="m3 7 2 2 4-4" data-m="a"/>',
    {a:{draw:[0, 1], opacity:[0, 1], time:.35}, b:{draw:[0, 1], opacity:[0, 1], time:.35, delay:.18}}],
  'clipboard-list':['<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4" data-m="a"/><path d="M12 16h4" data-m="b"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
    {a:{draw:[0, 1], opacity:[0, 1], time:.35}, b:{draw:[0, 1], opacity:[0, 1], time:.35, delay:.15}}],
  'calendar-range':['<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M16 2v3"/><path d="M3 9h18"/><path d="M8 2v3"/><path d="M17 13h-6" data-m="a"/><path d="M13 17H7" data-m="b"/><path d="M7 13h.01"/><path d="M17 17h.01"/>',
    {a:{draw:[0, 1], opacity:[0, 1], time:.35}, b:{draw:[0, 1], opacity:[0, 1], time:.35, delay:.15}}],
  'calendar-plus':['<path d="M16 2v3"/><path d="M21 11.5V5a2 2 0 00-2-2H5a2 2 0 00-2 2v14a2 2 0 002 2h8.3"/><path d="M3 9h18"/><path d="M8 2v3"/><g data-m="a"><path d="M16 18h6"/><path d="M19 15v6"/></g>',
    {a:{rotate:[0, 180], time:.5}}],
  'calendar-heart':['<path d="M12.127 21H5a2 2 0 01-2-2V5a2 2 0 012-2h14a2 2 0 012 2v5.125"/><path d="M14.62 17.8A2.25 2.25 0 1118 14.836a2.25 2.25 0 113.38 2.966l-2.626 2.856a.998.998 0 01-1.507 0z" data-m="a"/><path d="M16 2v3"/><path d="M3 9h18"/><path d="M8 2v3"/>',
    {a:{scale:[1, 1.28, .94, 1.12, 1], time:.8}}],
  'file-down':['<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><g data-m="a"><path d="M12 18v-6"/><path d="m9 15 3 3 3-3"/></g>',
    {a:{y:[0, 2, 0], time:.5}}],
  'file-type':['<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M11 18h2"/><path d="M12 12v6" data-m="b"/><path d="M9 13v-.5a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 .5.5v.5" data-m="a"/>',
    {a:{draw:[0, 1], opacity:[0, 1], time:.35}, b:{draw:[0, 1], opacity:[0, 1], time:.35, delay:.12}}],
  'cloud-download':['<path d="M4.393 15.269A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.436 8.284"/><g data-m="a"><path d="M12 13v8l-4-4"/><path d="m12 21 4-4"/></g>', {a:{y:[0, 2, 0], time:.5}}],
  'bookmark-check':['<path d="M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z"/><path d="m9 10 2 2 4-4" data-m="a"/>',
    {a:{draw:[0, 1], opacity:[0, 1], time:.35}}],
  ban:[ring + '<path d="M4.929 4.929 19.07 19.071" data-m="a"/>', {a:{draw:[0, 1], opacity:[0, 1], time:.35}}],
  circle:['<circle cx="12" cy="12" r="10" data-m="a"/>', {a:{scale:[1, .82, 1.12, 1], time:.6}}],
  'circle-dot':[ring + '<circle cx="12" cy="12" r="1" fill="currentColor" data-m="a"/>', {a:{scale:[1, 2.2, 1], time:.5}}],
  'search-x':['<path d="m13.5 8.5-5 5" data-m="a"/><path d="m8.5 8.5 5 5" data-m="b"/><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    {a:{draw:[0, 1], opacity:[0, 1], time:.35}, b:{draw:[0, 1], opacity:[0, 1], time:.35, delay:.12}}],
  'square-plus':['<rect width="18" height="18" x="3" y="3" rx="2"/><g data-m="a"><path d="M8 12h8"/><path d="M12 8v8"/></g>', {a:{rotate:[0, 180], time:.5}}],
  'arrow-down-up':['<g data-m="a"><path d="m3 16 4 4 4-4"/><path d="M7 20V4"/></g><g data-m="b"><path d="m21 8-4-4-4 4"/><path d="M17 4v16"/></g>', {a:{y:[0, 2, 0], time:.5}, b:{y:[0, -2, 0], time:.5}}],
  'arrow-left-right':['<g data-m="a"><path d="M8 3 4 7l4 4"/><path d="M4 7h16"/></g><g data-m="b"><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/></g>', {a:{x:[0, -2, 0], time:.5}, b:{x:[0, 2, 0], time:.5}}],
  'chevron-first':['<path d="m17 18-6-6 6-6" data-m="a"/><path d="M7 6v12"/>', {a:{x:[0, -2.5, 0], time:.5}}],
  'chevron-last':['<path d="m7 18 6-6-6-6" data-m="a"/><path d="M17 6v12"/>', {a:{x:[0, 2.5, 0], time:.5}}],
  'rotate-cw':['<g data-m="a"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></g>', {a:{rotate:[0, 360], time:.7}}],
  maximize:['<g data-m="a"><path d="M15 3h6v6"/><path d="m21 3-7 7"/></g><g data-m="b"><path d="m3 21 7-7"/><path d="M9 21H3v-6"/></g>', {a:{x:1.5, y:-1.5, spring:[250, 15]}, b:{x:-1.5, y:1.5, spring:[250, 15]}}],
  replace:['<path d="M14 4a1 1 0 0 1 1-1"/><path d="M15 10a1 1 0 0 1-1-1"/><path d="M21 4a1 1 0 0 0-1-1"/><path d="M21 9a1 1 0 0 1-1 1"/><path d="m3 7 3 3 3-3" data-m="a"/><path d="M6 10V5a2 2 0 0 1 2-2h2"/><rect x="3" y="14" width="7" height="7" rx="1" data-m="b"/>',
    {a:{y:[0, 1.6, 0], time:.5}, b:{scale:[1, .82, 1.12, 1], time:.6, delay:.12}}],
  import:['<path d="M8 5H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-4"/><g data-m="a"><path d="M12 3v12"/><path d="m8 11 4 4 4-4"/></g>', {a:{y:[0, 2.5, 0], time:.5}}],
  text:['<g data-m="a"><path d="M12 4v16"/><path d="M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2"/><path d="M9 20h6"/></g>', {a:{scale:['1 1', '1.05 .84', '1 1'], origin:'bottom center', time:.45}}],
  'text-size':['<g data-m="a"><path d="m15 16 2.536-7.328a1.02 1.02 1 0 1 1.928 0L22 16"/><path d="M15.697 14h5.606"/></g><g data-m="b"><path d="m2 16 4.039-9.69a.5.5 0 0 1 .923 0L11 16"/><path d="M3.304 13h6.392"/></g>',
    {a:{scale:[1, 1.18, 1], origin:'bottom center', time:.5}, b:{scale:[1, .84, 1], origin:'bottom center', time:.5}}],
  'text-larger':['<path d="m2 16 4.039-9.69a.5.5 0 0 1 .923 0L11 16"/><path d="M3.304 13h6.392"/><g data-m="a"><path d="m14 11 4-4 4 4"/><path d="M18 16V7"/></g>', {a:{y:[0, -2, 0], time:.5}}],
  'text-smaller':['<path d="m2 16 4.039-9.69a.5.5 0 0 1 .923 0L11 16"/><path d="M3.304 13h6.392"/><g data-m="a"><path d="m14 12 4 4 4-4"/><path d="M18 16V7"/></g>', {a:{y:[0, 2, 0], time:.5}}],
  highlighter:['<g data-m="a"><path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/></g>', {a:{x:[0, -2, 1.5, 0], rotate:[0, -7, 5, 0], time:.6}}],
  pipette:['<g data-m="a"><path d="m12 9-8.414 8.414A2 2 0 0 0 3 18.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 3.828 21h1.344a2 2 0 0 0 1.414-.586L15 12"/><path d="m18 9 .4.4a1 1 0 1 1-3 3l-3.8-3.8a1 1 0 1 1 3-3l.4.4 3.4-3.4a1 1 0 1 1 3 3z"/><path d="m2 22 .414-.414"/></g>',
    {a:{x:[0, -1.8, 0], y:[0, 1.8, 0], time:.5}}],
  cursor:['<path d="M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z" data-m="a"/>', {a:{x:[0, -2, 0], y:[0, -2, 0], scale:[1, .9, 1], time:.45}}],
  workflow:['<rect width="8" height="8" x="3" y="3" rx="2"/><path d="M7 11v4a2 2 0 0 0 2 2h4" data-m="a"/><rect width="8" height="8" x="13" y="13" rx="2" data-m="b"/>',
    {a:{draw:[0, 1], opacity:[0, 1], time:.35}, b:{scale:[1, .82, 1.12, 1], time:.6, delay:.2}}],
  presentation:['<path d="M2 3h20"/><path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3"/><path d="m7 21 5-5 5 5" data-m="a"/>', {a:{scale:['1 1', '1 .6', '1 1'], origin:'top center', time:.5}}],
  calculator:['<rect width="16" height="20" x="4" y="2" rx="2"/><line x1="8" x2="16" y1="6" y2="6" data-m="a"/><line x1="16" x2="16" y1="14" y2="18"/><g data-m="b"><path d="M16 10h.01"/><path d="M12 10h.01"/><path d="M8 10h.01"/></g><g data-m="c"><path d="M12 14h.01"/><path d="M8 14h.01"/></g><g data-m="d"><path d="M12 18h.01"/><path d="M8 18h.01"/></g>',
    {a:{draw:[0, 1], opacity:[0, 1], time:.35}, b:{opacity:[1, .2, 1], time:.6, delay:.1}, c:{opacity:[1, .2, 1], time:.6, delay:.2}, d:{opacity:[1, .2, 1], time:.6, delay:.3}}],
  lightbulb:['<g data-m="a"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></g>',
    {a:{rotate:[0, -11, 9, -4, 0], origin:'bottom center', time:.8}}],
  flame:['<path d="M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4" data-m="a"/>', {a:{scale:['1 1', '.9 1.1', '1.08 .93', '.97 1.04', '1 1'], origin:'bottom center', time:.8}}],
  gift:['<path d="M12 7v14"/><path d="M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8"/><g data-m="a"><path d="M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5"/><rect x="3" y="7" width="18" height="4" rx="1"/></g>',
    {a:{y:[0, -3, 0], rotate:[0, -8, 0], origin:'bottom right', time:.6}}],
  radio:['<circle cx="12" cy="12" r="2"/><g data-m="a"><path d="M16.247 7.761a6 6 0 0 1 0 8.478"/><path d="M7.753 16.239a6 6 0 0 1 0-8.478"/></g><g data-m="b"><path d="M19.075 4.933a10 10 0 0 1 0 14.134"/><path d="M4.925 19.067a10 10 0 0 1 0-14.134"/></g>',
    {a:{opacity:[1, .15, 1], time:.9, loop:true}, b:{opacity:[1, .15, 1], time:.9, delay:.18, loop:true}}],
  'circle-user':[ring + '<circle cx="12" cy="10" r="3" data-m="a"/><path d="M7 20.662V19a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.662" data-m="b"/>',
    {a:{y:[0, -1.2, 0], time:.5}, b:{scale:['1 1', '1 .84', '1 1'], origin:'bottom center', time:.5}}],
  quote:['<path d="M14 14a2 2 0 0 0 2-2V8h-2" data-m="b"/><path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"/><path d="M8 14a2 2 0 0 0 2-2V8H8" data-m="a"/>',
    {a:{y:[0, -2, 0], time:.5}, b:{y:[0, -2, 0], time:.5, delay:.12}}],

  // For a player and its queue. Shapes of Lucide 1.52.0, motion written in a project that uses the kit.
  'thumb-down':['<g data-m="group"><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/><path d="M17 14V2"/></g>', {group:{rotate:[0, -20, -12, 0], origin:'top right', time:.6}}],
  library:['<path d="m16 6 4 14" data-m="book"/><path d="M12 6v14" data-m="c"/><path d="M8 8v12" data-m="b"/><path d="M4 4v16"/>',
    {book:{rotate:[0, -16, 4, 0], origin:'bottom right', time:.62}, c:{y:[0, -1.6, 0], time:.42, delay:.06}, b:{y:[0, -1.6, 0], time:.42, delay:.12}}],
  compass:[ring + '<path d="m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z" data-m="needle"/>', {needle:{rotate:[0, 150, 110, 200, 180], time:.95}}],
  headphones:['<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3" data-m="path"/>', {path:{rotate:[0, -8, 7, -3, 0], origin:'top center', time:.6}}],
  music:['<g data-m="group"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></g>', {group:{rotate:[0, -9, 7, 0], y:[0, -1.4, 0, 0], time:.55}}],
  lyrics:['<g data-m="group"><path d="m11 7.601-5.994 8.19a1 1 0 0 0 .1 1.298l.817.818a1 1 0 0 0 1.314.087L15.09 12"/><path d="M16.5 21.174C15.5 20.5 14.372 20 13 20c-2.058 0-3.928 2.356-6 2-2.072-.356-2.775-3.369-1.5-4.5"/><circle cx="16" cy="7" r="5"/></g>',
    {group:{rotate:[0, -12, 8, 0], origin:'bottom left', time:.6}}],
  pip:['<path d="M21 9V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10c0 1.1.9 2 2 2h4"/><rect width="10" height="7" x="12" y="13" rx="2" data-m="card"/>', {card:{scale:[1, .72, 1.06, 1], origin:'bottom right', time:.5}}],
  'list-plus':['<path d="M16 5H3"/><path d="M11 12H3"/><path d="M16 19H3"/><g data-m="plus"><path d="M18 9v6"/><path d="M21 12h-6"/></g>', {plus:{rotate:[0, 90], scale:[1, 1.18, 1], time:.42}}],
  'list-start':['<path d="M3 5h6"/><path d="M3 12h13"/><path d="M3 19h13"/><g data-m="tip"><path d="m16 8-3-3 3-3"/><path d="M21 19V7a2 2 0 0 0-2-2h-6"/></g>', {tip:{x:[0, -2.4, 0], time:.42}}],
  'list-end':['<path d="M16 5H3"/><path d="M16 12H3"/><path d="M9 19H3"/><g data-m="tip"><path d="m16 16-3 3 3 3"/><path d="M21 5v12a2 2 0 0 1-2 2h-6"/></g>', {tip:{x:[0, -2.4, 0], time:.42}}],
  'list-x':['<path d="M16 5H3"/><path d="M11 12H3"/><path d="M16 19H3"/><g data-m="cross"><path d="m15.5 9.5 5 5"/><path d="m20.5 9.5-5 5"/></g>', {cross:{rotate:[0, 90], time:.4}}],
  'to-bottom':['<path d="M19 21H5"/><g data-m="group"><path d="M12 17V3"/><path d="m6 11 6 6 6-6"/></g>', {group:{y:[0, -2, 1, 0], time:.5}}],
  'to-top':['<path d="M5 3h14"/><g data-m="group"><path d="M12 7v14"/><path d="m18 13-6-6-6 6"/></g>', {group:{y:[0, 2, -1, 0], time:.5}}],
  'repeat-one':['<g data-m="group"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></g><path d="M11 10h1v4"/>', {group:{rotate:180, spring:[90, 13]}}],
  panel:['<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18" data-m="line"/>', {line:{x:[0, -2.6, 0], time:.45}}],
  phone2:['<g data-m="group"><rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/></g>', {group:{rotate:[0, -8, 8, -4, 0], time:.5}}],
  hash:['<path d="M4 9h16"/><path d="M4 15h16"/><path d="M10 3 8 21" data-m="a"/><path d="m16 3-2 18" data-m="b"/>', {a:{x:[0, -1.4, 0], time:.4}, b:{x:[0, 1.4, 0], time:.4}}],
  command:['<path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3" data-m="path"/>', {path:{rotate:[0, 90], time:.5}}],
  enter:['<g data-m="group"><path d="M20 4v7a4 4 0 0 1-4 4H4"/><path d="m9 10-5 5 5 5"/></g>', {group:{x:[0, -2, 0], time:.4}}],
  grip:['<g data-m="a"><circle cx="9" cy="5" r="1"/><circle cx="15" cy="5" r="1"/></g><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><g data-m="b"><circle cx="9" cy="19" r="1"/><circle cx="15" cy="19" r="1"/></g>',
    {a:{y:[0, -1.6, 0], time:.45}, b:{y:[0, 1.6, 0], time:.45}}],
  tuning:['<path d="M10 5H3"/><path d="M21 5h-7"/><path d="M14 3v4" data-m="a"/><path d="M8 12H3"/><path d="M21 12h-9"/><path d="M8 10v4" data-m="b"/><path d="M12 19H3"/><path d="M21 19h-5"/><path d="M16 17v4" data-m="c"/>',
    {a:{x:[0, -3, 0], time:.5}, b:{x:[0, 3, 0], time:.5, delay:.06}, c:{x:[0, -3, 0], time:.5, delay:.12}}],
  square:['<rect width="18" height="18" x="3" y="3" rx="2" data-m="group"/>', pop]
})

/* An icon and the same icon crossed out. A gap runs along the line, so it reads at 16 px. $ becomes a number: a mask needs an id of its own. */
const withTwins = icons => {
  for (const name of ['bell', 'cloud', 'eye', 'link', 'mic', 'phone', 'pin', 'shield', 'video', 'wifi']) {
    // The receiver lies along the usual line, so its line goes the other way.
    const slash = name === 'phone' ? 'M21 3 3 21' : 'M3 3 21 21'
    icons[name + '-off'] = [`<mask id="ice-cut-$" maskUnits="userSpaceOnUse" x="-2" y="-2" width="28" height="28"><path d="M-2-2h28v28h-28z" fill="#fff" stroke="none"/><path d="${slash}" stroke="#000" stroke-width="5" data-slash pathLength="1"/></mask><g mask="url(#ice-cut-$)">${icons[name][0].replaceAll(/ data-m="[^"]*"/g, '')}</g><path d="${slash}" data-slash data-m="line" pathLength="1"/>`,
      {line:{draw:[0, 1], time:.5}}]
  }
  return icons
}

/** `loop` repeats while the pointer stays; data-ice-live on the element repeats any motion until it is removed.
 * name: [shapes, {part: motion}, 'open' or 'press']. 'open' follows aria-expanded of the button instead of the pointer, 'press' waits for the button to be pressed. Lengths are units of the 24×24 grid, times are seconds. */
/** @type {Record<string, any[]>} */
export const icons = /* @__PURE__ */ withTwins(/* @__PURE__ */ drawn())

/** Icons of one family flow into each other. The rest change through a point. */
const families = ['play pause stop',
  'arrow arrow-left arrow-up arrow-down arrow-out chevron chevron-up chevron-left chevron-right plus minus x check checks menu search ellipsis',
  'loader circle circle-dot circle-check circle-x circle-plus circle-minus circle-alert circle-info circle-help', 'download upload downloaded', 'volume mute', 'repeat repeat-one', 'sun moon', 'lock unlock', 'bookmark bookmark-check',
  'shield shield-check', 'user-plus user-check user-x', 'expand collapse', 'sidebar sidebar-open', 'grid rows', 'sort sort-up', 'folder folder-open', 'trend trend-down']
/** @param {string} from @param {string} to */
export const flows = (from, to) => families.some(line => { const names = line.split(' '); return names.includes(from) && names.includes(to) })
/** Is it one icon and its crossed-out twin? */
export const crossed = (from, to) => (from + '-off' === to || to + '-off' === from) && !!icons[from] && !!icons[to]
