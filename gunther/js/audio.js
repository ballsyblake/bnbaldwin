// All of the game's sound, made in code with the browser's Web Audio: there are no sound files.
// Short effects are built from noise and tones; the music is written out below as notes and played
// by a few simple instruments. This file imports nothing from the game, so any module can use it.
//
//   sfx('clang', { x, y })   play an effect, quieter and to one side when it is far from the listener
//   music('battle')          fade over to a tune ('' for silence)
//   ambience({ sea: 0.4 })   set the level of the background sounds
//
// Browsers only allow sound after a click, tap or key press, so nothing is created before that.

// ---------------------------------------------------------------- settings (kept on this device)
const STORE = 'gunther-sound';
export const sound = { fx: 0.8, music: 0.5, on: true };
try { const s = JSON.parse(localStorage.getItem(STORE)); if (s) for (const k in sound) if (typeof s[k] === typeof sound[k]) sound[k] = s[k]; } catch (e) { /* storage blocked */ }
export function setSound(change) {
  Object.assign(sound, change);
  try { localStorage.setItem(STORE, JSON.stringify(sound)); } catch (e) { /* not saved: fine */ }
  levels();
}

let ac = null, master, fxBus, musicBus, ambBus, noiseBuf;
function levels(now) {
  if (!ac) return;
  const t = ac.currentTime, to = (g, v) => { if (now) g.gain.value = v; else g.gain.setTargetAtTime(v, t, 0.03); };
  to(master, sound.on ? 1 : 0);
  // Squared, so the middle of the slider sounds like half as loud.
  to(fxBus, sound.fx * sound.fx);
  to(ambBus, sound.fx * sound.fx * 0.8);
  to(musicBus, sound.music * sound.music * 1.2);
}

// Builds the mixer on a context. Tests pass an offline one to render sound without speakers.
export function boot(context) {
  ac = context;
  const limit = ac.createDynamicsCompressor();
  limit.threshold.value = -14; limit.ratio.value = 8; limit.attack.value = 0.003; limit.release.value = 0.2;
  master = ac.createGain(); master.connect(limit);
  // The limiter is a moment late on sudden blows; this rounds off whatever gets past it.
  const round = ac.createWaveShaper(), curve = new Float32Array(1025);
  for (let i = 0; i < 1025; i++) { const x = i / 512 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.5 ? a : 0.5 + 0.45 * Math.tanh((a - 0.5) / 0.45)); }
  round.curve = curve; limit.connect(round); round.connect(ac.destination);
  fxBus = ac.createGain(); fxBus.connect(master);
  ambBus = ac.createGain(); ambBus.connect(master);
  musicBus = ac.createGain(); musicBus.connect(master);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  tune = null; amb = null; plucks = {}; voices.length = 0;
  levels(true);
  if (wanted) startTune(wanted);
  if (wantedAmb) ambience(wantedAmb);
}
function wake() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { boot(new AC()); setInterval(pump, 100); } catch (e) { ac = null; return; }
  }
  if (ac.state !== 'running' && ac.resume && !document.hidden) ac.resume().catch(() => {});
}
for (const ev of ['pointerdown', 'pointerup', 'click', 'keydown']) window.addEventListener(ev, wake, { capture: true, passive: true });
// Silent while the tab is hidden.
document.addEventListener('visibilitychange', () => { if (ac && ac.suspend) (document.hidden ? ac.suspend() : ac.resume()).catch(() => {}); });

