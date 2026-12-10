// Placeholder blips for the first slice. Real recorded sounds replace these later.
let ctx = null, vol = 0.5;
export const setVolume = v => { vol = v; };
export function unlockAudio() { try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); } catch {} }
function tone(f, d, type = 'sine', when = 0, g = 0.25) {
  if (!ctx) return; const t = ctx.currentTime + when, o = ctx.createOscillator(), a = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); a.gain.setValueAtTime(g * vol, t); a.gain.exponentialRampToValueAtTime(0.001, t + d);
  o.connect(a).connect(ctx.destination); o.start(t); o.stop(t + d + 0.02);
}
export const sfx = {
  pick: () => { tone(660, 0.08, 'triangle'); tone(880, 0.1, 'triangle', 0.07); },
  throw: () => tone(320, 0.12, 'sine'),
  ate: () => { tone(520, 0.07, 'square', 0, 0.12); tone(620, 0.07, 'square', 0.09, 0.12); },
  scare: () => tone(180, 0.2, 'sawtooth', 0, 0.15),
  ready: () => [523, 659, 784].forEach((f, i) => tone(f, 0.16, 'triangle', i * 0.1)),
  caught: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.22, 'triangle', i * 0.09, 0.3)),
  deny: () => tone(150, 0.15, 'square', 0, 0.12),
  cardHeld: () => { tone(700, 0.08, 'sine'); tone(700, 0.08, 'sine', 0.12); },
  cardOut: () => [392, 523, 784].forEach((f, i) => tone(f, 0.14, 'triangle', i * 0.07)),
  cardIn: () => [784, 523, 392].forEach((f, i) => tone(f, 0.12, 'triangle', i * 0.07)),
  pet: () => { tone(880, 0.09, 'sine'); tone(1175, 0.12, 'sine', 0.08); },
  greet: () => tone(990, 0.08, 'sine', 0, 0.1),
  tag: () => tone(660, 0.07, 'square', 0, 0.08),
  view: () => tone(440, 0.1, 'triangle', 0, 0.15),
  cardBlank: () => tone(240, 0.14, 'sine'),
};
