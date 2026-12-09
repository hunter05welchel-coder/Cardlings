import { CFG } from './config.js';
import * as SIM from './sim/sim.js';
import { createRenderer } from './render/render.js';
import { sfx, unlockAudio } from './audio/audio.js';

const $ = id => document.getElementById(id);
const TEST = new URLSearchParams(location.search).has('test');
const SAVE_KEY = 'cardlings-save-v1';
const VERSION = __VERSION__;
// Loading is careful on purpose: keep a copy of the save from the start of every session, and never overwrite a save we could not read.
const load = () => { if (TEST) return null; let raw = null;
  try { raw = localStorage.getItem(SAVE_KEY); if (!raw) return null; const data = JSON.parse(raw); localStorage.setItem(SAVE_KEY + '-prev', raw); return data; }
  catch { try { if (raw) localStorage.setItem(SAVE_KEY + '-unreadable', raw); } catch {} return null; } };
const save = () => { if (TEST) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify(SIM.saveData(state))); } catch {} };

let state = SIM.newGame(Date.now() % 100000, load());
state.mode = 'menu';
const R = createRenderer($('c'));

// ---------- input ----------
const keys = new Set(); const stick = { on: false, id: null, ox: 0, oy: 0, mx: 0, mz: 0 };
const input = { mx: 0, mz: 0 };
addEventListener('keydown', e => { if (e.repeat) return; keys.add(e.code);
  if (e.code === 'Space') { e.preventDefault(); doBerry(); } if (e.code === 'KeyC') doCard(); });
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const cv = $('c'), stickEl = $('stick'), knob = stickEl.firstElementChild, SR = 55;
cv.addEventListener('pointerdown', e => { if (state.mode === 'play') { const id = R.pick(e.clientX, e.clientY, state);
    if (id) { unlockAudio(); if (id === 'hut') SIM.rotatePen(state); else SIM.pet(state, id); return; } if (state.view === 'pen') return; }
  if (stick.on || state.mode !== 'play') return; stick.on = true; stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY;
  stickEl.style.display = 'block'; stickEl.style.left = e.clientX + 'px'; stickEl.style.top = e.clientY + 'px'; knob.style.transform = ''; try { cv.setPointerCapture(e.pointerId); } catch {} });
cv.addEventListener('pointermove', e => { if (!stick.on || e.pointerId !== stick.id) return;
  let dx = (e.clientX - stick.ox) / SR, dy = (e.clientY - stick.oy) / SR; const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
  stick.mx = dx; stick.mz = dy; knob.style.transform = `translate(${dx * SR}px,${dy * SR}px)`; });
const endStick = e => { if (e.pointerId !== stick.id) return; stick.on = false; stick.mx = stick.mz = 0; stickEl.style.display = 'none'; };
cv.addEventListener('pointerup', endStick); cv.addEventListener('pointercancel', endStick);
function readInput() {
  let x = 0, z = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1; if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) z -= 1; if (keys.has('KeyS') || keys.has('ArrowDown')) z += 1;
  const m = Math.hypot(x, z); if (m > 0) { const k = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 0.45 : 1) / m; x *= k; z *= k; }
  if (stick.on) { x = stick.mx; z = stick.mz; }
  input.mx = x; input.mz = z;
}