// ---------------------------------------------------------------- building blocks
// A gain that rises to `peak` in `a` seconds and dies away over `d`.
function env(t, peak, a, d, out) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  g.connect(out);
  return g;
}
function tone(t, type, f0, f1, dur, peak, out, a = 0.004) {
  const o = ac.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  o.connect(env(t, peak, a, dur, out));
  o.start(t); o.stop(t + a + dur + 0.05);
}
function hiss(t, kind, f0, f1, q, dur, peak, out, a = 0.003) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter();
  s.buffer = noiseBuf; s.loop = true;
  f.type = kind; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + a + dur);
  s.connect(f); f.connect(env(t, peak, a, dur, out));
  s.start(t, Math.random() * 1.5); s.stop(t + a + dur + 0.05);
}
const vary = n => 1 + (Math.random() * 2 - 1) * n;
// Struck metal: a handful of tones that are not in tune with each other.
function metal(t, base, dur, peak, out) {
  [1, 1.47, 2.09, 2.76, 3.89].forEach((m, i) => tone(t, i ? 'sine' : 'triangle', base * m, base * m * 0.995, dur / (1 + i * 0.5), peak / (1 + i * 0.7), out, 0.001));
  hiss(t, 'highpass', 5000, 5000, 0.7, 0.03, peak * 0.8, out, 0.001);
}

