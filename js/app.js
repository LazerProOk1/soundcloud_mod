import { BARS, BAR_WIDE, CLOUD, EYE, between, createIcon, matrix, move, turn } from './icon.js';
import { createSound } from './sound.js';

const root = document.documentElement;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const part = (v, a, b) => clamp((v - a) / (b - a));
const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const inOut = (t) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2; };
const out = (t) => 1 - (1 - clamp(t)) ** 3;
const fall = (t) => clamp(t) ** 2;
const pop = (t) => { t = clamp(t); return t === 0 || t === 1 ? t : 1 + 2 ** (-9 * t) * Math.sin((t * 9 - 0.75) * 2.0944); };

const icon = root.classList.contains('motion') ? createIcon($('#icon')) : null;
if (!icon) root.classList.remove('motion');
const motion = !!icon;
const target = new Float32Array(10);
const sound = createSound(target);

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

const press = (list, on) => { for (const b of list) b.setAttribute('aria-pressed', String(b === on)); };

/* ── equalizer ── */
const EQ = { flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], bass: [6, 5, 4, 2, 0, 0, 0, 0, 0, 0], sub: [12, 12, 10, 7, 3, 0, -2, -4, -4, -5], treble: [0, 0, 0, 0, 0, 0, 2, 4, 5, 6], vocal: [-2, -1, 0, 2, 4, 4, 3, 1, 0, -1], rock: [4, 3, 1, 0, -1, 0, 2, 3, 4, 4] };
const eqBox = $('.eq'), bands = $$('[data-band]'), marksOf = $$('.eq label'), eqButtons = $$('[data-eq]');
const hot = new Float32Array(10);
// A column is never shorter than a ball: from the floor for −12 dB to the full height for +12.
const tallOf = (v) => 0.09 + (0.91 * (v + 12)) / 24;
let touched = false, drawing = false;
const numbers = $$('.eq label > b');
const setBand = (i, v) => { target[i] = v; sound.gain(i, v); const word = `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}`; bands[i].setAttribute('aria-valuetext', `${word} дБ`); numbers[i].textContent = word; marksOf[i].style.setProperty('--v', tallOf(v).toFixed(3)); };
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
const slices = $('.slices'), styles = $$('button', slices);
let chosen = false; // until somebody picks a style, the scroll shows them one after another
const show = (i) => { if (slices.dataset.open === String(i)) return; slices.dataset.open = i; press(styles, styles[i]); };
styles.forEach((b, i) => {
  const pick = () => { chosen = true; show(i); };
  b.addEventListener('click', pick); b.addEventListener('focus', pick);
  b.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) pick(); });
});

/* ── downloads: the page holds the links of one version, GitHub knows the newest ── */
const FILES = { setup: /-windows-x64-setup\.exe$/, portable: /portable.*\.zip$/, appimage: /\.AppImage$/, deb: /\.deb$/, rpm: /\.rpm$/, 'mac-arm': /-macos-arm64\.dmg$/, 'mac-intel': /-macos-x86_64\.dmg$/ };
const ua = navigator.userAgent, touch = /Android|iPhone|iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1);
let version = '2.1.0';
const row = (id) => $(`[data-file="${id}"]`);
const offer = () => {
  const own = touch ? null : /Windows/.test(ua) ? ['Windows', 'setup'] : /Linux/.test(ua) ? ['Linux', 'appimage'] : /Mac/.test(ua) ? ['macOS', 'mac-arm'] : null;
  for (const a of $$('[data-os]')) {
    a.textContent = own ? `Скачать для ${own[0]}` : a.closest('#download') ? 'Последняя версия на GitHub' : 'Выбрать версию';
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
    $('a', li).href = file.browser_download_url; $('b', li).textContent = `${Math.round(file.size / 1e6)} МБ`;
  }
  version = tag; offer();
}).catch(() => {});

