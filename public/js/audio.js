// Procedural sound effects. Nothing to download: every sound is a few
// oscillators and filtered noise, shaped per event.

let ac = null;
let master = null;
let noiseBuf = null;
let enabled = true;
let volume = 0.6;
const lastPlayed = new Map();

export function initAudio() {
  if (!ac) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = enabled ? volume : 0;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    master.connect(comp);
    comp.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
}

export function setSound(on) {
  enabled = on;
  if (master) master.gain.value = on ? volume : 0;
}
export const soundOn = () => enabled;

function out(pan) {
  if (!pan) return master;
  const p = ac.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  p.connect(master);
  return p;
}

function env(g, t, attack, peak, dur) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

function noise(dur, { type = 'bandpass', freq = 1000, to = null, q = 1, gain = 0.4, attack = 0.005, pan = 0, delay = 0 } = {}) {
  const t = ac.currentTime + delay;
  const src = ac.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ac.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  f.Q.value = q;
  const g = ac.createGain();
  env(g, t, attack, gain, dur);
  src.connect(f).connect(g).connect(out(pan));
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.05);
}

function tone(freq, dur, { type = 'sine', to = null, gain = 0.3, attack = 0.004, pan = 0, delay = 0 } = {}) {
  const t = ac.currentTime + delay;
  const o = ac.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ac.createGain();
  env(g, t, attack, gain, dur);
  o.connect(g).connect(out(pan));
  o.start(t);
  o.stop(t + dur + 0.05);
}