// ---------------------------------------------------------------- effects
// gap: the least time in seconds between two of the same, so forty swords don't become one roar.
const FX = {
  swing: { gap: 0.05, play: (t, o) => hiss(t, 'bandpass', 500 * vary(0.15), 1900, 1.6, 0.16, 0.5, o, 0.05) },
  hit: { gap: 0.045, play: (t, o) => { tone(t, 'sine', 170 * vary(0.2), 55, 0.12, 0.7, o, 0.002); hiss(t, 'lowpass', 1500 * vary(0.3), 300, 0.8, 0.09, 0.6, o); } },
  hurt: { gap: 0.12, play: (t, o) => { tone(t, 'sine', 120, 40, 0.25, 1, o, 0.002); hiss(t, 'lowpass', 900, 200, 0.8, 0.16, 0.8, o); } },
  clang: { gap: 0.05, play: (t, o) => metal(t, 640 * vary(0.2), 0.22, 0.3, o) },
  parry: { gap: 0.1, play: (t, o) => { metal(t, 1050, 0.7, 0.38, o); tone(t, 'sine', 2100, 2100, 0.6, 0.12, o); } },
  thunk: { gap: 0.045, play: (t, o) => { tone(t, 'triangle', 260 * vary(0.2), 120, 0.07, 0.5, o, 0.001); hiss(t, 'bandpass', 900, 600, 2, 0.05, 0.6, o, 0.001); } },
  bow: { gap: 0.04, play: (t, o) => { tone(t, 'triangle', 190 * vary(0.12), 95, 0.09, 0.4, o, 0.001); hiss(t, 'bandpass', 2600, 900, 1.2, 0.13, 0.3, o, 0.004); } },
  bolt: { gap: 0.05, play: (t, o) => { tone(t, 'square', 130, 70, 0.05, 0.25, o, 0.001); hiss(t, 'bandpass', 3200, 1200, 1, 0.1, 0.4, o, 0.002); } },
  throw: { gap: 0.05, play: (t, o) => hiss(t, 'bandpass', 700, 1500, 1.4, 0.2, 0.35, o, 0.04) },
  draw: { gap: 0.2, play: (t, o) => { for (let i = 0; i < 5; i++) hiss(t + i * 0.055, 'bandpass', 700 + i * 130, 700 + i * 130, 9, 0.03, 0.35, o, 0.004); } },
  // A short grunt: a buzz shaped by two bands, like a throat.
  die: { gap: 0.09, play: (t, o) => {
    const f = 125 * vary(0.25);
    for (const [b, g] of [[620, 0.55], [1150, 0.3]]) { const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = b * vary(0.1); bp.Q.value = 4; bp.connect(o); tone(t, 'sawtooth', f, f * 0.55, 0.26, g * 1.6, bp, 0.02); }
  } },
  horn: { gap: 1, play: (t, o) => { brass(t, 146.8, 0.5, 0.4, o); brass(t + 0.5, 220, 1.1, 0.5, o); } },
  rout: { gap: 1, play: (t, o) => { [293.7, 370, 440].forEach((f, i) => brass(t + i * 0.13, f, 0.5, 0.3, o)); } },
  order: { gap: 0.15, play: (t, o) => { brass(t, 293.7, 0.1, 0.25, o); brass(t + 0.12, 392, 0.2, 0.25, o); } },
  victory: { gap: 1, play: (t, o) => { [[293.7, 0, 0.2], [293.7, 0.2, 0.12], [370, 0.34, 0.2], [440, 0.55, 0.3], [587.3, 0.88, 1.1]].forEach(([f, d, l]) => { brass(t + d, f, l, 0.4, o); brass(t + d, f / 2, l, 0.25, o); }); drum(t + 0.88, 1, o); } },
  defeat: { gap: 1, play: (t, o) => { [[220, 0, 0.5], [207.7, 0.5, 0.5], [174.6, 1, 0.6], [146.8, 1.6, 1.4]].forEach(([f, d, l]) => { brass(t + d, f, l, 0.32, o); brass(t + d, f / 2, l, 0.25, o); }); } },
  click: { gap: 0.03, play: (t, o) => { tone(t, 'triangle', 420, 300, 0.03, 0.22, o, 0.001); hiss(t, 'highpass', 3000, 3000, 0.7, 0.012, 0.12, o, 0.001); } },
  page: { gap: 0.05, play: (t, o) => hiss(t, 'bandpass', 2200, 3600, 0.8, 0.07, 0.14, o, 0.02) },
  coin: { gap: 0.06, play: (t, o) => { for (const [d, f] of [[0, 2350], [0.06, 3130]]) { tone(t + d, 'sine', f * vary(0.02), f, 0.18, 0.13, o, 0.001); tone(t + d, 'sine', f * 1.51, f * 1.51, 0.1, 0.06, o, 0.001); } } },
  forge: { gap: 0.2, play: (t, o) => { metal(t, 820, 0.4, 0.28, o); metal(t + 0.24, 860, 0.5, 0.28, o); } },
  gate: { gap: 0.4, play: (t, o) => { tone(t, 'sine', 95, 50, 0.22, 0.6, o, 0.004); hiss(t, 'lowpass', 700, 250, 1, 0.22, 0.4, o, 0.02); tone(t + 0.12, 'triangle', 392, 392, 0.9, 0.1, o, 0.002); tone(t + 0.12, 'sine', 1081, 1081, 0.6, 0.05, o, 0.002); } },
  good: { gap: 0.5, play: (t, o) => [587.3, 740, 880].forEach((f, i) => tone(t + i * 0.08, 'triangle', f, f, 0.35, 0.16, o)) },
  alarm: { gap: 2, play: (t, o) => { for (const d of [0, 0.32]) { tone(t + d, 'triangle', 523, 523, 0.7, 0.2, o, 0.002); tone(t + d, 'sine', 1439, 1439, 0.4, 0.09, o, 0.002); } } },
  camp: { gap: 0.4, play: (t, o) => { hiss(t, 'lowpass', 500, 1600, 0.7, 0.5, 0.35, o, 0.15); for (let i = 0; i < 6; i++) hiss(t + 0.2 + Math.random() * 0.6, 'highpass', 2500, 2500, 1, 0.015, 0.3, o, 0.001); } },
  drums: { gap: 1, play: (t, o) => [0, 0.45, 0.9, 1.12, 1.35].forEach((d, i) => drum(t + d, i === 4 ? 1.2 : 0.9, o)) },
  bird: { gap: 0.3, play: (t, o) => { const f = 2300 + Math.random() * 1500, n = 2 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) tone(t + i * 0.11, 'sine', f * vary(0.05), f * (Math.random() < 0.5 ? 1.25 : 0.8), 0.07, 0.07, o, 0.01); } },
  cricket: { gap: 0.3, play: (t, o) => { for (let i = 0; i < 4; i++) tone(t + i * 0.045, 'sine', 4300, 4300, 0.02, 0.04, o, 0.006); } },
  crackle: { gap: 0.02, play: (t, o) => hiss(t, 'bandpass', 1800 * vary(0.5), 1800, 2, 0.02, 0.3, o, 0.001) }
};
// Evens out the levels, so a sword blow is heard over the music and a horn does not drown it.
const LEVEL = { swing: 3, hit: 2.2, hurt: 2.4, clang: 3, parry: 2, thunk: 2.6, bow: 3, bolt: 3, throw: 3, draw: 3, die: 2.2, horn: 0.9, click: 1.8, page: 2, coin: 1.6, forge: 0.6, gate: 1.8, good: 1.5, alarm: 1.2, camp: 0.8, drums: 0.8, bird: 1.4, crackle: 5 };
const last = {}, voices = [];
const MAX_VOICES = 22;
// Where the player is listening from, and how far away sounds fade to nothing.
const ear = { x: 0, y: 0, range: 600 };
export function listen(x, y, range) { ear.x = x; ear.y = y; ear.range = range; }