/* ── where things are on the page ── */
const el = Object.fromEntries(['hero', 'window', 'lyrics', 'sound', 'offline', 'styles', 'more', 'download'].map((id) => [id, $(`#${id}`)]));
const seat = Object.fromEntries($$('[data-seat]').map((n) => [n.dataset.seat, n]));
const words = $$('.lines p').map((p) => $$('span', p)), lineBoxes = $$('.lines p');
const quiet = $$('.offline-text h2 span'), note = $('.offline-text p'), leftWord = $('.word.left'), rightWord = $('.word.right');
const heroFoot = $('.hero-foot'), windowText = $('#window .top'), lyricText = $('#lyrics .top'), soundPin = $('#sound .pin'), railBox = $('.rail');
const total = words.reduce((n, w) => n + w.length, 0) + 1;
const at = {}, vp = { w: 1, h: 1, a: 1 }, P = {};
const SHOTS = ['blue', 'pink', 'emerald'], GLOW = { blue: [0.0, 0.17, 0.30], pink: [0.36, 0.02, 0.17], emerald: [0.0, 0.25, 0.05] }, ORANGE = [1, 0.13, 0.005];
const small = matchMedia('(max-width: 700px)'), narrow = matchMedia('(max-width: 860px)');
const loading = new Set(), ready = new Set();
const shot = (name) => { const id = small.matches ? `n-${name}` : name; if (!icon.has(id) && !loading.has(id)) { loading.add(id); icon.load(id, `./assets/app/${id}.webp`).then(() => { ready.add(id); wake(); }, () => loading.delete(id)); } return icon.has(id) ? id : [...ready][0] ?? 'dark'; };

/** A box of the page in heights of the screen, with the middle of the screen at 0, 0. `from` is the top it is measured from. */
const box = (n, from) => { const r = n.getBoundingClientRect(); return { x: (r.left + r.width / 2 - vp.w / 2) / vp.h, y: 0.5 - (r.top + r.height / 2 - from) / vp.h, w: r.width / vp.h, h: r.height / vp.h }; };
const layout = () => {
  vp.w = root.clientWidth; vp.h = $('#window .pin').clientHeight || innerHeight; vp.a = vp.w / vp.h;
  if (!motion) return;
  const { w, h } = vp;
  icon.resize(w, h);
  const tall = small.matches, ratio = tall ? 1400 / 1707 : 1.6, top = $('#window .top'), under = top.offsetTop + top.offsetHeight + h * 0.035, room = h * 0.93 - under;
  let ww = tall ? w - 40 : Math.min(w * 0.8, 1600), hh = ww / ratio; if (hh > room) { hh = room; ww = hh * ratio; }
  const win = $('.window'); root.style.setProperty('--win-w', `${ww}px`); root.style.setProperty('--win-h', `${hh}px`); win.style.top = `${under + (room - hh) / 2}px`;
  for (const [k, n] of Object.entries(el)) { const r = n.getBoundingClientRect(); at[k] = { top: (r.top + scrollY) / h, len: r.height / h - 1 }; }
  const pin = (id) => $('.pin', el[id]).getBoundingClientRect().top;
  P.hero = box(seat.hero, -scrollY); P.window = box(win, pin('window')); P.offline = box(seat.offline, pin('offline')); P.download = box(seat.download, -scrollY + at.download.top * h);
  const base = pin('lyrics');
  P.lines = lineBoxes.map((n) => box(n, base)); P.words = words.map((l) => l.map((n) => box(n, base)));
  { const css = getComputedStyle(lineBoxes[0]); P.row = parseFloat(css.lineHeight) / h; P.em = parseFloat(css.fontSize) / h; }
  const e = $('.eq').getBoundingClientRect(), c = marksOf[0].getBoundingClientRect(), tallest = c.height - 34, ep = pin('sound');
  P.eq = { x: (e.left - w / 2) / h, step: e.width / 10 / h, foot: 0.5 - (c.top + tallest - ep) / h, tall: tallest / h, r: Math.min(e.width / 10 * 0.29, 40) / h };
};

/* ── springs: nothing on the page moves without weight ── */
const springs = new Map();
let still = true, step = 0.016;
const follow = (name, to, speed = 13, damp = 0.8) => {
  let s = springs.get(name); if (!s) springs.set(name, (s = { x: to, v: 0 }));
  if (still) { s.x = to; s.v = 0; return to; }
  for (let left = step; left > 0; left -= 0.008) { const dt = Math.min(0.008, left); s.v += (speed * speed * (to - s.x) - 2 * damp * speed * s.v) * dt; s.x += s.v * dt; }
  return s.x;
};
const kick = (name, v) => { const s = springs.get(name); if (s) s.v += v; };

