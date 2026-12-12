/**
 * Background sounds synthesized in the browser with Web Audio (no recordings, no
 * licensing questions). Started only by an explicit click, with fade in/out.
 */
export type Ambience = "silence" | "rain" | "forest" | "fireplace" | "library" | "white";

type Running = { ctx: AudioContext; master: GainNode; stop: () => void };
let current: Running | null = null;

function noiseBuffer(ctx: AudioContext, kind: "white" | "pink" | "brown") {
  const len = ctx.sampleRate * 4;
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === "white") d[i] = w * 0.5;
      else if (kind === "pink") {
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.12;
      } else {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.2;
      }
    }
  }
  return buf;
}

function loop(ctx: AudioContext, buf: AudioBuffer, dest: AudioNode, filter?: { type: BiquadFilterType; freq: number; q?: number }, gain = 1) {
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  let node: AudioNode = src;
  if (filter) {
    const f = ctx.createBiquadFilter();
    f.type = filter.type;
    f.frequency.value = filter.freq;
    if (filter.q) f.Q.value = filter.q;
    node.connect(f);
    node = f;
  }
  const g = ctx.createGain();
  g.gain.value = gain;
  node.connect(g).connect(dest);
  src.start();
  return src;
}

export function playAmbience(kind: Ambience, volume: number) {
  stopAmbience();
  if (kind === "silence") return;
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(ctx.destination);
  const sources: AudioScheduledSourceNode[] = [];
  const timers: number[] = [];
  if (kind === "white") sources.push(loop(ctx, noiseBuffer(ctx, "white"), master, { type: "lowpass", freq: 9000 }, 0.35));
  if (kind === "library") sources.push(loop(ctx, noiseBuffer(ctx, "pink"), master, { type: "lowpass", freq: 900 }, 0.35));
  if (kind === "rain") {
    sources.push(loop(ctx, noiseBuffer(ctx, "pink"), master, { type: "bandpass", freq: 2500, q: 0.4 }, 0.9));
    sources.push(loop(ctx, noiseBuffer(ctx, "brown"), master, { type: "lowpass", freq: 500 }, 0.5));
  }
  if (kind === "forest") {
    sources.push(loop(ctx, noiseBuffer(ctx, "pink"), master, { type: "lowpass", freq: 700 }, 0.5));
    const chirp = () => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const t = ctx.currentTime;
      const f = 2400 + Math.random() * 1600;
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 1.25, t + 0.08);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 0.15);
      timers.push(window.setTimeout(chirp, 2500 + Math.random() * 6000));
    };
    timers.push(window.setTimeout(chirp, 1500));
  }
  if (kind === "fireplace") {
    sources.push(loop(ctx, noiseBuffer(ctx, "brown"), master, { type: "lowpass", freq: 400 }, 0.9));
    const crackle = () => {
      const len = Math.floor(ctx.sampleRate * 0.03);
      const b = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len / 6));
      const s = ctx.createBufferSource();
      s.buffer = b;
      const g = ctx.createGain();
      g.gain.value = 0.25 + Math.random() * 0.3;
      s.connect(g).connect(master);
      s.start();
      timers.push(window.setTimeout(crackle, 80 + Math.random() * 700));
    };
    crackle();
  }
  master.gain.linearRampToValueAtTime(volume, ctx.currentTime + 1.5);
  current = {
    ctx,
    master,
    stop: () => {
      timers.forEach((t) => window.clearTimeout(t));
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(master.gain.value, t);
      master.gain.linearRampToValueAtTime(0, t + 0.8);
      window.setTimeout(() => {
        sources.forEach((s) => s.stop());
        void ctx.close();
      }, 900);
    },
  };
}

export function setAmbienceVolume(volume: number) {
  if (!current) return;
  const t = current.ctx.currentTime;
  current.master.gain.cancelScheduledValues(t);
  current.master.gain.linearRampToValueAtTime(volume, t + 0.2);
}

export function stopAmbience() {
  current?.stop();
  current = null;
}

/** Soft planting sound: a short low "thud" plus a little soil rustle. */
export function playPlantSound() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const t = ctx.currentTime + 1.3;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(60, t + 0.2);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.35);
    window.setTimeout(() => void ctx.close(), 2500);
  } catch {
    /* optional */
  }
}
