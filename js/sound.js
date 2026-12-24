// The music of this page: three parts of one tune that were written in code (see music/score.js) and play together.
export const FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const PARTS = ['keys', 'beat', 'lead'];
const LOOP = 38.4, PAD = 0.25;

// speed, then how loud keys, beat and lead are, then where the top is cut off
export const MOODS = {
  all: [1, 1, 1, 1, 20000], focus: [0.92, 1, 0.42, 0, 2600], energy: [1.12, 0.95, 1.25, 1, 20000],
  chill: [0.86, 1, 0.72, 0.8, 5200], night: [0.8, 1.1, 0.3, 0.75, 1900], workout: [1.24, 0.75, 1.4, 0.7, 20000],
};

export function createSound(gains) {
  let ctx, out, filters, top, room, analyser, bins, levels, loading = null, sources = [], on = false, mood = 'all', sleep = 0;
  // A curve that is pulled up gets room first, so that it changes the sound and not the loudness.
  const headroom = () => 1.25 * 10 ** (-0.7 * Math.max(0, ...gains) / 20);
  const build = async () => {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const node = (kind, set) => { const n = ctx[kind](); for (const [k, v] of Object.entries(set)) { if (n[k] instanceof AudioParam) n[k].value = v; else n[k] = v; } return n; };
    top = node('createBiquadFilter', { type: 'lowpass', frequency: MOODS[mood][4], Q: 0.3 });
    filters = FREQUENCIES.map((f, i) => node('createBiquadFilter', { type: 'peaking', frequency: Math.min(f, ctx.sampleRate * 0.45), Q: 1.1, gain: gains[i] }));
    out = node('createGain', { gain: 0 });
    analyser = node('createAnalyser', { fftSize: 4096, smoothingTimeConstant: 0.6 }); bins = new Float32Array(analyser.frequencyBinCount);
    const limit = node('createDynamicsCompressor', { threshold: -4, ratio: 16, attack: 0.002, release: 0.16, knee: 3 });
    room = node('createGain', { gain: headroom() });
    [top, room, ...filters, limit, out, ctx.destination].reduce((a, b) => (a.connect(b), b));
    limit.connect(analyser);
    levels = PARTS.map((_, i) => { const g = node('createGain', { gain: MOODS[mood][1 + i] }); g.connect(top); return g; });
    const buffers = await Promise.all(PARTS.map(async (p) => {
      const r = await fetch(`./assets/sound/${p}.m4a`); if (!r.ok) throw new Error(`${p}: ${r.status}`);
      return ctx.decodeAudioData(await r.arrayBuffer());
    }));
    const at = ctx.currentTime + 0.05;
    sources = buffers.map((buffer, i) => { const s = node('createBufferSource', { buffer, loop: true, loopStart: PAD, loopEnd: PAD + LOOP, playbackRate: MOODS[mood][0] }); s.connect(levels[i]); s.start(at, PAD); return s; });
  };
  return {
    get on() { return on; },
    /** Resolves to whether it plays now. Throws when the parts cannot be loaded. */
    async toggle(want = !on) {
      if (want === on) return on;
      if (want) {
        loading ??= build();
        try { ctx?.resume(); await loading; await ctx.resume(); } catch (e) { loading = null; ctx?.close(); ctx = null; throw e; }
      }
      on = want; clearTimeout(sleep);
      const g = out.gain; g.cancelScheduledValues(ctx.currentTime);
      g.setTargetAtTime(on ? 1 : 0, ctx.currentTime, on ? 0.25 : 0.12);
      if (!on) sleep = setTimeout(() => ctx.suspend(), 900);
      return on;
    },
    mood(id) {
      mood = id; if (!ctx || !sources.length) return;
      const m = MOODS[id]; for (const n of sources) n.playbackRate.setTargetAtTime(m[0], ctx.currentTime, 0.35);
      top.frequency.setTargetAtTime(m[4], ctx.currentTime, 0.25);
      levels.forEach((g, i) => { g.gain.setTargetAtTime(m[1 + i], ctx.currentTime, 0.3); });
    },
    gain(i, v) { if (!filters) return; filters[i].gain.setTargetAtTime(v, ctx.currentTime, 0.03); room.gain.setTargetAtTime(headroom(), ctx.currentTime, 0.05); },
    /** How loud each of the ten bands is, 0 to 1. */
    read(to) {
      if (!on || !analyser) return false;
      analyser.getFloatFrequencyData(bins);
      const step = ctx.sampleRate / 2 / bins.length;
      for (let i = 0; i < 10; i++) {
        const a = Math.max(1, Math.floor((FREQUENCIES[i] / Math.SQRT2) / step)), b = Math.max(a + 1, Math.ceil((FREQUENCIES[i] * Math.SQRT2) / step));
        let sum = 0; for (let n = a; n < b && n < bins.length; n++) sum += 10 ** (bins[n] / 10);
        // Music falls off towards the top: lift each band by what it usually lacks.
        const db = 10 * Math.log10(sum + 1e-12) + [6, 0, 3, 3, 3, 8, 14, 17, 19, 24][i];
        to[i] = Math.min(1, Math.max(0, (db + 44) / 34));
      }
      return true;
    },
  };
}
