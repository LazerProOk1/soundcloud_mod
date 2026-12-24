// The music of the site, written as code: sixteen bars at 100 beats a minute, three turns of a record
// in nine beats. Rendered by render.html into the files of assets/music; nothing here is a recording.
export const BPM = 100, BARS = 16, STEP = 60 / BPM / 4, LOOP = BARS * 16 * STEP;
const SWING = 0.17; // how late every second sixteenth is, in steps
const hz = (n) => 440 * 2 ** ((n - 69) / 12);

// A flat major: the fourth step, the fifth, the sixth, the third, and home the second time round.
const CHORDS = [
  { bass: 37, keys: [53, 56, 60, 63] }, { bass: 39, keys: [55, 58, 60, 65] },
  { bass: 41, keys: [56, 60, 63, 67] }, { bass: 36, keys: [55, 58, 63, 67] },
  { bass: 37, keys: [56, 60, 63, 65] }, { bass: 39, keys: [55, 58, 63, 65] },
  { bass: 32, keys: [55, 58, 60, 63] }, { bass: 36, keys: [56, 58, 63, 67] },
];
// The tune of the second half: [step, note, length], bar by bar.
const TUNE = [
  [[0, 75, 5.6], [6, 77, 1.8], [8, 72, 5.6], [14, 70, 1.8]], [[0, 72, 3.8], [4, 70, 3.8], [8, 67, 6]],
  [[0, 68, 5.6], [6, 72, 1.8], [8, 75, 5.6], [14, 77, 1.8]], [[0, 75, 7.6], [8, 70, 6]],
  [[0, 75, 5.6], [6, 77, 1.8], [8, 80, 3.8], [12, 77, 3.8]], [[0, 75, 3.8], [4, 72, 3.8], [8, 70, 5.6], [14, 72, 1.8]],
  [[0, 72, 9.6], [10, 70, 1.8], [12, 68, 3.8]], [[0, 67, 3.6], [4, 68, 9]],
];
const PLUCKS = [[0, 0], [3, 2], [6, 3], [8, 1], [11, 2], [14, 3]];
const KICKS = [[0, 1], [7, 0.45], [10, 0.86]];

/** Repeatable chance, so that every render is the same. */
function dice(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

function hall(ctx, seconds) {
  const rate = ctx.sampleRate, n = Math.floor(rate * seconds), ir = ctx.createBuffer(2, n, rate), rnd = dice(11);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c); let low = 0, high = 0;
    for (let i = Math.floor(rate * 0.018); i < n; i++) {
      const t = i / rate, soft = 0.12 + 0.62 * Math.exp(-t * 2.2); // the walls eat the highs first
      low += ((rnd() * 2 - 1) - low) * soft; high += (low - high) * 0.02;
      d[i] = (low - high) * Math.exp((-6.9 * t) / seconds) * Math.min(1, (t - 0.018) * 60);
    }
    for (const [ms, g] of [[21 + c * 4, 0.5], [34 - c * 5, 0.38], [52 + c * 7, 0.26]]) d[Math.floor((rate * ms) / 1000)] += g;
  }
  return ir;
}
const curve = (drive) => { const c = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = i / 1024 - 1; c[i] = Math.tanh(x * drive) / Math.tanh(drive); } return c; };