const SOUNDS = {
  swing({ weapon = 'sword', pan }) {
    if (weapon === 'hammer') noise(0.26, { freq: 260, to: 900, q: 1.2, gain: 0.35, attack: 0.05, pan });
    else if (weapon === 'dagger') noise(0.08, { freq: 2400, to: 4200, q: 2, gain: 0.22, pan });
    else if (weapon === 'scythe') noise(0.22, { freq: 700, to: 3000, q: 1.2, gain: 0.3, attack: 0.04, pan });
    else if (weapon === 'spear') noise(0.1, { freq: 1600, to: 3400, q: 2.5, gain: 0.24, pan });
    else if (weapon === 'hammer' || weapon === 'anchor' || weapon === 'maul') noise(0.28, { freq: 220, to: 800, q: 1.2, gain: 0.36, attack: 0.05, pan });
    else if (weapon === 'flail' || weapon === 'lantern') noise(0.24, { freq: 500, to: 1600, q: 1.4, gain: 0.3, attack: 0.05, pan });
    else if (weapon === 'sickles' || weapon === 'rapier') noise(0.08, { freq: 2600, to: 4600, q: 2, gain: 0.22, pan });
    else if (weapon === 'whip') { noise(0.06, { type: 'highpass', freq: 3500, gain: 0.45, attack: 0.002, pan }); }
    else if (weapon === 'bow') { tone(180, 0.18, { type: 'triangle', to: 120, gain: 0.25, pan }); noise(0.08, { freq: 3000, to: 5000, q: 2, gain: 0.15, pan }); }
    else if (weapon === 'chakram') noise(0.3, { freq: 1800, to: 900, q: 3, gain: 0.22, pan });
    else if (weapon === 'mirror') { noise(0.12, { freq: 1200, to: 3200, q: 1.5, gain: 0.24, pan }); tone(1600, 0.25, { to: 2400, gain: 0.05, pan }); }
    else noise(0.13, { freq: 900, to: 2600, q: 1.5, gain: 0.28, attack: 0.02, pan });
  },
  hit({ heavy, pan }) {
    tone(heavy ? 120 : 170, heavy ? 0.22 : 0.12, { to: 45, gain: heavy ? 0.7 : 0.5, pan });
    noise(0.05, { type: 'highpass', freq: 2500, gain: 0.3, pan });
    if (heavy) noise(0.18, { type: 'lowpass', freq: 700, gain: 0.4, pan });
  },
  roll({ pan }) { noise(0.2, { type: 'lowpass', freq: 700, to: 300, gain: 0.18, attack: 0.03, pan }); },
  dodge({ pan }) {
    tone(1300, 0.16, { to: 2100, gain: 0.08, pan });
    noise(0.12, { type: 'highpass', freq: 4000, gain: 0.08, pan });
  },
  cast({ pan }) { tone(220, 0.32, { type: 'sawtooth', to: 660, gain: 0.07, attack: 0.08, pan }); },
  blast({ pan }) {
    noise(0.3, { type: 'bandpass', freq: 1800, to: 500, q: 0.8, gain: 0.5, pan });
    tone(110, 0.28, { type: 'square', to: 70, gain: 0.12, pan });
    tone(880, 0.2, { type: 'sine', to: 440, gain: 0.1, pan });
  },
  mark({ pan }) { tone(520, 0.2, { to: 300, gain: 0.08, pan }); },
  bloom({ pan }) {
    noise(0.4, { type: 'lowpass', freq: 400, to: 120, gain: 0.55, attack: 0.01, pan });
    noise(0.07, { type: 'highpass', freq: 1800, gain: 0.3, pan });
  },
  wall({ pan }) {
    noise(0.35, { type: 'lowpass', freq: 380, to: 160, q: 2, gain: 0.5, attack: 0.04, pan });
    tone(90, 0.25, { to: 50, gain: 0.4, pan, delay: 0.05 });
  },
  wallFall({ pan }) { noise(0.3, { type: 'lowpass', freq: 500, to: 150, gain: 0.25, pan }); },
  seeker({ pan }) { [660, 880, 990].forEach((f, i) => tone(f, 0.18, { type: 'triangle', to: f * 1.5, gain: 0.05, delay: i * 0.05, pan })); },
  pop({ pan }) { tone(1200, 0.08, { to: 600, gain: 0.06, pan }); noise(0.05, { type: 'highpass', freq: 3000, gain: 0.08, pan }); },
  grasp({ pan }) { noise(0.24, { type: 'bandpass', freq: 400, to: 1400, q: 2, gain: 0.35, attack: 0.02, pan }); tone(140, 0.2, { type: 'sawtooth', to: 70, gain: 0.08, pan }); },
  mend({ pan }) { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.5, { gain: 0.06, delay: i * 0.06, pan })); },
  dash({ pan }) { noise(0.2, { freq: 600, to: 3200, q: 1, gain: 0.3, attack: 0.01, pan }); },
  clang({ pan }) {
    tone(1320, 0.3, { type: 'triangle', gain: 0.12, pan });
    tone(1870, 0.25, { type: 'sine', gain: 0.09, pan });
  },
  burn({ pan }) { noise(0.1, { type: 'highpass', freq: 3000, gain: 0.06, pan }); },
  ko() {
    tone(196, 2.2, { gain: 0.35, attack: 0.005 });
    tone(392 * 1.5, 1.6, { gain: 0.12, attack: 0.005 });
    tone(55, 0.8, { to: 30, gain: 0.6 });
    noise(0.6, { type: 'lowpass', freq: 300, gain: 0.4 });
  },
  begin() {
    tone(147, 1.4, { gain: 0.25 });
    tone(220, 1.2, { gain: 0.12, delay: 0.02 });
    noise(0.3, { type: 'lowpass', freq: 200, gain: 0.5 });
  },
  ring() { tone(73, 1.6, { type: 'sawtooth', gain: 0.05, attack: 0.4 }); },
  tick() { tone(980, 0.04, { gain: 0.05 }); },
  card() { noise(0.06, { type: 'highpass', freq: 2200, gain: 0.12 }); tone(640, 0.08, { gain: 0.05 }); },
  pick() { tone(520, 0.07, { gain: 0.07 }); tone(780, 0.09, { gain: 0.05, delay: 0.04 }); },
  win() { [392, 494, 587, 784].forEach((f, i) => tone(f, 0.6, { gain: 0.1, delay: i * 0.09 })); },
  lose() { [330, 262, 196].forEach((f, i) => tone(f, 0.7, { gain: 0.1, delay: i * 0.14 })); },
};

// Play a sound by name. Rate-limited per name so fast replays don't stack up.
export function play(name, opts = {}) {
  if (!enabled || !ac || ac.state !== 'running') return;
  const now = ac.currentTime;
  const gap = opts.gap ?? 0.045;
  if (now - (lastPlayed.get(name) || 0) < gap) return;
  lastPlayed.set(name, now);
  try { SOUNDS[name]?.(opts); } catch { /* audio is best-effort */ }
}