export function sfx(name, at) {
  const f = FX[name];
  if (!ac || !f || !sound.on || !sound.fx || (ac.state && ac.state === 'suspended')) return;
  const t = ac.currentTime + 0.005;
  if (t - (last[name] === undefined ? -9 : last[name]) < f.gap) return;
  let vol = (at && at.vol) || 1, pan = 0;
  if (at && at.x !== undefined) {
    const dx = at.x - ear.x, d = Math.hypot(dx, at.y - ear.y);
    vol *= Math.pow(Math.max(0, 1 - d / ear.range), 1.5);
    if (vol < 0.04) return;
    pan = Math.max(-0.8, Math.min(0.8, dx / ear.range));
  }
  while (voices.length && voices[0] < t) voices.shift();
  if (voices.length >= MAX_VOICES) return;
  voices.push(t + 0.25); voices.sort((a, b) => a - b);
  last[name] = t;
  const g = ac.createGain();
  g.gain.value = vol * (LEVEL[name] || 1);
  if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(fxBus); } else g.connect(fxBus);
  f.play(t, g);
}
export const EFFECTS = Object.keys(FX);

// ---------------------------------------------------------------- instruments
// A plucked string: a burst of noise going round a short loop that dulls it a little each time.
let plucks = {};
function pluckBuffer(freq) {
  const key = Math.round(freq * 10);
  if (plucks[key]) return plucks[key];
  const sr = ac.sampleRate, n = Math.round(sr / freq), len = Math.floor(sr * 1.8);
  const buf = ac.createBuffer(1, len, sr), d = buf.getChannelData(0), ring = new Float32Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) { prev = prev * 0.45 + (Math.random() * 2 - 1) * 0.55; ring[i] = prev; }
  for (let i = 0, k = 0; i < len; i++) { const nx = (k + 1) % n; d[i] = ring[k]; ring[k] = (ring[k] + ring[nx]) * 0.4985; k = nx; }
  for (let i = 0; i < 400; i++) d[len - 1 - i] *= i / 400;
  return (plucks[key] = buf);
}
function pluck(t, f, dur, vol, out) {
  const s = ac.createBufferSource(), g = ac.createGain();
  s.buffer = pluckBuffer(f);
  g.gain.setValueAtTime(vol * 1.5, t); g.gain.setTargetAtTime(0, t + Math.max(0.5, dur * 1.4), 0.15);
  s.connect(g); g.connect(out); s.start(t);
}
function held(t, dur, vol, a, out) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a);
  g.gain.setValueAtTime(vol, Math.max(t + a, t + dur - 0.08)); g.gain.linearRampToValueAtTime(0, t + dur + 0.12);
  g.connect(out);
  return g;
}
function flute(t, f, dur, vol, out) {
  const g = held(t, dur, vol * 0.5, 0.07, out), o = ac.createOscillator(), o2 = ac.createOscillator(), h = ac.createGain(), v = ac.createOscillator(), vg = ac.createGain();
  o.type = 'triangle'; o.frequency.value = f; o2.frequency.value = f * 2; h.gain.value = 0.15;
  v.frequency.value = 5; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.006, t + 0.4);
  v.connect(vg); vg.connect(o.frequency);
  o.connect(g); o2.connect(h); h.connect(g);
  for (const x of [o, o2, v]) { x.start(t); x.stop(t + dur + 0.2); }
}
function brass(t, f, dur, vol, out) {
  const g = held(t, dur, vol * 0.42, 0.045, out), lp = ac.createBiquadFilter();
  lp.type = 'lowpass'; lp.Q.value = 0.8;
  lp.frequency.setValueAtTime(f * 1.5, t); lp.frequency.linearRampToValueAtTime(f * 5, t + 0.09); lp.frequency.setTargetAtTime(f * 3, t + 0.1, 0.2);
  lp.connect(g);
  for (const d of [-4, 4]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = d; o.connect(lp); o.start(t); o.stop(t + dur + 0.2); }
}
function drone(t, f, dur, vol, out) {
  const g = held(t, dur, vol * 0.3, Math.min(0.8, dur / 3), out), lp = ac.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 420; lp.connect(g);
  for (const [m, d] of [[1, -5], [1, 5], [1.5, 0]]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * m; o.detune.value = d; o.connect(lp); o.start(t); o.stop(t + dur + 0.2); }
}
function drum(t, vol, out) { tone(t, 'sine', 125, 48, 0.32, vol * 0.75, out, 0.002); hiss(t, 'lowpass', 900, 200, 0.7, 0.07, vol * 0.35, out, 0.001); }
function tick(t, vol, out) { hiss(t, 'bandpass', 2400, 2000, 1, 0.045, vol * 0.3, out, 0.001); }
const INSTRUMENTS = { pluck, flute, brass };

