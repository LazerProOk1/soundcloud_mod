import { createLight } from './light.js';
import { createSound } from './sound.js';

const root = document.documentElement;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const soft = (t) => 1 - (1 - clamp(t)) ** 3;
const part = (v, a, b) => clamp((v - a) / (b - a));
const near = (dt, speed) => Math.min(1, dt * speed);

const light = createLight($('#light'));
if (!light) { root.classList.remove('motion'); root.classList.add('still'); }
const motion = root.classList.contains('motion');
const target = new Float32Array(10);
const sound = createSound(target);
$$('[data-needs-js]').forEach((el) => { el.hidden = false; });

/* ── music ── */
const soundButtons = $$('[data-sound]').map((b) => ({ b, words: b.dataset.sound.split('|') }));
const say = (n, busy) => { for (const { b, words } of soundButtons) { $('span', b).textContent = busy && b.classList.contains('btn') ? busy : words[n]; } };
let waiting = false;
const setSound = async (want) => {
  if (waiting) return;
  waiting = true;
  const slow = setTimeout(() => say(0, 'Включаю…'), 250);
  let on = sound.on;
  try { on = await sound.toggle(want); clearTimeout(slow); say(on ? 1 : 0); }
  catch { clearTimeout(slow); say(0, 'Музыка не загрузилась'); setTimeout(() => say(0), 3000); }
  waiting = false;
  for (const { b } of soundButtons) b.setAttribute('aria-pressed', String(on));
  wake();
};
for (const { b } of soundButtons) { b.hidden = !(window.AudioContext || window.webkitAudioContext); b.addEventListener('click', () => setSound()); }
document.addEventListener('visibilitychange', () => { if (document.hidden && sound.on) setSound(false); });

/* ── the picture of the lamp: a cover, the window of the app, or the icon ── */
light?.keep('dark', () => {});
const lamp = { old: 'dark', new: 'dark', face: 0, wanted: 'dark', busy: false };
const small = matchMedia('(max-width: 700px)');
const address = (id) => (id === 'icon' ? './assets/icon.webp' : Number.isNaN(Number(id)) ? `./assets/app/${small.matches ? 'n-' : ''}${id}.webp` : `./assets/covers/${id}.webp`);
const showPicture = async (id) => {
  lamp.wanted = id;
  if (lamp.busy || id === lamp.old || !light) return;
  lamp.busy = true;
  try { if (!light.has(id)) await light.load(id, address(id)); lamp.new = id; lamp.face = 0.0001; wake(); } catch { lamp.busy = false; }
};
const turnPicture = (dt) => {
  if (!lamp.face) return;
  lamp.face = motion ? Math.min(1, lamp.face + dt / 0.8) : 1;
  if (lamp.face < 1) return;
  lamp.old = lamp.new; lamp.face = 0; lamp.busy = false;
  if (lamp.wanted !== lamp.old) showPicture(lamp.wanted);
};

/* ── moods of the wave ── */
const MOOD = { all: 10, focus: 5, energy: 15, chill: 8, night: 11, workout: 1 };
let mood = 'all';
const press = (list, on) => { for (const b of list) b.setAttribute('aria-pressed', String(b === on)); };
const moodButtons = $$('[data-mood]');
for (const b of moodButtons) b.addEventListener('click', () => { mood = b.dataset.mood; press(moodButtons, b); sound.mood(mood); wake(); });