/** One part of the band on its own: 'keys', 'beat' or 'lead'. */
export function play(ctx, part, times) {
  const node = (make, set = {}) => { const n = ctx[make](); for (const [k, v] of Object.entries(set)) { if (n[k] instanceof AudioParam) n[k].value = v; else n[k] = v; } return n; };
  const chain = (...all) => { all.reduce((a, b) => (a.connect(b), b)); return all[0]; };
  const out = node('createGain', { gain: { keys: 0.8, beat: 0.66, lead: 1.25 }[part] });
  // Each part gets its own place: the drums leave the middle alone, the keys and the tune get their air back.
  const tone = part === 'beat' ? [[95, -1], [500, -2], [3000, 5]] : [[95, -2.5], [520, -4.5], [2600, 9]];
  chain(out, node('createBiquadFilter', { type: 'lowshelf', frequency: tone[0][0], gain: tone[0][1] }), node('createBiquadFilter', { type: 'peaking', frequency: tone[1][0], Q: 0.7, gain: tone[1][1] }), node('createBiquadFilter', { type: 'peaking', frequency: tone[2][0], Q: 0.5, gain: tone[2][1] }), node('createBiquadFilter', { type: 'highshelf', frequency: 6000, gain: 5 }), node('createGain', { gain: 0.8 }), ctx.destination);
  const wet = node('createGain'), room = ctx.createConvolver(); room.buffer = hall(ctx, 2.7);
  chain(wet, room, out);
  const pump = node('createGain'); pump.connect(out); // makes room for the kick
  let rnd = dice(part.length * 977);
  const when = (loop, bar, step) => (((loop * BARS + bar) * 16 + step + (step % 2 >= 1 ? SWING : 0)) * STEP) + 0.004;
  const osc = (type, f, at, len, to, detune = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune; o.connect(to); o.start(at); o.stop(at + len); return o; };
  const fall = (at, peak, attack, decay, to) => { const g = node('createGain', { gain: 0 }); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + attack); g.gain.setTargetAtTime(0, at + attack, decay); g.connect(to); return g; };
  const pan = (x, to) => { const p = node('createStereoPanner', { pan: x }); p.connect(to); return p; };

  // An electric piano: a sine bent by another one, brighter the harder the key is hit.
  const trem = node('createGain', { gain: 1 }), left = pan(-0.75, trem), right = pan(0.75, trem);
  if (part === 'keys') {
    const swing = node('createOscillator'); swing.frequency.value = 24 / LOOP;
    const a = node('createGain', { gain: 0.22 }), b = node('createGain', { gain: -0.22 });
    swing.connect(a); swing.connect(b);
    const l = node('createGain'), r = node('createGain'); a.connect(l.gain); b.connect(r.gain); swing.start();
    left.disconnect(); right.disconnect(); chain(left, l, trem); chain(right, r, trem);
    const warm = node('createWaveShaper', { curve: curve(1.5), oversample: '2x' });
    chain(trem, node('createBiquadFilter', { type: 'highpass', frequency: 130 }), warm, node('createBiquadFilter', { type: 'lowpass', frequency: 7000, Q: 0.4 }), node('createBiquadFilter', { type: 'peaking', frequency: 270, Q: 0.8, gain: -4 }), node('createBiquadFilter', { type: 'highshelf', frequency: 1500, gain: 5 }), pump);
    const send = node('createGain', { gain: 0.34 }); warm.connect(send); send.connect(wet);
  }
  const key = (at, note, len, vel) => {
    const f = hz(note), g = node('createGain', { gain: 0 }), decay = 1.5 * 2 ** ((60 - note) / 24);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.17 * vel, at + 0.004); g.gain.setTargetAtTime(0.028 * vel, at + 0.004, decay * 0.45);
    g.gain.setTargetAtTime(0, at + len, 0.09);
    const end = len + 0.7, c = osc('sine', f, at, end, g), low = osc('sine', f, at, end, fall(at, 0.05 * vel, 0.006, 0.7, g));
    void low;
    osc('sine', f * 1.001, at, end, fall(at, f * 1.7 * vel, 0.002, 0.5, c.frequency));
    osc('sine', f * 14, at, 0.3, fall(at, f * 1.1 * vel, 0.001, 0.045, c.frequency));
    const x = (note - 60) / 14; g.connect(x < 0 ? left : right); const c2 = node('createGain', { gain: 0.62 }); g.connect(c2); c2.connect(x < 0 ? right : left);
  };
  const padIn = node('createBiquadFilter', { type: 'lowpass', frequency: 1150, Q: 0.6 });
  if (part === 'keys') {
    const breath = node('createOscillator'), deep = node('createGain', { gain: 520 }); breath.frequency.value = 1 / (LOOP / 4); chain(breath, deep); deep.connect(padIn.frequency); breath.start();
    chain(padIn, node('createBiquadFilter', { type: 'highpass', frequency: 190 }), pump); const s = node('createGain', { gain: 0.5 }); padIn.connect(s); s.connect(wet);
  }

  // Plucks and a soft whistle, with an echo that walks from side to side.
  const echoIn = node('createGain', { gain: 0.42 });
  if (part === 'lead') {
    const a = node('createDelay', { delayTime: STEP * 3 }), b = node('createDelay', { delayTime: STEP * 3 }), back = node('createGain', { gain: 0.42 }), dull = node('createBiquadFilter', { type: 'lowpass', frequency: 2600 });
    chain(echoIn, dull, a, b, back); back.connect(dull); a.connect(pan(-0.7, out)); b.connect(pan(0.7, out));
    const s = node('createGain', { gain: 0.3 }); a.connect(s); s.connect(wet);
  }
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1; }
  const hiss = (at, type, f, Q, peak, attack, decay, to) => { const n = node('createBufferSource', { buffer: noise }), q = node('createBiquadFilter', { type, frequency: f, Q }); chain(n, q, fall(at, peak, attack, decay, to)); n.start(at, rnd()); n.stop(at + decay * 8 + 0.02); };
  const drums = node('createWaveShaper', { curve: curve(1.35), oversample: '2x' });
  chain(drums, out);

  for (let loop = 0; loop < times; loop++) for (let bar = 0; bar < BARS; bar++) {
    if (!bar) rnd = dice(part.length * 977); // every round is the same, or the seam would click
    const chord = CHORDS[bar % 8], next = CHORDS[(bar + 1) % 8], T = (s) => when(loop, bar, s), second = bar >= 8;
    for (const [s, v] of KICKS) { const at = T(s); pump.gain.setTargetAtTime(1 - 0.42 * v, at, 0.006); pump.gain.setTargetAtTime(1, at + 0.05, 0.085); }
    if (part === 'keys') {
      const hits = [[0, 5.4, 0.92, 0], [bar % 2 ? 7 : 6, 1.1, 0.46, 1], [10, 4.6, 0.62, 1]];
      for (const [s, len, vel, from] of hits) chord.keys.slice(from).forEach((n, i) => key(T(s) + i * 0.011 + rnd() * 0.006, n, len * STEP, vel * (0.86 + rnd() * 0.22)));
      const at = T(0), len = 16 * STEP;
      chord.keys.forEach((n, i) => { const g = node('createGain', { gain: 0 }); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.021, at + len * 0.35); g.gain.setTargetAtTime(0, at + len * 0.92, 0.16); g.connect(pan((i - 1.5) * 0.5, padIn)); for (const d of [-8, 6]) osc('sawtooth', hz(n), at, len + 0.9, g, d); });
      // dust in the groove
      for (let i = 0; i < 9; i++) { const t = at + rnd() * len, p = rnd() ** 5 * 0.05 + 0.0025; hiss(t, 'bandpass', 1800 + rnd() * 5200, 1.2, p, 0.0004, 0.0016, pan(rnd() * 1.4 - 0.7, out)); }
    }
    if (part === 'beat') {
      for (const [s, v] of KICKS) {
        const at = T(s), g = fall(at, 0.62 * v, 0.0015, 0.105, drums), o = osc('sine', 118, at, 0.75, g);
        o.frequency.setValueAtTime(132, at); o.frequency.setTargetAtTime(47, at, 0.028); hiss(at, 'lowpass', 1900, 0.5, 0.05 * v, 0.0006, 0.004, drums);
      }
      for (const s of [4, 12]) { const at = T(s); hiss(at, 'bandpass', 1750, 0.55, 0.2, 0.001, 0.048, drums); hiss(at + 0.011, 'highpass', 3400, 0.4, 0.05, 0.001, 0.06, drums); osc('triangle', 196, at, 0.3, fall(at, 0.11, 0.001, 0.03, drums)); hiss(at, 'bandpass', 2300, 0.6, 0.06, 0.001, 0.07, wet); }
      for (let s = 0; s < 16; s++) { const strong = s % 4 === 2, v = strong ? 1 : s % 2 ? 0.3 + rnd() * 0.16 : 0.5; hiss(T(s) + rnd() * 0.004, 'highpass', 7600, 0.7, 0.085 * v, 0.0008, strong ? 0.034 : 0.014, pan(0.18, drums)); }
      if (bar % 8 === 7) for (const [s, v] of [[13, 0.4], [14, 0.6], [15, 0.8]]) hiss(T(s), 'bandpass', 1500 + s * 60, 0.8, 0.09 * v, 0.001, 0.03, drums);
      if (bar % 4 === 0) hiss(T(0), 'highpass', 5200, 0.3, 0.024, 0.004, 0.42, pan(-0.25, drums));
      const lead = next.bass > chord.bass ? next.bass - 2 : next.bass + 2;
      for (const [s, note, len, v] of [[0, chord.bass, 5, 1], [6, chord.bass, 1.7, 0.72], [10, chord.bass + 12, 1.3, 0.6], [12, chord.bass, 2.4, 0.86], [15, lead, 0.9, 0.62]]) {
        const at = T(s), L = len * STEP, g = node('createGain', { gain: 0 }), f = hz(note);
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.3 * v, at + 0.008); g.gain.setTargetAtTime(0.2 * v, at + 0.01, 0.18); g.gain.setTargetAtTime(0, at + L, 0.028); g.connect(pump);
        osc('sine', f, at, L + 0.3, g);
        const q = node('createBiquadFilter', { type: 'lowpass', frequency: 300, Q: 2.4 }), t = node('createGain', { gain: 0.42 }); q.frequency.setValueAtTime(1050, at); q.frequency.setTargetAtTime(230, at, 0.09); chain(q, t, g); osc('sawtooth', f, at, L + 0.3, q); osc('triangle', f * 2, at, L + 0.3, q);
      }
    }
    if (part === 'lead') {
      const ring = [chord.keys[0] + 12, chord.keys[1] + 12, chord.keys[2] + 12, chord.keys[3] + 12];
      PLUCKS.forEach(([s, i], k) => {
        const at = T(s) + rnd() * 0.005, f = hz(ring[(i + (bar % 2)) % 4]), v = (second ? 0.55 : 0.85) * (k % 3 ? 0.7 : 1), g = fall(at, 0.1 * v, 0.002, 0.13, pan(k % 2 ? 0.35 : -0.35, out)), c = osc('sine', f, at, 1.1, g);
        osc('sine', f * 3, at, 1.1, fall(at, f * 1.5 * v, 0.001, 0.05, c.frequency)); g.connect(echoIn);
      });
      if (second) {
        const g = node('createGain', { gain: 0 }), body = node('createBiquadFilter', { type: 'lowpass', frequency: 4200, Q: 0.5 }); chain(g, body, out); body.connect(echoIn); const s = node('createGain', { gain: 0.5 }); body.connect(s); s.connect(wet);
        const notes = TUNE[bar - 8], start = T(0), len = 16 * STEP + 0.5, o = osc('sine', hz(notes[0][1]), start, len, g), o2 = osc('triangle', hz(notes[0][1]), start, len, (() => { const x = node('createGain', { gain: 0.3 }); x.connect(g); return x; })());
        const wave = node('createOscillator'), depth = node('createGain', { gain: 0 }); wave.frequency.value = 5.2; chain(wave, depth); depth.connect(o.detune); depth.connect(o2.detune); wave.start(start); wave.stop(start + len);
        notes.forEach(([st, n, l], i) => {
          const at = T(st); for (const x of [o, o2]) { if (i) x.frequency.setTargetAtTime(hz(n), at, 0.018); else x.frequency.setValueAtTime(hz(n), at); }
          g.gain.setTargetAtTime(0.115, at, 0.03); g.gain.setTargetAtTime(0.078, at + 0.12, 0.2); g.gain.setTargetAtTime(i === notes.length - 1 ? 0 : 0.03, at + l * STEP, 0.05);
          depth.gain.setTargetAtTime(0, at, 0.02); depth.gain.setTargetAtTime(l > 3 ? 13 : 0, at + 0.32, 0.16);
        });
      }
    }
  }
}