// ---------------------------------------------------------------- the tunes
// Melodies are "note beats" pairs ("-" is a rest). Chords are one per bar, named by their bass
// note, and the backing is worked out from them. All of it is original, in old church modes.
const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function hz(n) { const m = /^([A-G])([#b]?)(\d)$/.exec(n); return 440 * Math.pow(2, (SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] - 4) * 12 - 9) / 12); }
export const TUNES = {
  title: { bpm: 66, beats: 3, lead: 'flute', vol: 0.75, back: 'arp', rest: 4, parts: [
    { tune: 'A4 2 D5 1 C5 2 G4 1 A4 1 F4 1 D4 1 E4 3 F4 2 A4 1 C5 2 A4 1 G4 1 E4 1 C4 1 D4 3', chords: 'D C D A D F C D' },
    { tune: 'D5 2 C5 1 B4 2 G4 1 C5 1 D5 1 E5 1 A4 3 D5 2 A4 1 G4 1 B4 1 D5 1 C5 1 A4 1 E4 1 D4 3', chords: 'D G C A D G A D' }] },
  map: { bpm: 92, beats: 3, lead: 'pluck', vol: 0.8, back: 'arp', rest: 14, parts: [
    { tune: 'A4 2 D5 1 C5 2 G4 1 A4 1 F4 1 D4 1 E4 3 F4 2 A4 1 C5 2 A4 1 G4 1 E4 1 C4 1 D4 3', chords: 'D C D A D F C D' },
    { tune: 'D5 2 C5 1 B4 2 G4 1 C5 1 D5 1 E5 1 A4 3 D5 2 A4 1 G4 1 B4 1 D5 1 C5 1 A4 1 E4 1 D4 3', chords: 'D G C A D G A D' },
    { tune: 'D4 1 E4 1 F4 1 G4 2 E4 1 F4 1 A4 1 C5 1 A4 3 G4 1 F4 1 E4 1 D4 2 F4 1 E4 2 C4 1 D4 3', chords: 'D C F D C D A D', lead: 'flute' }] },
  town: { bpm: 112, beats: 4, lead: 'pluck', vol: 0.8, back: 'arp', rest: 8, parts: [
    { tune: 'G4 1 B4 1 D5 2 E5 1 D5 1 C5 2 B4 1 D5 1 G4 2 A4 4 B4 1 D5 1 G5 2 E5 2 C5 2 D5 1 C5 1 A4 1 F#4 1 G4 4', chords: 'G C G D G C D G' },
    { tune: 'D5 1 E5 1 D5 1 B4 1 C5 1 B4 1 A4 2 B4 1 C5 1 B4 1 G4 1 A4 4 D5 1 E5 1 D5 1 B4 1 C5 1 E5 1 C5 2 B4 1 A4 1 F#4 2 G4 4', chords: 'G D G D G C D G', lead: 'flute' }] },
  battle: { bpm: 132, beats: 4, lead: 'brass', vol: 0.7, back: 'war', rest: 0, parts: [
    { tune: 'D4 3 F4 1 E4 2 D4 2 C4 2 E4 2 D4 4 F4 3 D4 1 G4 2 E4 2 A4 4 D4 4', chords: 'D D C D F C A D' },
    { tune: '- 16 - 16', chords: 'D D C C D D C D' },
    { tune: 'A4 2 G4 1 F4 1 G4 2 E4 2 F4 2 D4 2 E4 4 A4 2 C5 2 A4 2 G4 2 F4 2 E4 2 D4 4', chords: 'D C D A F G A D' },
    { tune: '- 16', chords: 'D C D A' }] },
  dread: { bpm: 72, beats: 4, lead: 'flute', vol: 0.7, back: 'dread', rest: 6, parts: [
    { tune: 'D4 3 F4 1 Eb4 4 D4 2 C4 2 D4 4 A4 3 G4 1 F4 2 Eb4 2 D4 4 - 4', chords: 'D Eb C D D Eb D D' },
    { tune: '- 4 A4 2 Bb4 2 A4 4 - 4 G4 2 F4 2 Eb4 4 D4 4 - 4', chords: 'D D D D C Eb D D' }] },
  crown: { bpm: 88, beats: 4, lead: 'brass', vol: 0.65, back: 'march', rest: 5, parts: [
    { tune: 'D4 2 F#4 2 G4 2 B4 2 A4 3 G4 1 F#4 4 B4 2 A4 2 G4 2 B4 2 A4 2 C#5 2 D5 4', chords: 'D G A D B G A D' }] }
};
export function notes(str) {
  const w = str.split(' '), out = [];
  for (let i = 0; i < w.length; i += 2) out.push([w[i], +w[i + 1]]);
  return out;
}
// Third and fifth above each bass note, kept inside the tune's own scale.
const CHORD = { D: ['D', 'A', 'D'], C: ['C', 'G', 'E'], A: ['A', 'E', 'A'], F: ['F', 'C', 'A'], G: ['G', 'D', 'B'], B: ['B', 'F#', 'B'], Eb: ['Eb', 'Bb', 'Eb'] };

let tune = null, wanted = '', wantedAmb = null;
export function music(name) {
  if (name === wanted) return;
  wanted = name;
  if (ac) startTune(name);
}
export function playing() { return wanted; }
function startTune(name) {
  const t = ac.currentTime;
  if (tune) { const old = tune.out; old.gain.cancelScheduledValues(t); old.gain.setTargetAtTime(0, t, 0.35); setTimeout(() => old.disconnect(), 3000); }
  tune = null;
  const def = TUNES[name];
  if (!def) return;
  const out = ac.createGain(), echo = ac.createDelay(1), fb = ac.createGain(), wet = ac.createGain();
  out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(def.vol, t + 0.8);
  out.connect(musicBus);
  // A soft echo stands in for a hall.
  echo.delayTime.value = 0.23; fb.gain.value = 0.32; wet.gain.value = 0.22;
  out.connect(echo); echo.connect(fb); fb.connect(echo); echo.connect(wet); wet.connect(musicBus);
  tune = { def, out, part: 0, next: t + (name === 'battle' ? 1.4 : 0.6) };
}
// Writes the music a little ahead of time; a timer calls it, and a slow frame can't upset the beat.
export function pump(until) {
  if (!ac || !tune) return;
  if (typeof until !== 'number') { if (ac.state !== 'running') return; until = ac.currentTime + 1; if (tune.next < ac.currentTime) tune.next = ac.currentTime + 0.1; }
  while (tune.next < until) {
    if (!tune.bars) { const p = tune.def.parts[tune.part]; tune.bars = barsOf(tune.def, p); tune.bar = 0; }
    const beat = 60 / tune.def.bpm, b = tune.bars[tune.bar];
    playBar(tune.def, b, tune.next, beat, tune.out);
    tune.next += tune.def.beats * beat;
    if (++tune.bar >= tune.bars.length) {
      tune.bars = null;
      tune.part = (tune.part + 1) % tune.def.parts.length;
      // After the last part, leave some quiet before it starts again.
      if (!tune.part) tune.next += tune.def.rest;
    }
  }
}
function barsOf(def, p) {
  const bars = p.chords.split(' ').map(chord => ({ chord, lead: p.lead || def.lead, notes: [] }));
  let at = 0;
  for (const [n, len] of notes(p.tune)) { if (n !== '-') bars[Math.floor(at / def.beats)].notes.push([n, at % def.beats, len]); at += len; }
  return bars;
}
function playBar(def, b, t, beat, out) {
  const lead = INSTRUMENTS[b.lead], [r, fifth, third] = CHORD[b.chord], n = def.beats, len = n * beat;
  for (const [note, at, l] of b.notes) lead(t + at * beat, hz(note), l * beat * 0.95, b.lead === 'brass' ? 0.6 : 0.55, out);
  if (def.back === 'arp') {
    const seq = n === 3 ? [r + 3, fifth + 3, third + 4] : [r + 3, fifth + 3, third + 4, fifth + 3];
    seq.forEach((x, i) => pluck(t + i * beat, hz(x), beat * 1.6, i ? 0.22 : 0.34, out));
    drone(t, hz(r + 2), len, 0.16, out);
  } else if (def.back === 'war') {
    for (let i = 0; i < 8; i++) pluck(t + i * beat / 2, hz((i % 4 === 3 ? fifth : r) + 2), beat / 2, i % 4 ? 0.35 : 0.55, out);
    [0, 1.5, 2, 3].forEach(k => drum(t + k * beat, k ? 0.45 : 0.8, out));
    for (let i = 1; i < 8; i += 2) tick(t + i * beat / 2, 0.5, out);
    drone(t, hz(r + 2), len, 0.3, out);
  } else if (def.back === 'dread') {
    drone(t, hz(r + 2), len, 0.5, out);
    drum(t, 0.6, out); drum(t + beat * 0.55, 0.3, out); drum(t + beat * 2, 0.45, out);
  } else {
    brass(t, hz(r + 3), len * 0.9, 0.3, out); brass(t, hz(fifth + 3), len * 0.9, 0.2, out);
    drum(t, 0.6, out); drum(t + 2 * beat, 0.4, out); drum(t + 3 * beat, 0.3, out); drum(t + 3.5 * beat, 0.3, out);
  }
}

// ---------------------------------------------------------------- background sounds
// Sea, wind and rain are noise through filters, always running and turned up or down.
const AMB = { sea: ['lowpass', 480, 0.5, 0.5], wind: ['bandpass', 420, 0.8, 0.3], rain: ['highpass', 3200, 0.4, 0.1] };
let amb = null;
export function ambience(want) {
  wantedAmb = want;
  if (!ac) return;
  const t = ac.currentTime;
  if (!amb) {
    amb = {};
    for (const k in AMB) {
      const [type, f, q] = AMB[k], s = ac.createBufferSource(), fl = ac.createBiquadFilter(), swell = ac.createGain(), g = ac.createGain();
      s.buffer = noiseBuf; s.loop = true; s.playbackRate.value = k === 'sea' ? 0.7 : 1;
      fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      g.gain.value = 0;
      s.connect(fl); fl.connect(swell); swell.connect(g); g.connect(ambBus); s.start(t, Math.random());
      // Waves roll in and the wind gusts.
      if (k !== 'rain') { const o = ac.createOscillator(), d = ac.createGain(); o.frequency.value = k === 'sea' ? 0.13 : 0.09; d.gain.value = 0.45; swell.gain.value = 0.55; o.connect(d); d.connect(swell.gain); o.start(t); }
      amb[k] = { g, now: 0 };
    }
  }
  for (const k in AMB) { const v = (want[k] || 0) * AMB[k][3]; if (Math.abs(v - amb[k].now) > 0.004) { amb[k].now = v; amb[k].g.gain.setTargetAtTime(v, t, 0.8); } }
}