/* ── equalizer ── */
const EQ = { flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], bass: [6, 5, 4, 2, 0, 0, 0, 0, 0, 0], sub: [12, 12, 10, 7, 3, 0, -2, -4, -4, -5], treble: [0, 0, 0, 0, 0, 0, 2, 4, 5, 6], vocal: [-2, -1, 0, 2, 4, 4, 3, 1, 0, -1], rock: [4, 3, 1, 0, -1, 0, 2, 3, 4, 4] };
const eqBox = $('.eq'), bands = $$('[data-band]'), knobs = $$('.knob'), eqButtons = $$('[data-eq]');
const hot = new Float32Array(10);
let touched = false, drawing = false;
const setBand = (i, v) => { target[i] = v; sound.gain(i, v); bands[i].setAttribute('aria-valuetext', `${v > 0 ? '+' : ''}${v} дБ`); };
const preset = (id) => { EQ[id].forEach((v, i) => { bands[i].value = v; setBand(i, v); }); press(eqButtons, eqButtons.find((b) => b.dataset.eq === id)); wake(); };
bands.forEach((input, i) => input.addEventListener('input', () => { touched = true; hot[i] = 1; setBand(i, Number(input.value)); press(eqButtons, null); wake(); }));
for (const b of eqButtons) b.addEventListener('click', () => { touched = true; preset(b.dataset.eq); });
// Drag across the columns to draw a curve; a vertical range alone only moves one band.
const column = (e) => { const r = eqBox.getBoundingClientRect(); return Math.floor(clamp((e.clientX - r.left) / r.width, 0, 0.999) * 10); };
const drawTo = (e) => {
  const r = eqBox.getBoundingClientRect(), i = column(e), v = Math.round((0.5 - clamp((e.clientY - r.top) / (r.height - 34))) * 48) / 2;
  touched = true; hot[i] = 1; bands[i].value = v; setBand(i, v); press(eqButtons, null); wake();
};
eqBox.addEventListener('pointerdown', (e) => { if (e.button) return; drawing = true; eqBox.setPointerCapture(e.pointerId); drawTo(e); e.preventDefault(); bands[column(e)].focus({ preventScroll: true, focusVisible: false }); });
eqBox.addEventListener('pointermove', (e) => { if (drawing) drawTo(e); });
for (const t of ['pointerup', 'pointercancel']) eqBox.addEventListener(t, () => { drawing = false; });

/* ── three styles ── */
const slices = $('.slices');
$$('button', slices).forEach((b, i, all) => {
  const open = () => { slices.dataset.open = i; press(all, b); };
  b.addEventListener('click', open); b.addEventListener('focus', open);
  b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') open(); });
});

/* ── downloads: the page holds the links of one version, GitHub knows the newest ── */
const FILES = { setup: /(-windows-x64-setup|-installer-windows-x64)\.exe$/, portable: /portable.*\.zip$/, appimage: /\.AppImage$/, deb: /\.deb$/, rpm: /\.rpm$/, 'mac-arm': /-macos-arm64\.dmg$/, 'mac-intel': /-macos-x86_64\.dmg$/ };
const ua = navigator.userAgent, touch = /Android|iPhone|iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1);
let version = '1.4.2';
const row = (id) => $(`[data-file="${id}"]`);
const offer = () => {
  const own = touch ? null : /Windows/.test(ua) ? ['Windows', 'setup'] : /Linux/.test(ua) ? ['Linux', 'appimage'] : /Mac/.test(ua) && !row('mac-arm').hidden ? ['macOS', 'mac-arm'] : null;
  for (const a of $$('[data-os]')) {
    a.textContent = own ? `Скачать для ${own[0]}` : a.closest('.download') ? 'Последняя версия на GitHub' : 'Выбрать версию';
    if (own && own[1] !== 'mac-arm') a.href = $('a', row(own[1])).href;
  }
  $('[data-os-note]').textContent = touch ? 'Программа для компьютера, открой сайт на нём' : own ? `Версия ${version}, ${$('b', row(own[1])).textContent}` : `Версия ${version}`;
};
offer();
fetch('https://api.github.com/repos/LazerProOk1/soundcloud_mod/releases/latest').then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((release) => {
  const tag = String(release.tag_name).replace(/^v/, '');
  if (!/^\d+\.\d+\.\d+$/.test(tag)) return;
  for (const [id, name] of Object.entries(FILES)) {
    const file = release.assets.find((a) => name.test(a.name)), li = row(id);
    if (!file) continue;
    $('a', li).href = file.browser_download_url; $('b', li).textContent = `${Math.round(file.size / 1e6)} МБ`; li.hidden = false;
    if (id.startsWith('mac')) { $('[data-no-mac]').hidden = true; $('[data-mac]').hidden = false; }
  }
  if (tag !== version) $('[data-old]').textContent = 'Снимки сделаны из самой программы, а треки, обложки и текст песни придуманы для примера.';
  version = tag; offer();
}).catch(() => {});