/* ── the story ── */
const live = new Float32Array(10), level = new Float32Array(10), shown = new Float32Array(10);
const marks = Array.from({ length: 10 }, () => ({ p: [0, 0, 0], q: [0, 0, 0, 1], half: [0, 0, 0], cap: 0 }));
const ends = [1, 1, 1, 1, 1];
const cloud = { p: [0, 0, 0], q: [0, 0, 0, 1], s: [0, 0, 0], tint: [0.93, 0.925, 0.92] };
const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
let last = 0, sy = scrollY / innerHeight, opened = scrollY > innerHeight * 0.3 ? 9 : 0, raf = 0, slow = 0, ripple = -9, was = { shot: 0, side: 0, hop: 0, cloud: 0 }, seen = {};
const wave = () => { ripple = last / 1000; };

/** How far the scene is from its pinned place, up is more. */
const drift = (id, y) => { const { top, len } = at[id]; return y < top ? y - top : y > top + Math.max(len, 0) ? y - top - Math.max(len, 0) : 0; };

function pose(T, playing) {
  const { a } = vp, raw = scrollY / vp.h, y = sy, thin = narrow.matches;
  const tw = y - at.window.top, tl = y - at.lyrics.top, ts = y - at.sound.top, to = y - at.offline.top, td = y - at.download.top;
  const second = y > (at.styles.top + at.download.top - 1) / 2 + 0.2; // the icon waits above the page, then below it
  if (second !== was.second) { still = true; was.second = second; }

  /* the tile: icon → window → the whole screen → icon */
  const icon_ = (s, yaw) => ({ x: s.x, y: s.y, w: s.w, h: s.w, d: s.w * 0.1, round: s.w * 0.21875, bevel: s.w * 0.062, pillow: 0.16, yaw });
  const blend = (p, q, k) => { const o = {}; for (const n in p) o[n] = mix(p[n], q[n], k); return o; };
  const W = P.window, full = { x: 0, y: 0, w: a + 0.5, h: 1.5, d: 0.02, round: 0.01, bevel: 0.004, pillow: 0.05, yaw: -Math.PI * 2 };
  const rest = -0.42, k1 = inOut(part(tw, -0.94, -0.06)), k2 = inOut(part(tl, -0.86, -0.22)), k3 = inOut(part(to, -0.94, -0.12));
  let g = second ? icon_(P.download, rest) : icon_(P.hero, rest);
  if (!second) {
    if (k1 > 0) g = blend(g, { x: W.x, y: W.y, w: W.w, h: W.h, d: 0.012, round: Math.min(0.018, W.w * 0.012 + 0.004), bevel: 0.004, pillow: 0.02, yaw: -Math.PI * 2 }, k1);
    if (k2 > 0) g = blend(g, full, k2);
    if (k3 > 0) g = blend(g, icon_(P.offline, -Math.PI * 2 + 0.44), k3);
  }
  const off = second ? raw - at.download.top : Math.max(0, raw - at.offline.top - at.offline.len);
  const t = {}; for (const n of ['x', 'y', 'w', 'h', 'd', 'round', 'bevel', 'pillow']) t[n] = follow(`t${n}`, g[n], 17, 1);
  const free = second ? 1 : 1 - Math.min(1, k1) + k3, calm = clamp(free, 0.12, 1) * (1 - (second ? 0 : k2 * (1 - k3)));
  const yaw = follow('yaw', g.yaw, 11, 0.72), press = follow('press', 0, 20, 0.32);
  // The first time the icon comes in turning, then its parts jump out of it one after another.
  const come = out(part(opened, 0.05, 1.25)), size = mix(0.5, 1, come);
  const tq = turn(yaw + mouse.x * 0.24 * calm - (1 - come) * 3.6, -mouse.y * 0.12 * calm + press * 0.12);
  const tm = matrix(tq), s = t.w, tileH = t.h * size, tp = [t.x, t.y + off - (t.h - tileH) / 2, press * 0.05];
  const half = [(t.w * size) / 2, tileH / 2, (t.d * size)];

  /* what the face shows */
  const shut = part(tl, -1.0, -0.66), open = second || k3 > 0 ? 0 : yaw < -2.4 && tw > -1 ? 1 - ease(shut) : 0;
  const n1 = part(tw, 0.32, 0.6), n2 = part(tw, 0.86, 1.14), turnNow = n2 > 0 ? 2 : n1 > 0 ? 1 : 0;
  if (turnNow !== was.shot) { was.shot = turnNow; if (tw > 0) wave(); }
  const from = SHOTS[Math.max(0, turnNow - 1)], to_ = SHOTS[turnNow], face = turnNow === 2 ? n2 : turnNow === 1 ? n1 : 0;
  if (opened > 1.2 || tw > -0.5) for (const n of SHOTS) shot(n);
  const glows = open * part(-yaw, 4.3, 5.6), colour = glows > 0 ? GLOW[from].map((v, i) => mix(ORANGE[i], mix(v, GLOW[to_][i], ease(face)), glows)) : ORANGE;

  /* the bars */
  const beatOf = (i) => { const l = playing ? Math.max(level[i * 2 > 9 ? 9 : i * 2], level[Math.min(9, i * 2 + 1)]) : 0.5 + 0.5 * Math.sin(T * 2.3 - i * 0.95); return playing ? (l - 0.35) * 0.9 : (l - 0.5) * 0.16; };
  const since = T - ripple, rip = (i) => { const q = since - i * 0.055; return q > 0 && q < 1.6 ? 0.42 * Math.sin(q * 17) * Math.exp(-q * 4.2) : 0; };
  // Without the cloud the five bars take the whole tile.
  const gone = second ? 0 : ease(part(to, 0.34, 0.72)), leave = second ? 0 : part(to, 0.16, 0.78);
  const WIDE = [0.115, 0.2, 0.275, 0.2, 0.115];
  const kPill = (i) => part(tl, -0.62 + i * 0.035, -0.16 + i * 0.035), kBall = (i) => ease(part(tl, 0.03 + i * 0.03, 0.2 + i * 0.03));
  const long = at.lyrics.len, pos = part(tl, 0.27, long - 0.04) * (total - 0.001);
  const margin = Math.max(0.02, (a - W.w) / 2), group = thin ? 0.24 : clamp(margin * 2.1, 0.2, 0.4);
  let before = 0;
  for (let i = 0; i < 10; i++) {
    const m = marks[i], own = i < 5, line = own ? i : i - 5, col = own ? i * 2 : line * 2 + 1, b = BARS[line];
    // 1. on the tile
    const kPart = pop(part(opened, 0.72 + line * 0.075, 1.5 + line * 0.075));
    const lx = follow(`lx${i}`, mix(b.x, (line - 2) * 0.155, gone), 12 - line, 0.6), lh = follow(`lh${i}`, mix(b.half, WIDE[line], gone), 13 - line, 0.5), lw = follow(`lw${i}`, mix(BAR_WIDE, 0.036, gone), 12, 0.7);
    const alive = 1 + beatOf(line) * (1 + gone * 0.5) + rip(line);
    const local = [lx * s * size, b.y * s * size, half[2]];
    const on = move(tm, local).map((v, k) => v + tp[k]);
    // 2. in the air
    let f = { x: 0, y: 0, z: 0.1, r: 0.01, l: 0.05, cap: 0, roll: 0, yaw: 0, up: 0 }, bound = 0;
    const kOut = second ? 0 : ease(part(tw, -0.97 + line * 0.02, -0.55 + line * 0.03)), kIn = ease(part(to, -0.86 + line * 0.05, -0.24 + line * 0.05));
    const beside = { x: thin ? -W.w / 2 + 0.03 + line * group * 0.075 : -W.w / 2 - margin * 0.62 + (line - 2) * group * 0.075 + group * 0.05, y: W.y - W.h / 2 + (thin ? -0.045 : group * 0.32 + 0.02), z: 0.13, r: BAR_WIDE * group * 1.15, l: b.half * group * 1.25 * alive, cap: 0, roll: -0.10, yaw: 0.35 };
    f = { ...f, ...beside, up: Math.min(0, raw - at.window.top) * 0.35 };
    if (kPill(line) > 0 && own) { // they lie down as lines of text, then roll up into balls
      const L = P.lines[line], kp = inOut(kPill(line)), kb = kBall(line), r0 = P.em * 0.4, rb = P.em * 0.17, left = L.x - L.w / 2;
      const len = Math.max(r0, (L.w * (1 - kb)) / 2), pill = { x: left + Math.max(len, r0) - (kb * (r0 + rb * 1.35)), y: L.y, z: 0.022, r: mix(r0, rb, kb), l: Math.max(len, mix(r0, rb, kb)) * (kb >= 1 ? rb / r0 : 1), cap: 1, roll: Math.PI / 2, yaw: 0 };
      if (kb >= 1) pill.l = pill.r;
      for (const n of ['x', 'y', 'z', 'r', 'cap', 'roll', 'yaw']) f[n] = mix(f[n], pill[n], kp);
      const grow = inOut(part(kPill(line), 0.45, 1)); f.x += mix(-(pill.l - r0) * kp, 0, grow); f.l = mix(f.l, mix(r0 * 1.6, pill.l, grow), kp); // first it turns, then it stretches
      f.up = mix(f.up, drift('lyrics', raw), kp);
      const q = pos - before, w = P.words[line], n = w.length; // the ball: it lands on a word, and the word lights up
      if (kb >= 1) {
        const spot = (j) => (j < 0 ? { x: left - rb * 1.35, y: P.words[line][0].y } : j >= n ? { x: w[n - 1].x + w[n - 1].w / 2 + rb * 1.7, y: w[n - 1].y - P.em * 0.3 + rb } : { x: w[j].x, y: w[j].y + P.em * 0.40 + rb });
        const j = Math.floor(clamp(q, 0, n)), e = clamp(q - j), A = spot(j - 1), B = spot(Math.min(j, n)), high = line ? P.row - P.em * 0.8 - rb * 2 : P.em * 1.1, hop = Math.min(high, 0.02 + Math.abs(B.x - A.x) * 0.3) * 4 * e * (1 - e); // it stays under the line above
        const c = q <= 0 ? spot(-1) : q >= n + 1 ? spot(n) : { x: mix(A.x, B.x, e), y: mix(A.y, B.y, e) + hop };
        const fast = q > 0 && q < n + 1 ? Math.abs(1 - 2 * e) : 0, hit = q > 0 && q < n + 1 ? Math.max(0, 1 - Math.min(e, 1 - e) * 9) : 0;
        f.x = c.x; f.y = c.y; f.z = 0.03; f.r = rb * (1 + fast * 0.16 - hit * 0.30); f.l = rb * (1 - fast * 0.10 + hit * 0.22); f.cap = 0; bound = 1;
      }
    }
    if (ts > -0.95) { // the balls drop to the floor and grow into columns, one ball gives two
      const E = P.eq, ks = inOut(part(ts, -0.8 + col * 0.022, -0.34 + col * 0.022));
      const tallNow = Math.max(E.r * 2, tallOf(shown[col]) * E.tall * (1 + (playing ? (level[col] - 0.4) * 0.10 : 0)));
      const h = mix(E.r * 2, tallNow, ease(part(ts, -0.42 + col * 0.022, -0.12 + col * 0.022))), post = { x: E.x + E.step * (col + 0.5), y: E.foot + h / 2, z: 0.03, r: E.r, l: h / 2, cap: 1, roll: 0, yaw: 0 };
      const ball = own ? { ...f } : { x: P.lines[line].x + P.lines[line].w / 2, y: P.lines[line].y, z: 0.03, r: 0, l: 0, cap: 1, roll: 0, yaw: 0, up: drift('lyrics', raw) };
      for (const n of ['x', 'z', 'r', 'l', 'cap', 'roll', 'yaw']) f[n] = mix(ball[n], post[n], ks);
      f.y = mix(ball.y, post.y, fall(ks)); f.up = mix(ball.up, drift('sound', raw), ks); bound = ks >= 1 ? 1 : 0;
    } else if (!own) f.r = f.l = 0;
    const fast = bound ? 30 : 15 - line * 0.7, damp = bound ? 0.9 : 0.68;
    const p = {}; for (const n of ['x', 'y', 'z', 'r', 'l', 'cap', 'roll', 'yaw']) p[n] = follow(`f${n}${i}`, f[n], fast, damp);
    const depth = 1 - p.z / EYE; // nearer things look bigger: keep them where the page wants them
    if (own) { const L = P.lines[line]; ends[line] = kBall(line) <= 0 ? 1 : kBall(line) >= 1 && p.l < p.r * 1.6 ? 0 : clamp((p.x + p.l - L.x + L.w / 2) / L.w); } // the text shows where the stick has gone
    // 3. between the two
    const kFree = clamp(follow(`k${i}`, second ? 0 : kOut * (1 - kIn), 16, 0.8)), arc = Math.sin(Math.PI * kFree) * 0.12;
    const fade = own ? 1 : 1 - kIn, x = p.x + mouse.x * p.z * 0.10, py = p.y + f.up + mouse.y * p.z * 0.06;
    m.p = [mix(on[0], x * depth, kFree), mix(on[1], py * depth, kFree), mix(on[2], p.z, kFree) + arc];
    m.q = between(tq, turn(p.yaw, 0, p.roll), kFree);
    const rOn = Math.max(0, lw * s * size * (own ? kPart : 0)), hOn = lh * s * size * alive * (own ? kPart : 0);
    m.half = [Math.max(1e-5, mix(rOn, p.r * depth, kFree) * fade), Math.max(1e-5, mix(hOn, p.l * depth, kFree) * fade), Math.max(1e-5, mix(rOn * 1.65, p.r * depth, kFree) * fade)];
    m.cap = clamp(p.cap * kFree); m.near = Math.max(1 - kFree * 1.6, k2 * (1 - k3), 0);
    if (own) before += words[line].length;
  }

  /* the cloud */
  {
    const kOut = second ? 0 : ease(part(tw, -0.98, -0.5)), back = ease(part(to, -0.8, -0.1)), kPart = pop(part(opened, 1.12, 1.95));
    const local = [CLOUD.x * s * size, CLOUD.y * s * size, half[2]], on = move(tm, local).map((v, k) => v + tp[k]);
    const wide = clamp(margin * 2.4, 0.3, 0.5), over = { x: thin ? W.w / 2 - 0.05 : Math.min(W.w / 2 + margin * 0.3, a / 2 - 0.07 - wide * 0.2), y: W.y + W.h / 2 - (thin ? -0.035 : 0.05), z: 0.14, s: thin ? 0.3 : wide, yaw: -0.22, roll: -0.14, up: Math.min(0, raw - at.window.top) * 0.35 };
    const sings = thin ? { x: a / 2 - 0.09, y: -0.435, z: 0.10, s: 0.3, yaw: -0.25, roll: -0.14 } : { x: a / 2 - 0.17, y: -0.25, z: 0.12, s: 0.62, yaw: -0.25, roll: -0.14 };
    const kl = inOut(part(tl, -0.8, -0.1)), aside = inOut(part(ts, -0.95, -0.35));
    let f = blend(over, { ...sings, up: drift('lyrics', raw) }, kl);
    f = blend(f, { x: a / 2 + 0.5, y: 0.5, z: 0.3, s: 0.7, yaw: -0.9, roll: -0.5, up: 0 }, aside);
    // The internet is gone: it tears off, turns grey and floats away.
    const away = { x: P.offline.x + 0.30, y: 0.95, z: 0.55, s: P.offline.w * 1.15, yaw: 0.7, roll: -0.55, up: 0 }, torn = fall(leave) * 0.6 + leave * 0.4;
    if (to > 0) f = away;
    if (second) f = { x: P.download.x + 0.06, y: P.download.y + 0.38, z: 0.25, s: P.download.w * pop(part(td, -0.42, -0.24)), yaw: 0.45, roll: 0.2, up: raw - at.download.top };
    const land = second ? 1 - fall(part(td, -0.26, -0.05)) : to > 0 ? torn : kOut * (1 - back);
    const p = {}; for (const n of ['x', 'y', 'z', 's', 'yaw', 'roll']) p[n] = follow(`c${n}`, f[n], 11, 0.72);
    const k = clamp(follow('ck', land, 17, 0.85)), hop = Math.floor(pos), landed = second && k < 0.02;
    if (hop !== was.hop) { was.hop = hop; if (tl > 0.1 && tl < long) kick('squash', -2.2); }
    if (landed !== was.landed) { was.landed = landed; if (landed) { kick('press', -3.6); kick('squash', -5); wave(); } }
    const squash = follow('squash', 0, 19, 0.3), arc = Math.sin(Math.PI * k) * (second ? 0.05 : 0.10), grey = to > -0.2 && !second ? leave : 0;
    cloud.p = [mix(on[0], p.x + mouse.x * p.z * 0.12, k), mix(on[1], p.y + f.up + mouse.y * p.z * 0.08 + Math.sin(T * 0.9) * 0.006, k), mix(on[2], p.z, k) + arc];
    cloud.q = between(tq, turn(p.yaw + Math.sin(T * 0.6) * 0.06, 0, p.roll), k);
    const S = mix(s * size, p.s, k) * kPart, swell = playing ? (level[1] - 0.4) * 0.05 : 0;
    cloud.s = [S * (1 - squash * 0.35 + swell), S * (1 + squash * 0.7 + swell), S];
    cloud.near = Math.max(1 - k * 1.6, second ? 0 : k2 * (1 - k3), 0);
    cloud.tint = [mix(0.93, 0.36, grey), mix(0.925, 0.40, grey), mix(0.92, 0.47, grey)];
  }

  // The floor touches the lowest point of the tile, however it is turned.
  const [ux, uy, uz] = [tm[1], tm[4], tm[7]].map(Math.abs), edge = t.bevel * size, corner = Math.max(t.round * size, edge);
  const ground = tp[1] - (ux * (half[0] - corner) + uy * (half[1] - corner) + Math.hypot(ux, uy) * (corner - edge) + uz * (half[2] - edge) + edge) - 0.0015, lamp = [tp[0], tp[1], half[0] * Math.abs(Math.cos(yaw)) + half[2] * Math.abs(Math.sin(yaw)), half[1]];
  icon.draw({ time: T % 600, ground, floor: ground > -0.53 && ground < 1.2 ? 1 : 0, room: colour.map((v) => v * glows), glow: colour, power: come * mix(0.95, 1.15, glows), lamp,
    tile: { p: tp, q: tq, half, round: t.round * size, bevel: t.bevel * size, pillow: t.pillow, open, face, old: shot(from), new: shot(to_), heart: small.matches ? [0.661, 0.378] : [0.592, 0.329] }, marks, cloud,
    slots: [P.eq.x + P.eq.step / 2, P.eq.step, P.eq.foot + drift('sound', raw), P.eq.tall], slot: [P.eq.r, second ? 0 : ease(part(ts, -0.75, -0.35)) * (1 - ease(part(to, -0.98, -0.8)))] });
  Object.assign(seen, { x: tp[0], y: tp[1], w: half[0], h: half[1], icon: open === 0 && half[0] < 0.4 && Math.abs(tp[1]) < 0.6 });

  /* what the page itself does */
  let count = 0;
  words.forEach((line, i) => {
    const box_ = lineBoxes[i]; box_.style.clipPath = ends[i] <= 0 ? 'none' : `inset(-20% 0 -20% ${(ends[i] * 100).toFixed(1)}%)`; box_.style.opacity = tl < -0.12 ? 0 : 1;
    line.forEach((w, j) => { const f = clamp((pos - count - j - 1) * 1.25).toFixed(3); if (w.f !== f) { w.f = f; w.style.setProperty('--f', f); } });
    count += line.length;
  });
  quiet[0].style.opacity = part(to, -0.35, 0.0); quiet[1].style.opacity = ease(part(to, 0.5, 0.66)); quiet[1].style.translate = `0 ${((1 - out(part(to, 0.48, 0.74))) * 0.35).toFixed(3)}em`; note.style.opacity = part(to, 0.7, 0.86);
  heroFoot.style.opacity = 1 - part(raw, 0.06, 0.3); windowText.style.opacity = part(tw, -0.26, -0.04); windowText.style.translate = `0 ${(Math.min(0, raw - at.window.top) * 100).toFixed(2)}svh`; lyricText.style.opacity = part(tl, -0.5, -0.3);
  soundPin.style.opacity = Math.min(part(ts, -0.75, -0.45), 1 - part(to, -0.95, -0.68)); railBox.style.opacity = part(raw, 0.35, 0.7); railBox.style.visibility = raw < 0.35 ? 'hidden' : '';
  const spread = clamp(raw * 1.1); leftWord.style.translate = `${(-spread * 16).toFixed(2)}vw 0`; rightWord.style.translate = `${(spread * 16).toFixed(2)}vw 0`;

  if (!chosen) show(y < at.styles.top - 0.3 ? 2 : y < at.styles.top + 0.16 ? 1 : 0);

  // The curve bends by itself while the scene comes, until somebody touches it.
  if (!touched) {
    const k = ease(part(ts, -0.1, 0.35)) * (1 - ease(part(to, -0.9, -0.5))); let moved = false;
    EQ.sub.forEach((v, i) => { const q = Math.round(v * k * 2) / 2; if (q !== target[i]) { moved = true; bands[i].value = q; setBand(i, q); } });
    if (moved) mark(k);
  }
}
const mark = (k) => press(eqButtons, eqButtons[k > 0.98 ? 2 : k < 0.02 ? 0 : 9]);

