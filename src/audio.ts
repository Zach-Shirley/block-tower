// All sound is synthesised with Web Audio: no audio files.
// Music: an original, bouncy pizzicato and glockenspiel tune over a walking bass.

let ctx: AudioContext | null = null;
let master: GainNode, sfxBus: GainNode, musicBus: GainNode, verb: ConvolverNode;
const KEY = 'block-tower';
const prefs = { music: localStorage.getItem(`${KEY}.music`) !== '0', sfx: localStorage.getItem(`${KEY}.sfx`) !== '0' };
const MUSIC_VOL = 0.32;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.85; master.connect(ctx.destination);
  verb = ctx.createConvolver();
  const len = ctx.sampleRate * 2.5, buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5); }
  verb.buffer = buf;
  const wet = ctx.createGain(); wet.gain.value = 0.4; verb.connect(wet).connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = prefs.sfx ? 0.8 : 0; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = prefs.music ? MUSIC_VOL : 0; musicBus.connect(master); musicBus.connect(verb);
  return ctx;
}
export function unlock() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume();
  if (c && !timer) startMusic();
}
export const getPrefs = () => ({ ...prefs });
export function setMusic(on: boolean) {
  prefs.music = on; localStorage.setItem(`${KEY}.music`, on ? '1' : '0');
  if (ctx) musicBus.gain.setTargetAtTime(on ? MUSIC_VOL : 0, ctx.currentTime, 0.1);
}
export function setSfx(on: boolean) {
  prefs.sfx = on; localStorage.setItem(`${KEY}.sfx`, on ? '1' : '0');
  if (ctx) sfxBus.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.05);
}

const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);
function tone(bus: AudioNode, t: number, f: number, vol: number, dur: number, type: OscillatorType = 'sine', f2?: number) {
  const c = ctx!;
  const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.05);
}
// music-box tine: sine plus a bright, fast-decaying overtone
function tine(bus: AudioNode, t: number, f: number, vol: number) {
  tone(bus, t, f, vol, 1.4, 'sine');
  tone(bus, t, f * 4.02, vol * 0.25, 0.25, 'sine');
}
function noiseHit(t: number, vol: number, dur: number, freq: number) {
  const c = ctx!;
  const b = c.createBuffer(1, c.sampleRate * dur, c.sampleRate);
  const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = c.createBufferSource(); n.buffer = b;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
  const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f).connect(g).connect(sfxBus); n.start(t);
}

export type Sfx = 'drop' | 'land' | 'rotate' | 'lost' | 'height' | 'over' | 'click' | 'best' | 'go';
export function sfx(kind: Sfx, x = 0) {
  const c = ensure(); if (!c || !prefs.sfx) return;
  const t = c.currentTime + 0.005;
  switch (kind) {
    case 'drop': tone(sfxBus, t, 700, 0.03, 0.15, 'sine', 300); break;
    case 'land': { const v = Math.min(0.14, 0.03 + x * 0.025); noiseHit(t, v, 0.06, 900 + Math.random() * 600); tone(sfxBus, t, 220 + Math.random() * 120, v * 0.8, 0.08, 'triangle'); break; }
    case 'rotate': tone(sfxBus, t, mtof(81), 0.03, 0.05, 'square'); tone(sfxBus, t + 0.04, mtof(86), 0.03, 0.05, 'square'); break;
    case 'lost': tone(sfxBus, t, 600, 0.06, 0.6, 'triangle', 120); break;
    case 'height': [79, 83, 86, 91].forEach((m, i) => tine(sfxBus, t + i * 0.07, mtof(m), 0.06)); break;
    case 'over': [67, 64, 60, 55].forEach((m, i) => tone(sfxBus, t + i * 0.2, mtof(m), 0.07, 0.3, 'triangle')); break;
    case 'best': [79, 83, 86, 91].forEach((m, i) => tine(sfxBus, t + 0.6 + i * 0.1, mtof(m), 0.07)); break;
    case 'go': tone(sfxBus, t, mtof(72), 0.05, 0.12, 'triangle'); tone(sfxBus, t + 0.1, mtof(79), 0.05, 0.16, 'triangle'); break;
    case 'click': tone(sfxBus, t, mtof(84), 0.04, 0.06, 'square'); break;
  }
}
// pizzicato: a short plucked triangle
function pluck(t: number, f: number, vol: number) { tone(musicBus, t, f, vol, 0.22, 'triangle'); tone(musicBus, t, f * 2, vol * 0.3, 0.08, 'sine'); }

// ---- music: G major, 4/4 eighth-note grid, 108 BPM ----
let timer = 0, step = 0, next = 0, playing = false;
const BPM = 108;
export function setPlaying(on: boolean) { playing = on; }
// G – C – D – G / Em – C – D – D
const ROOTS = [43, 48, 50, 43, 40, 48, 50, 50];
const MEL = [
  [79, -1, 83, 81, 79, -1, 76, -1], [76, -1, 79, -1, 84, 83, 81, -1], [81, -1, 78, -1, 74, -1, 78, 81], [79, -1, -1, -1, 74, 76, 78, -1],
  [76, -1, 79, -1, 83, -1, 79, 76], [72, -1, 76, -1, 79, 81, 79, -1], [78, -1, 81, 79, 78, -1, 74, -1], [74, 76, 78, 79, 81, -1, -1, -1],
];
function scheduleStep(t: number, s: number) {
  const bar = Math.floor(s / 8) % 8, pos = s % 8, cyc = Math.floor(s / 64);
  const r = ROOTS[bar];
  if (pos % 2 === 0) pluck(t, mtof(r - 12 + [0, 7, 12, 7][pos / 2]), 0.07);
  const n = MEL[bar][pos];
  if (n > 0 && (playing || cyc % 2 === 1)) { tine(musicBus, t, mtof(n), 0.035); }
  if (playing && pos % 4 === 2) noiseHit(t, 0.012, 0.04, 6000);
}
function startMusic() {
  const c = ctx!;
  next = c.currentTime + 0.1;
  timer = window.setInterval(() => {
    if (c.state !== 'running') return;
    while (next < c.currentTime + 0.25) { scheduleStep(next, step++); next += 60 / BPM / 2; }
  }, 40);
}
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend(); else { ctx.resume(); next = ctx.currentTime + 0.1; }
});