/* ── scenes ── */
const el = { hero: $('#hero'), stage: $('#wave'), sound: $('#sound'), lyrics: $('#lyrics'), disk: $('#offline'), glass: $('#styles'), more: $('#more'), download: $('#download') };
const win = $('.window'), shots = $$('.window picture'), lightText = $('.light-text'), waveText = $('.wave-text');
const linesBox = $('.lines'), lines = $$('.lines p').map((p) => ({ p, words: $$('span', p) }));
const tiles = $$('.wall i'), diskA = $('.disk-a'), diskB = $('.disk-b');
const bars = $$('.sound b');
const vp = { w: 1, h: 1, narrow: false }, at = {};
let stops = [], cover = {}, wall = [];
// The lamp: its middle, its foot, width and height in heights of the screen; how it is turned; whether it is ten
// columns; how bright it is and how much of its light reaches the room;
// free: whether it may follow the mouse, or has to stay exactly under something on the page.
const BASE = { x: 0, foot: -0.3, w: 0.6, h: 0.6, yaw: 0, split: 0, power: 1, room: 1, free: 1, corner: 0.012 };

const layout = () => {
  vp.w = root.clientWidth; vp.h = motion ? $('.stage .pin').clientHeight : window.innerHeight; vp.narrow = vp.w <= 860;
  light?.resize(vp.w, vp.h);
  const { w, h, narrow } = vp, wide = w / h;
  // the app window, and where its cover sits inside the picture
  const tall = matchMedia('(max-width: 700px)').matches, ratio = tall ? 1400 / 1707 : 1.6, under = motion ? lightText.offsetTop + lightText.offsetHeight + 20 : 0, room = h - under - h * (narrow ? 0.2 : 0.075);
  let ww = tall ? w - 32 : Math.min(w * 0.8, 1600), hh = ww / ratio;
  if (hh > room) { hh = room; ww = hh * ratio; }
  const pic = tall ? { x: (332 + 210) / 820, y: (168 + 210) / 1000 } : { x: (680 + 172) / 1440, y: (124 + 172) / 900 };
  const wy = under + (narrow ? hh / 2 : room / 2) - h / 2, wx = 0;
  cover = { w: ww, h: hh, x: wx, y: wy, px: pic.x * 100, py: pic.y * 100 };
  root.style.setProperty('--win-w', `${ww}px`); root.style.setProperty('--win-h', `${hh}px`);
  // covers: a cloud in depth that settles into a curved wall
  const cols = narrow ? 4 : 8, rows = narrow ? 6 : 3, tile = narrow ? Math.min(w * 0.235, h * 0.098) : Math.min(w * 0.112, h * 0.187), gap = tile * 1.07;
  root.style.setProperty('--tile', `${tile}px`);
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  wall = tiles.map((node, i) => {
    const c = i % cols, r = Math.floor(i / cols), a = (c - (cols - 1) / 2) * (narrow ? 0.05 : 0.105), R = gap / (narrow ? 0.05 : 0.105), side = i % 2 ? 1 : -1;
    return { node, disk: 'disk' in node.dataset, tx: Math.sin(a) * R, ty: (r - (rows - 1) / 2) * gap - h * (narrow ? 0.145 : 0.135), tz: (1 - Math.cos(a)) * R, ta: -a,
      sx: side * (0.14 + rnd() * 0.72) * w, sy: ((i * 0.38 + rnd() * 0.25) % 1 - 0.5) * h * 1.5, sz: -3300 + i * 135 + rnd() * 90, ra: (rnd() - 0.5) * 1.1, rb: (rnd() - 0.5) * 0.9, d: rnd() * 0.35 };
  });
  if (!motion) return;
  for (const [k, n] of Object.entries(el)) { const r = n.getBoundingClientRect(); at[k] = { top: r.top + scrollY, len: Math.max(1, r.height - h) }; }
  at.end = document.body.scrollHeight - innerHeight;
  const v = (k, screens, o) => ({ s: at[k].top + screens * h, ...BASE, ...o }), s = (k, p, o) => ({ s: at[k].top + p * at[k].len, ...BASE, ...o });
  const a = eqBox.getBoundingClientRect(), pinTop = eqBox.closest('.pin').getBoundingClientRect().top, eqTall = a.height - 34;
  const hero = narrow ? { x: wide * 0.12, foot: -0.02, w: 0.36, h: 0.36, yaw: -0.42 } : { x: Math.min(0.46, wide * 0.27), foot: -0.33, w: 0.7, h: 0.7, yaw: -0.4 };
  const app = { x: 0, foot: -(wy + hh / 2) / h, w: ww / h, h: hh / h, free: 0, corner: 0.008 };
  const wave = narrow ? { x: 0, foot: -0.36, w: 0.34, h: 0.34, yaw: -0.2 } : { x: wide * 0.255, foot: -0.3, w: 0.6, h: 0.6, yaw: -0.3 };
  const columns = { x: (a.left + a.width / 2 - w / 2) / h, foot: -(a.top - pinTop + eqTall - h / 2) / h, w: a.width / h, h: eqTall / h, split: 1, free: 0, corner: 0.01 };
  const side = narrow ? { x: wide * 0.72, foot: -0.42, w: 0.7, h: 0.8, yaw: -1.0, power: 0.45 } : { x: wide * 0.52, foot: -0.4, w: 1.1, h: 0.86, yaw: -0.86, power: 0.7 };
  const behind = { x: 0, foot: -0.12, w: wide * 0.5, h: 0.3, power: 0.22, room: 1.6 };
  const alone = narrow ? { x: 0, foot: -0.08, w: 0.36, h: 0.36 } : { x: 0, foot: -0.13, w: 0.5, h: 0.5 };
  const above = { x: 0, foot: 0.62, w: wide * 0.7, h: 0.3, power: 0.5, room: 1.4 };
  const aside = narrow ? { x: wide * 0.62, foot: -0.3, w: 0.5, h: 0.5, yaw: -0.7, power: 0.35 } : { x: wide * 0.45, foot: -0.32, w: 0.62, h: 0.62, yaw: -0.72, power: 0.8 };
  // The last lamp stands right above the list of files and goes up together with it.
  const files = $('.files').getBoundingClientRect().top + scrollY, standing = (y) => 0.545 - (files - y) / h;
  const sign = narrow ? { x: 0, foot: -0.02, w: 0.2, h: 0.2, yaw: -0.3, corner: 0.044, pic: 'icon' } : { x: wide * 0.29, foot: clamp(standing(at.download.top), -0.2, 0.05), w: 0.4, h: 0.4, yaw: -0.4, corner: 0.088, room: 0.8, pic: 'icon' };
  stops = [
    v('hero', 0, { ...hero, pic: 0 }), v('hero', 0.12, { ...hero, pic: 0 }),
    v('stage', 0.05, { ...app, pic: 'wine' }), v('stage', 4.3, { ...app, pic: 'violet' }),
    v('stage', 5.2, { ...wave, pic: 'mood' }), v('stage', 7.1, { ...wave, pic: 'mood' }),
    v('sound', -0.05, { ...columns, pic: 8 }), v('sound', 1.12, { ...columns, pic: 8 }),
    v('lyrics', 0, { ...side, pic: 17 }), s('lyrics', 0.5, { ...side, pic: 23 }), s('lyrics', 1, { ...side, pic: 0 }),
    v('disk', -0.2, { ...behind, pic: 12 }), v('disk', 2.8, { ...behind, pic: 12 }),
    v('disk', 3.3, { ...alone, pic: 19 }), v('disk', 5.0, { ...alone, pic: 19 }),
    v('glass', -0.3, { ...above, pic: 21 }), v('glass', 0.7, { ...above, pic: 21 }),
    v('more', -0.25, { ...aside, pic: 13 }), v('more', 0.35, { ...aside, pic: 13 }),
    // On a phone the text needs the whole width, so the lamp leaves over the top.
    v('download', -0.6, sign), v('download', 0, narrow ? { ...sign, foot: 0.62 } : sign), { s: Math.max(at.end, at.download.top + 1), ...BASE, ...sign, foot: narrow ? 0.62 : Math.max(sign.foot, standing(at.end)) },
  ];
};