/* ── the rail ── */
const rail = $$('.rail a').map((n) => ({ n, id: n.hash.slice(1) }));
// Each scene has a place where it says the most: that is where the rail stops.
const REST = { window: 0.1, lyrics: 0.62, sound: 0.36, offline: 0.95 };
if (motion) for (const r of rail) r.n.addEventListener('click', (e) => { if (!(r.id in REST)) return; e.preventDefault(); scrollTo({ top: (at[r.id].top + REST[r.id]) * vp.h }); });
const point = () => { const y = scrollY / vp.h + 0.45; let now = null; for (const r of rail) if (y >= at[r.id]?.top) now = r; if (now?.id === 'offline' && y > at.styles.top + 0.3) now = null; for (const r of rail) if ((r === now) !== r.n.hasAttribute('aria-current')) r.n.toggleAttribute('aria-current', r === now); };

const bars = $$('.sound b');
function frame(now) {
  raf = 0;
  step = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
  const near = (speed) => 1 - Math.exp(-step * speed), playing = sound.read(live), T = now / 1000;
  if (!playing) for (let i = 0; i < 10; i++) live[i] = 0.4;
  for (let i = 0; i < 10; i++) { hot[i] = Math.max(0, hot[i] - step); shown[i] += (target[i] - shown[i]) * near(20); level[i] += (live[i] - level[i]) * near(live[i] > level[i] ? 26 : 9); }
  bars.forEach((b, i) => { b.style.transform = `scaleY(${playing ? clamp(0.2 + level[[1, 3, 5, 7][i]] * 0.9, 0.2, 1).toFixed(3) : [0.35, 0.7, 0.5, 0.25][i]})`; });
  if (motion) {
    const y = scrollY / vp.h; if (Math.abs(y - sy) > 3) sy = y; sy += (y - sy) * near(12); if (Math.abs(y - sy) < 0.0004) sy = y;
    opened += step; mouse.x += (mouse.tx - mouse.x) * near(5); mouse.y += (mouse.ty - mouse.y) * near(5);
    pose(T, playing); still = false;
    if (step > 0.024 && now > 4000) { if (++slow > 40) { slow = -200; icon.lighter(); } } else if (slow > 0) slow -= 0.25;
  }
  if (motion || playing || drawing) wake();
}
function wake() { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); }
document.addEventListener('visibilitychange', () => { last = performance.now(); wake(); });