// ---------- cards: real NFC when the browser allows it, pretend cards otherwise ----------
const nfc = { supported: 'NDEFReader' in window, scanning: false, blocked: false, lastId: null, lastAt: 0 };
const emptyPretend = () => { let n = 1; while (SIM.onCard(state, 'pretend-' + n)) n++; return 'pretend-' + n; };
function setNfcBadge(text) { const el = $('nfc'); el.textContent = text; el.style.display = text ? '' : 'none'; }
async function startNfc() {
  try { const reader = new NDEFReader(); await reader.scan();
    reader.onreading = ev => { const id = ev.serialNumber || fallbackId(ev), now = Date.now();
      if (id === nfc.lastId && now - nfc.lastAt < CFG.cardRepeatMs) { nfc.lastAt = now; return; } // a card held in place reads over and over: count it once
      nfc.lastId = id; nfc.lastAt = now; onCard(id); };
    reader.onreadingerror = () => toast('Could not read that card. Hold it still and try again.');
    nfc.scanning = true; setNfcBadge('Card reader on'); toast('Card reader is on. Hold a card to the back of your phone.');
  } catch (err) { nfc.blocked = true; setNfcBadge('Pretend cards'); toast('Real cards are blocked on this page, so CARD uses pretend cards for now.'); }
}
function fallbackId(ev) { try { return 'rec-' + ev.message.records.map(r => new TextDecoder().decode(r.data)).join('|').slice(0, 60); } catch { return ''; } }
function doCard() {
  if (state.mode !== 'play') return; unlockAudio();
  if (nfc.supported && !nfc.blocked) { if (!nfc.scanning) startNfc(); else toast('Card reader is on. Hold a card to the back of your phone.'); return; }
  onCard(emptyPretend()); // pretend card: the lowest-numbered empty one, so everything can be played without real cards
}
function onCard(id) { if (state.mode !== 'play') return; const r = SIM.tapCard(state, id); if (r.result !== 'blank' && r.result !== 'bad') save(); return r; }
// a card can also carry a link that opens the game with its ID
const urlCard = new URLSearchParams(location.search).get('card');

// ---------- actions + UI ----------
function doBerry() { if (state.mode !== 'play') return; unlockAudio(); SIM.throwBerry(state); }
$('btnBerry').addEventListener('click', doBerry);
$('btnCard').addEventListener('click', doCard);
$('btnPen').addEventListener('click', () => { if (state.mode !== 'play') return; unlockAudio(); stick.on = false; stick.mx = stick.mz = 0; stickEl.style.display = 'none'; SIM.setView(state, state.view === 'pen' ? 'world' : 'pen'); });
$('btnPlay').addEventListener('click', () => { unlockAudio(); $('start').style.display = 'none'; state.mode = 'play';
  if (!nfc.supported) setNfcBadge('Pretend cards'); if (urlCard) onCard(urlCard); });
$('btnCol').addEventListener('click', () => { if (state.mode !== 'play') return; state.mode = 'paused'; renderCollection(); $('col').style.display = 'flex'; });
$('btnColClose').addEventListener('click', () => { $('col').style.display = 'none'; state.mode = 'play'; });
function renderCollection() {
  const list = Object.values(state.owned).sort((a, b) => b.caughtAt - a.caughtAt), el = $('colList');
  el.textContent = '';
  if (!list.length) { const p = document.createElement('p'); p.textContent = 'No creatures yet. Everything you catch shows up here.'; el.append(p); return; }
  for (const c of list) { const row = document.createElement('div'); row.className = 'row';
    const sw = document.createElement('div'); sw.className = 'swatch'; sw.style.background = `hsl(${Math.round(c.hue * 360)} 68% 56%)`;
    const t = document.createElement('div'); const b = document.createElement('b'); b.textContent = `${c.name} the ${c.species}${c.shiny ? ' \u2605' : ''}`;
    const where = c.where === 'card' ? `on card \u2026${String(c.cardId).slice(-5)}` : c.where === 'follow' ? 'following you' : c.active ? 'in the pen' : 'in the pen (resting in the hut)';
    const sm = document.createElement('small'); sm.textContent = `${c.family} \u00b7 ${c.personality} \u00b7 ${where}`;
    t.append(b, sm); row.append(sw, t);
    if (!nfc.scanning && c.where === 'card') { const tb = document.createElement('button'); tb.className = 'tapbtn'; tb.textContent = 'Pretend tap';
      tb.onclick = () => { $('col').style.display = 'none'; state.mode = 'play'; onCard(c.cardId); }; row.append(tb); }
    el.append(row); }
}
let toastTimer = 0, uiToast = null;
function toast(text) { uiToast = text; toastTimer = CFG.toastTime; }
function syncHud(dt) {
  $('berries').textContent = state.berries; $('cards').textContent = Object.keys(state.owned).length;
  if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) uiToast = null; }
  const text = state.toast || uiToast, el = $('toast');
  if (text) { el.textContent = text; el.classList.add('on'); } else el.classList.remove('on');
  $('btnCard').classList.toggle('pulse', state.view === 'world' && !!SIM.nearestReady(state));
  const pen = state.view === 'pen'; $('btnBerry').style.display = pen ? 'none' : ''; $('btnPen').textContent = pen ? 'WILD' : 'PEN';
}
function handleEvents() {
  for (const e of state.events) { sfx[e.type]?.();
    if (e.type === 'caught') { R.burst(e.x, e.z, e.hue); const f = $('flash'); f.style.transition = 'none'; f.style.opacity = 0.8; requestAnimationFrame(() => { f.style.transition = 'opacity .5s'; f.style.opacity = 0; });
      try { navigator.vibrate?.([40, 40, 120]); } catch {} }
    if (e.type === 'cardOut' || e.type === 'cardIn') { R.burst(e.x, e.z, e.hue); try { navigator.vibrate?.(25); } catch {} }
    if (e.type === 'ready') { try { navigator.vibrate?.(30); } catch {} }
    if (e.type === 'cardHeld' || e.type === 'cardBlank') uiToast = null; }
  state.events.length = 0;
}