const cur = { ...BASE, pic: 0 }, NUMBERS = Object.keys(BASE);
const live = new Float32Array(10), level = new Float32Array(10), shown = new Float32Array(10), tall = new Float32Array(10);
let last = 0, sy = scrollY, opened = motion ? 0 : 1, raf = 0, beat = 0, slow = 0;
const mouse = { x: 0, tx: 0 };

const stopAt = (y) => {
  let i = 0; while (i < stops.length - 2 && y >= stops[i + 1].s) i++;
  const a = stops[i], b = stops[i + 1], t = ease((y - a.s) / Math.max(1, b.s - a.s));
  for (const k of NUMBERS) cur[k] = mix(a[k], b[k], t);
  cur.pic = t < 0.35 ? a.pic : b.pic;
};
const show = (node, o, y = 0) => { node.style.opacity = o.toFixed(3); node.style.visibility = o < 0.01 ? 'hidden' : 'visible'; if (y !== null) node.style.translate = `0 ${y.toFixed(1)}px`; };

const TOUR = ['wine', 'emerald', 'blue', 'violet'];
function stageScene(y) {
  const t = (y - at.stage.top) / vp.h; // in screens
  if (t < -1.1 || t > 8.9) return;
  // The page draws the window sharp exactly where the lamp has its shape; on the way there and back it is only light.
  win.style.transform = `translate3d(${cover.x.toFixed(1)}px, ${cover.y.toFixed(1)}px, 0)`;
  win.style.opacity = Math.min(part(t, 0.05, 0.14), 1 - part(t, 4.24, 4.3)).toFixed(3); win.style.visibility = t > 0.05 && t < 4.3 ? 'visible' : 'hidden';
  const change = [0, part(t, 1.3, 1.95), part(t, 2.35, 3.0), part(t, 3.4, 4.05)];
  shots.forEach((p, i) => { if (!i) return; const r = ease(change[i]); p.style.visibility = r > 0 ? 'visible' : 'hidden'; p.style.clipPath = r >= 1 ? 'none' : `circle(${(r * 118).toFixed(2)}% at ${cover.px}% ${cover.py}%)`; });
  const i = Math.max(0, change.findLastIndex((v) => v > 0));
  if (t > 0.05 && t < 4.3) cur.pic = TOUR[change[i] > 0.35 || !i ? i : i - 1];
  show(lightText, part(t, 0.1, 0.45) * (1 - part(t, 4.2, 4.6)), (1 - soft(part(t, 0.1, 0.6))) * 40);
  const w = part(t, 4.95, 5.4) * (1 - part(t, 7.0, 7.4));
  show(waveText, w, null); waveText.style.pointerEvents = w > 0.5 ? 'auto' : 'none';
}
function soundScene(y) {
  const t = (y - at.sound.top) / vp.h;
  if (touched) return;
  // The curve bends by itself while the scene is on the screen, and is flat again after it.
  const k = ease(part(t, -0.25, 0.45)) * (1 - ease(part(t, 1.25, 1.9)));
  let moved = false;
  EQ.sub.forEach((v, i) => { const g = Math.round(v * k * 2) / 2; if (g !== target[i]) { moved = true; bands[i].value = g; setBand(i, g); } });
  if (moved) press(eqButtons, eqButtons[k > 0.98 ? 2 : k < 0.02 ? 0 : 9]);
}
function lyricScene(y) {
  const t = (y - at.lyrics.top) / vp.h, end = at.lyrics.len / vp.h;
  if (t < -1 || t > end + 1) return;
  const pos = part(t, 0.05, end - 0.15) * lines.length, n = Math.min(lines.length - 1, Math.floor(pos));
  let offset = 0;
  lines.forEach(({ p, words }, i) => {
    p.className = i === n ? 'now' : i === n - 1 ? 'was' : i < n ? 'gone' : '';
    const f = clamp(pos - i) * words.length * 1.12;
    words.forEach((w, k) => w.style.setProperty('--f', clamp(f - k).toFixed(3)));
    if (i < n) offset += p.offsetHeight; else if (i === n) offset += p.offsetHeight * 0.5;
  });
  const prev = n > 0 ? (lines[n - 1].p.offsetHeight + lines[n].p.offsetHeight) / 2 : 0;
  offset -= prev * (1 - ease((pos - n) / 0.35));
  linesBox.style.transform = `translate3d(0, ${(-offset).toFixed(1)}px, 0)`;
}
function diskScene(y) {
  const t = (y - at.disk.top) / vp.h;
  if (t < -1.1 || t > 6.1) return;
  const fly = part(t, -0.9, 1.5), off = ease(part(t, 2.95, 3.35));
  for (const c of wall) {
    const k = ease(part(t, 0.75 + c.d, 1.75 + c.d)), z = c.sz + fly * 2700, gone = ease(part(off, c.d, c.d + 0.6));
    const near = 1 - part(z, 220, 520), far = part(z, -3300, -2300);
    c.node.style.transform = `translate3d(${mix(c.sx, c.tx, k).toFixed(1)}px, ${mix(c.sy, c.ty, k).toFixed(1)}px, ${(mix(z, c.tz, k) - gone * 420).toFixed(1)}px) rotateY(${mix(c.ra, c.ta, k).toFixed(3)}rad) rotateX(${mix(c.rb, 0, k).toFixed(3)}rad) scale(${mix(1.9, 1, k).toFixed(3)})`;
    c.node.style.opacity = (mix(near * far, 1, k) * (1 - gone)).toFixed(3);
  }
  show(diskA, part(t, 1.7, 2.0) * (1 - part(t, 2.75, 3.0)), (1 - soft(part(t, 1.7, 2.1))) * 40);
  show(diskB, part(t, 3.3, 3.55), 0);
  diskB.querySelectorAll('h2 span')[1].style.opacity = part(t, 3.8, 4.0); diskB.lastElementChild.style.opacity = part(t, 3.95, 4.2);
}