/* ── the icon looks after the mouse, and a press on it plays the music ── */
if (motion) {
  const main = $('#main');
  const onIcon = (e) => { const x = (e.clientX - vp.w / 2) / vp.h, y = 0.5 - e.clientY / vp.h; return seen.icon && Math.abs(x - seen.x) < seen.w && Math.abs(y - seen.y) < seen.h && !e.target.closest?.('a, button, input, p, dl'); };
  if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', (e) => { mouse.tx = (e.clientX / vp.w - 0.5) * 2; mouse.ty = (0.5 - e.clientY / vp.h) * 2; main.classList.toggle('press', onIcon(e)); }, { passive: true });
  main.addEventListener('click', (e) => { if (!onIcon(e)) return; kick('press', -4); kick('squash', -3); wave(); setSound(); });
  addEventListener('scroll', point, { passive: true });
}
$('.up').addEventListener('click', (e) => { e.preventDefault(); scrollTo({ top: 0 }); $('.brand').focus({ preventScroll: true }); });
let size = '';
const relayout = () => { const key = `${root.clientWidth}:${document.body.scrollHeight}:${innerHeight}`; if (key === size) return; size = key; layout(); if (motion) { still = true; point(); } wake(); };
layout(); sy = scrollY / vp.h; preset('flat');
new ResizeObserver(relayout).observe(document.body); addEventListener('resize', relayout);
document.fonts?.ready.then(() => { size = ''; relayout(); });
wake();