// hidden debug panel: tap the berry counter 5 times
let dbgTaps = 0;
$('berryPill').addEventListener('click', () => { if (++dbgTaps === 5) { const d = $('dbg'); d.style.display = 'flex';
  const add = (label, fn) => { const b = document.createElement('button'); b.textContent = label; b.onclick = fn; d.append(b); };
  add('+5 berries', () => { state.berries = Math.min(CFG.berry.max, state.berries + 5); });
  add('Nearest trusts me', () => { const c = nearest(); if (c) c.trust = 1; });
  add('Pretend empty card', () => onCard(emptyPretend()));
  add('Wipe save', () => { try { localStorage.removeItem(SAVE_KEY); } catch {} location.reload(); }); } });
function nearest() { let b = null, bd = 1e9; for (const c of state.creatures) { const d = Math.hypot(c.x - state.player.x, c.z - state.player.z); if (d < bd) { bd = d; b = c; } } return b; }

// ---------- if something breaks on the phone, show a report Hunter can copy and send ----------
let reported = false;
function report(msg) { if (reported) return; reported = true; let snap = ''; try { snap = SIM.toText(state) + ' | ' + SIM.problems(state).join('; '); } catch {}
  const text = `Cardlings ${VERSION} error: ${msg}\n${snap}\n${navigator.userAgent}`; const bar = $('err'); bar.style.display = 'block'; bar.textContent = 'Something broke. Tap here to copy a report for Claude.';
  bar.onclick = () => { navigator.clipboard?.writeText(text).then(() => { bar.textContent = 'Report copied. Paste it to Claude. (Tap to hide)'; bar.onclick = () => { bar.style.display = 'none'; }; }).catch(() => { bar.textContent = text; }); }; }
addEventListener('error', e => report(e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno));
addEventListener('unhandledrejection', e => report('promise: ' + (e.reason?.message || e.reason)));
$('ver').textContent = 'v' + VERSION;

// ---------- loop ----------
const STEP = 1000 / 60; let acc = 0, last = performance.now(), manual = TEST;
function step(dt) { readInput(); SIM.update(state, dt, input); handleEvents(); syncHud(dt); }
function frame(now) {
  if (!manual) { acc += Math.min(now - last, 250); last = now; while (acc >= STEP) { step(STEP / 1000); acc -= STEP; } }
  R.draw(state); requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange', () => { last = performance.now(); acc = 0; if (document.hidden) { keys.clear(); save(); } });
requestAnimationFrame(frame);

window.advanceTime = ms => { manual = true; for (let i = 0, n = Math.max(1, Math.round(ms / STEP)); i < n; i++) step(STEP / 1000); R.draw(state); };
window.render_game_to_text = () => SIM.toText(state);
window.__test = { newGame(seed) { state = SIM.newGame(seed); $('start').style.display = 'none'; return state; },
  get state() { return state; }, tapCard: onCard, VERSION, problems: () => SIM.problems(state), setView: v => SIM.setView(state, v), pet: id => SIM.pet(state, id), pick: (x, y) => R.pick(x, y, state),
  grant(n) { for (let i = 0; i < n; i++) { const t = SIM.makeTraits(1000 + i * 37), id = 'g' + i; state.owned[id] = { ...t, id, cardId: 'grant-' + i, level: 1, caughtAt: i, where: 'card', active: false }; } }, throwBerry: doBerry, nearest, CFG };