function frame(now) {
  raf = 0;
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016), T = now / 1000; last = now;
  const playing = sound.read(live);
  if (!playing) for (let i = 0; i < 10; i++) live[i] = 0.34 + 0.2 * Math.sin(T * 1.1 + i * 0.9) * Math.sin(T * 0.43 + i * 0.37);
  for (let i = 0; i < 10; i++) {
    shown[i] += (target[i] - shown[i]) * near(dt, 16); hot[i] = Math.max(0, hot[i] - dt * 1.1);
    // A band that is turned up lights its ring even when nothing plays.
    const want = clamp(live[i] + shown[i] * (playing ? 0.012 : 0.032) + hot[i] * 0.5, 0, 1.25);
    level[i] += (want - level[i]) * near(dt, want > level[i] ? 24 : 7);
  }
  if (Math.abs(scrollY - sy) > vp.h * 2.5) sy = scrollY; sy += (scrollY - sy) * (1 - Math.exp(-dt * 11)); if (Math.abs(scrollY - sy) < 0.3) sy = scrollY;
  opened = Math.min(1, opened + dt / 1.6);
  mouse.x += (mouse.tx - mouse.x) * near(dt, 4);
  if (motion) { stopAt(sy); stageScene(sy); soundScene(sy); lyricScene(sy); diskScene(sy); }
  showPicture(cur.pic === 'mood' ? MOOD[mood] : cur.pic); turnPicture(dt);
  beat += ((playing ? level[1] : 0) - beat) * near(dt, 14);
  // A knob stands on the top of its column: from the floor for −12 dB to the full height for +12.
  for (let i = 0; i < 10; i++) tall[i] = 0.015 + (0.985 * (shown[i] + 12)) / 24;
  // On the first screen the lamp comes on like a real one: a flicker, then warm.
  const on = opened >= 1 ? 1 : opened < 0.16 ? 0.35 * part(opened, 0.08, 0.1) : opened < 0.24 ? 0.05 : ease(part(opened, 0.24, 1));
  light?.draw({ ...cur, yaw: cur.yaw + mouse.x * 0.09 * cur.free, power: cur.power * on, old: lamp.old, new: lamp.new, face: lamp.face, time: T % 600, beat, bands: level, tall });
  if (dt > 0.024 && last > 4000) { if (++slow > 40) { slow = -200; light?.lighter(); } } else if (slow > 0) slow -= 0.25;
  const r = eqBox.getBoundingClientRect();
  if (r.bottom > -200 && r.top < vp.h + 200) { const range = (r.height - 34) / 24; knobs.forEach((k, i) => { k.style.transform = `translateY(${(-shown[i] * range).toFixed(2)}px)`; }); }
  bars.forEach((b, i) => { b.style.transform = `scaleY(${playing ? clamp(0.2 + level[[1, 3, 5, 7][i]] * 0.9, 0.2, 1).toFixed(3) : [0.35, 0.7, 0.5, 0.25][i]})`; });
  if (motion || playing || drawing) wake();
}
function wake() { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); }
document.addEventListener('visibilitychange', () => { last = performance.now(); wake(); });

/* ── the lamp turns a little after the mouse, and a press on it plays the music ── */
if (motion && matchMedia('(hover: hover)').matches) {
  const main = $('#main');
  const onLamp = (e) => {
    const x = (e.clientX - vp.w / 2) / vp.h - cur.x, y = (vp.h / 2 - e.clientY) / vp.h - cur.foot;
    return cur.free > 0.9 && cur.power > 0.6 && Math.abs(x) < (cur.w / 2) * Math.cos(cur.yaw) && y > 0 && y < cur.h && !e.target.closest?.('a, button, input, h1, h2, p, .wall, .slices, header');
  };
  addEventListener('pointermove', (e) => { mouse.tx = (e.clientX / vp.w - 0.5) * 2; main.classList.toggle('press', onLamp(e)); }, { passive: true });
  main.addEventListener('click', (e) => { if (onLamp(e)) setSound(); });
}

if (!motion) { layout(); const n = vp.narrow; Object.assign(cur, n ? { x: 0.08, foot: 0, w: 0.34, h: 0.34, yaw: -0.4 } : { x: Math.min(0.46, (vp.w / vp.h) * 0.27), foot: -0.3, w: 0.64, h: 0.64, yaw: -0.4 }); }
$('.up').addEventListener('click', (e) => { e.preventDefault(); scrollTo({ top: 0, behavior: motion ? 'smooth' : 'instant' }); $('.brand').focus({ preventScroll: true }); });
let size = '';
const relayout = () => { const key = `${root.clientWidth}:${document.body.scrollHeight}:${window.innerHeight}`; if (key === size) return; size = key; layout(); wake(); };
layout(); sy = scrollY;
new ResizeObserver(relayout).observe(document.body); addEventListener('resize', relayout);
document.fonts?.ready.then(() => { size = ''; relayout(); });
wake();
