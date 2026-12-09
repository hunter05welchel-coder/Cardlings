// Pure game logic. No DOM. Runs in the browser and in Node.
import { CFG } from '../config.js';

export function rng(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const FAMS = Object.keys(CFG.families);
const PERS = Object.keys(CFG.personality);
const NAME_A = ['Mo', 'Pip', 'Zu', 'Bri', 'Tak', 'Ne', 'Oli', 'Fen', 'Kip', 'Wub', 'Sa', 'Dro'];
const NAME_B = ['bo', 'kin', 'zy', 'la', 'mo', 'rix', 'ble', 'to', 'ni', 'pher', 'gs', 'ra'];

// A creature's look and nature all come from one seed, so each is one of a kind.
export function makeTraits(seed) {
  const r = rng(seed);
  const family = FAMS[Math.floor(r() * FAMS.length)];
  const f = CFG.families[family];
  const si = Math.floor(r() * f.species.length);
  return {
    seed, family, species: f.species[si],
    hue: (f.hue[si] + (r() - 0.5) * 0.09 + 1) % 1,
    size: +(0.8 + r() * 0.5).toFixed(2),
    personality: PERS[Math.floor(r() * PERS.length)],
    shiny: r() < 0.06,
    name: NAME_A[Math.floor(r() * NAME_A.length)] + NAME_B[Math.floor(r() * NAME_B.length)],
  };
}

function spawnCreature(s, r) {
  const half = CFG.world.size / 2 - 4;
  let x, z, tries = 0;
  do { x = (r() * 2 - 1) * half; z = (r() * 2 - 1) * half; tries++; }
  while (tries < 40 && Math.hypot(x - s.player.x, z - s.player.z) < 12);
  const c = { id: s.nextId++, x, z, dir: r() * 6.283, ...makeTraits(Math.floor(r() * 2 ** 31)),
    trust: 0, state: 'wander', timer: 1 + r() * 3, target: null };
  s.creatures.push(c);
  return c;
}

export function newGame(seed = 1, save = null) {
  const r = rng(seed);
  const half = CFG.world.size / 2 - 2;
  const s = {
    seed, r, t: 0, mode: 'play', nextId: 1,
    player: { x: 0, z: 0, dir: 0, speed: 0 },
    trees: [], bushes: [], creatures: [], drops: [],
    berries: save?.berries ?? CFG.berry.start,
    cards: save?.cards ?? {},            // cardId -> creature record (the card only supplies its ID)
    toast: null, toastT: 0, events: [], respawnT: 0,
    view: 'world', out: [],             // out = caught creatures that are off their card (following you or in the pen)
  };
  for (let i = 0; i < CFG.world.trees; i++) {
    const x = (r() * 2 - 1) * half, z = (r() * 2 - 1) * half;
    if (Math.hypot(x, z) > 5) s.trees.push({ x, z, r: 0.7 + r() * 0.4, h: 0.8 + r() * 0.6 });
  }
  for (let i = 0; i < CFG.world.bushes; i++) {
    const x = (r() * 2 - 1) * half, z = (r() * 2 - 1) * half;
    s.bushes.push({ x, z, berries: CFG.berry.perBush, regrow: 0 });
  }
  s.bushes[0].x = 3.5; s.bushes[0].z = -2.5; // one close to the start so the first minute teaches itself
  for (let i = 0; i < CFG.world.creatures; i++) spawnCreature(s, r);
  for (const rec of Object.values(s.cards)) { if (!rec.where) rec.where = 'card'; if (rec.where !== 'card') addOut(s, rec, rec.where); }
  return s;
}

function say(s, text) { s.toast = text; s.toastT = CFG.toastTime; }
function emit(s, type, data = {}) { s.events.push({ type, ...data }); }

function moveWithCollisions(s, e, dx, dz, radius) {
  const half = CFG.world.size / 2 - 1;
  e.x = Math.max(-half, Math.min(half, e.x + dx));
  e.z = Math.max(-half, Math.min(half, e.z + dz));
  for (const t of s.trees) {
    const d = Math.hypot(e.x - t.x, e.z - t.z), min = radius + t.r * 0.55;
    if (d < min && d > 0.0001) { e.x = t.x + (e.x - t.x) / d * min; e.z = t.z + (e.z - t.z) / d * min; }
  }
}

// input: { mx, mz } each -1..1 (length <= 1)
export function update(s, dt, input) {
  if (s.mode !== 'play') return;
  s.t += dt;
  if (s.toastT > 0) { s.toastT -= dt; if (s.toastT <= 0) s.toast = null; }
  if (s.view === 'pen') { updatePen(s, dt); return; }   // the wild is frozen while you watch the pen
  const C = CFG.creature, p = s.player;

  // player
  let mag = Math.hypot(input.mx, input.mz);
  if (mag > 1) { input.mx /= mag; input.mz /= mag; mag = 1; }
  p.speed = mag * CFG.player.speed;
  if (mag > 0.05) {
    p.dir = Math.atan2(input.mx, input.mz);
    moveWithCollisions(s, p, input.mx * CFG.player.speed * dt, input.mz * CFG.player.speed * dt, CFG.player.radius);
  }
  const running = mag > CFG.player.creepFrac;

  // bushes: walk up to pick
  for (const b of s.bushes) {
    if (b.berries === 0) { b.regrow -= dt; if (b.regrow <= 0) b.berries = CFG.berry.perBush; continue; }
    if (dist(b, p) < CFG.berry.pickRadius && s.berries < CFG.berry.max) {
      const take = Math.min(b.berries, CFG.berry.max - s.berries);
      s.berries += take; b.berries -= take;
      if (b.berries === 0) b.regrow = CFG.berry.regrow;
      emit(s, 'pick', { n: take }); say(s, `Picked ${take} berr${take > 1 ? 'ies' : 'y'}`);
    }
  }

  // creatures
  for (const c of s.creatures) {
    const P = CFG.personality[c.personality];
    const d = dist(c, p);
    const ready = c.trust >= 1;
    // running close by scares the skittish ones (not once they trust you fully)
    if (!ready && running && d < C.noticeRadius * P.skittish && c.state !== 'flee') {
      c.state = 'flee'; c.timer = 1.6; c.target = null;
      c.trust = Math.max(0, c.trust - P.scareLoss);
      emit(s, 'scare', { id: c.id });
    }
    if (c.state === 'flee') {
      c.dir = Math.atan2(c.x - p.x, c.z - p.z);
      moveWithCollisions(s, c, Math.sin(c.dir) * C.fleeSpeed * dt, Math.cos(c.dir) * C.fleeSpeed * dt, 0.4);
      c.timer -= dt; if (c.timer <= 0) { c.state = 'wander'; c.timer = 1; }
      continue;
    }
    if (c.state === 'eat') {
      c.timer -= dt;
      if (c.timer <= 0) {
        const was = c.trust;
        c.trust = Math.min(1, c.trust + P.trust);
        c.state = 'wander'; c.timer = 1.5;
        emit(s, 'ate', { id: c.id });
        if (was < 1 && c.trust >= 1) { emit(s, 'ready', { id: c.id }); say(s, `${c.species} trusts you. Tap a card to catch it!`); }
      }
      continue;
    }
    // look for a berry on the ground
    if (!ready && !c.target) {
      let best = null, bd = C.smellRadius;
      for (const b of s.drops) { if (b.claimed) continue; const bdist = dist(c, b); if (bdist < bd) { bd = bdist; best = b; } }
      if (best) { best.claimed = c.id; c.target = best; c.state = 'toBerry'; }
    }
    if (c.state === 'toBerry' && c.target) {
      const b = c.target, bd = dist(c, b);
      if (bd < 0.5) { s.drops.splice(s.drops.indexOf(b), 1); c.target = null; c.state = 'eat'; c.timer = C.eatTime; emit(s, 'eatStart', { id: c.id }); }
      else { c.dir = Math.atan2(b.x - c.x, b.z - c.z);
        moveWithCollisions(s, c, Math.sin(c.dir) * C.eatSpeed * dt, Math.cos(c.dir) * C.eatSpeed * dt, 0.4); }
      continue;
    }
    if (ready) { // follows you around, waiting for a card
      if (d > CFG.creature.followDist) { c.dir = Math.atan2(p.x - c.x, p.z - c.z);
        moveWithCollisions(s, c, Math.sin(c.dir) * C.eatSpeed * dt, Math.cos(c.dir) * C.eatSpeed * dt, 0.4); }
      continue;
    }
    // wander
    c.timer -= dt;
    if (c.timer <= 0) { c.dir += (s.r() - 0.5) * 2.6; c.timer = 1.5 + s.r() * 3; c.moving = s.r() < 0.7; }
    if (c.moving) moveWithCollisions(s, c, Math.sin(c.dir) * C.wanderSpeed * dt, Math.cos(c.dir) * C.wanderSpeed * dt, 0.4);
    if (d > C.farRadius && c.trust > 0) c.trust = Math.max(0, c.trust - C.trustDecay * dt);
  }

  // followers trail behind the player in a line
  let fi = 0;
  for (const e of s.out) { if (e.place !== 'follow') continue; fi++;
    const tx = p.x - Math.sin(p.dir) * CFG.pen.followGap * fi, tz = p.z - Math.cos(p.dir) * CFG.pen.followGap * fi;
    const d = Math.hypot(tx - e.x, tz - e.z);
    if (d > 0.35) { const sp = Math.min(d * 7, CFG.player.speed * 1.15); e.dir = Math.atan2(tx - e.x, tz - e.z);
      moveWithCollisions(s, e, Math.sin(e.dir) * sp * dt, Math.cos(e.dir) * sp * dt, 0.35); e.moving = true; } else e.moving = false;
    tickEmote(e, dt); }

  // keep the world stocked
  if (s.creatures.length < CFG.world.creatures) {
    s.respawnT += dt;
    if (s.respawnT >= C.respawn) { s.respawnT = 0; spawnCreature(s, s.r); }
  }
}

// Throw a berry a short way in front of the player.
export function throwBerry(s) {
  if (s.mode !== 'play' || s.view !== 'world') return false;
  if (s.berries <= 0) { say(s, 'No berries. Walk into a berry bush to pick some.'); emit(s, 'deny'); return false; }
  const p = s.player;
  // aim at the nearest creature in range, else straight ahead
  let aim = null, bd = CFG.berry.throwRange + 3;
  for (const c of s.creatures) { if (c.trust >= 1) continue; const d = dist(c, p); if (d < bd) { bd = d; aim = c; } }
  let x, z;
  if (aim) { const k = Math.max(0, (bd - 1.6)) / (bd || 1); const kk = Math.min(k, CFG.berry.throwRange / (bd || 1));
    x = p.x + (aim.x - p.x) * kk; z = p.z + (aim.z - p.z) * kk; }
  else { x = p.x + Math.sin(p.dir) * 3.5; z = p.z + Math.cos(p.dir) * 3.5; }
  s.berries--; s.drops.push({ x, z, claimed: null, from: { x: p.x, z: p.z }, t0: s.t });
  emit(s, 'throw');
  return true;
}

export function nearestReady(s) {
  let best = null, bd = CFG.creature.catchRadius;
  for (const c of s.creatures) { if (c.trust < 1) continue; const d = dist(c, s.player); if (d < bd) { bd = d; best = c; } }
  return best;
}

// ---------- creatures that are off their card ----------
function addOut(s, rec, place) {
  const a = s.r() * 6.283, rr = s.r() * (CFG.pen.radius - 1.5);
  const e = { cardId: rec.cardId, place, family: rec.family, species: rec.species, hue: rec.hue, size: rec.size, personality: rec.personality,
    shiny: rec.shiny, name: rec.name, seed: rec.seed, dir: a, state: 'idle', timer: 0.5 + s.r() * 2, emote: null, emoteT: 0, hopT: 0, moving: false, other: null,
    x: place === 'pen' ? Math.cos(a) * rr : s.player.x - Math.sin(s.player.dir) * 1.5, z: place === 'pen' ? Math.sin(a) * rr : s.player.z - Math.cos(s.player.dir) * 1.5 };
  s.out.push(e); rec.where = place; return e;
}
function removeOut(s, e, rec) { s.out.splice(s.out.indexOf(e), 1); for (const o of s.out) if (o.other === e) { o.other = null; o.state = 'idle'; o.timer = 0.5; } rec.where = 'card'; }
function tickEmote(e, dt) { if (e.hopT > 0) e.hopT -= dt; if (e.emoteT > 0) { e.emoteT -= dt; if (e.emoteT <= 0 && e.state !== 'nap') e.emote = null; } }
const setEmote = (e, m, t = 1.6) => { e.emote = m; e.emoteT = t; };
export const countOut = (s, place) => s.out.filter(e => e.place === place).length;

export function setView(s, view) { if (s.mode !== 'play' || s.view === view) return; s.view = view; emit(s, 'view', { view }); }

// The pen: nothing to manage, they just live. Bold ones start chases, curious ones visit, shy ones hang back.
function updatePen(s, dt) {
  const P = CFG.pen, pen = s.out.filter(e => e.place === 'pen');
  const go = (e, tx, tz, sp) => { const d = Math.hypot(tx - e.x, tz - e.z); if (d < 0.05) return d; e.dir = Math.atan2(tx - e.x, tz - e.z);
    const st = Math.min(d, sp * dt); e.x += Math.sin(e.dir) * st; e.z += Math.cos(e.dir) * st; e.moving = true; return d; };
  for (const e of pen) {
    tickEmote(e, dt); e.timer -= dt; e.moving = false;
    const o = e.other;
    if (e.state === 'idle') {
      if (e.timer <= 0) {
        const r = s.r(), others = pen.filter(x => x !== e && x.state !== 'nap');
        const social = { bold: 0.5, curious: 0.45, shy: 0.15 }[e.personality];
        if (r < 0.1) { e.state = 'nap'; e.timer = 4 + s.r() * 4; e.emote = 'z'; e.emoteT = 99; }
        else if (others.length && r < 0.1 + social) { e.other = others[Math.floor(s.r() * others.length)]; e.state = e.personality === 'bold' ? 'chase' : 'visit'; e.timer = 5; }
        else { const a = s.r() * 6.283, rr = Math.sqrt(s.r()) * (P.radius - 1); e.tx = Math.cos(a) * rr; e.tz = Math.sin(a) * rr; e.state = 'walk'; e.timer = 4; }
      }
    } else if (e.state === 'walk') { if (go(e, e.tx, e.tz, P.walkSpeed) < 0.15 || e.timer <= 0) { e.state = 'idle'; e.timer = 1 + s.r() * 2.5; }
    } else if (e.state === 'visit') {
      if (!o || e.timer <= 0) { e.state = 'idle'; e.timer = 1; e.other = null; }
      else if (go(e, o.x, o.z, P.walkSpeed * 1.4) < 1.3) { setEmote(e, 'heart'); if (o.state !== 'nap') setEmote(o, 'heart'); e.hopT = 0.5; emit(s, 'greet');
        e.state = 'idle'; e.timer = 2 + s.r() * 2; e.other = null; }
    } else if (e.state === 'chase') {
      if (!o || e.timer <= 0) { e.state = 'idle'; e.timer = 1.5; e.other = null; }
      else { const d = go(e, o.x, o.z, P.chaseSpeed);
        if (d < 3.2 && o.state !== 'run' && o.state !== 'nap') { o.state = 'run'; o.other = e; o.timer = 2.2; setEmote(o, 'bang', 0.9); }
        if (d < 1.0) { setEmote(e, 'note'); setEmote(o, 'note'); e.hopT = o.hopT = 0.5; emit(s, 'tag'); e.state = 'idle'; e.timer = 2 + s.r() * 2; e.other = null;
          if (o.state === 'run') { o.state = 'idle'; o.timer = 1.5; o.other = null; } } }
    } else if (e.state === 'run') {
      if (!o || e.timer <= 0) { e.state = 'idle'; e.timer = 1; e.other = null; }
      else { let ax = e.x - o.x, az = e.z - o.z; const d = Math.hypot(ax, az) || 1; ax /= d; az /= d;
        const rc = Math.hypot(e.x, e.z); if (rc > P.radius - 1.2) { ax = ax * 0.3 - e.z / rc; az = az * 0.3 + e.x / rc; } // slide along the fence
        go(e, e.x + ax * 3, e.z + az * 3, P.chaseSpeed * 0.92); }
    } else if (e.state === 'nap') { if (e.timer <= 0) { e.state = 'idle'; e.timer = 1; e.emote = null; } }
    const rc = Math.hypot(e.x, e.z), max = P.radius - 0.6; if (rc > max) { e.x *= max / rc; e.z *= max / rc; }
  }
  // don't stand inside each other
  for (let i = 0; i < pen.length; i++) for (let j = i + 1; j < pen.length; j++) { const a = pen[i], b = pen[j]; let dx = b.x - a.x, dz = b.z - a.z; const d = Math.hypot(dx, dz);
    if (d < 0.9 && d > 0.001) { const k = (0.9 - d) / 2 / d; a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; } }
}

export function pet(s, cardId) {
  const e = s.out.find(x => x.cardId === cardId); if (!e || s.mode !== 'play') return false;
  if (e.state === 'nap') { e.state = 'idle'; e.timer = 1.5; }
  setEmote(e, 'heart', 1.4); e.hopT = 0.6; emit(s, 'pet'); return true;
}

// A card was tapped. The card gives us only its ID; everything else lives in the game.
export function tapCard(s, cardId) {
  cardId = String(cardId || '').trim();
  if (!cardId || s.mode !== 'play') return { result: 'bad' };
  const held = s.cards[cardId];
  if (held) {
    const e = s.out.find(x => x.cardId === cardId), who = `${held.name} the ${held.species}`;
    const pop = (type, x, z) => emit(s, type, { cardId, x, z, hue: held.hue });
    if (s.view === 'pen') {
      if (e && e.place === 'pen') { pop('cardIn', e.x, e.z); removeOut(s, e, held); say(s, `${held.name} is back on its card.`); return { result: 'in', record: held }; }
      if (countOut(s, 'pen') >= CFG.pen.max) { say(s, `The pen is full (${CFG.pen.max}). Tap a pen creature's card to call one back.`); emit(s, 'deny'); return { result: 'full', record: held }; }
      if (e) removeOut(s, e, held);
      const n = addOut(s, held, 'pen'); pop('cardOut', n.x, n.z); say(s, `${who} hops into the pen.`); return { result: 'pen', record: held };
    }
    if (e && e.place === 'follow') { pop('cardIn', e.x, e.z); removeOut(s, e, held); say(s, `${held.name} is back on its card.`); return { result: 'in', record: held }; }
    if (countOut(s, 'follow') >= CFG.pen.followMax) { say(s, `Only ${CFG.pen.followMax} can follow you at once.`); emit(s, 'deny'); return { result: 'full', record: held }; }
    const fromPen = e && e.place === 'pen'; if (e) removeOut(s, e, held);
    const n = addOut(s, held, 'follow'); pop('cardOut', n.x, n.z); say(s, fromPen ? `${held.name} leaves the pen to follow you.` : `${who} comes out to follow you.`);
    return { result: 'follow', record: held };
  }
  const c = s.view === 'world' ? nearestReady(s) : null;
  if (!c) { say(s, s.view === 'pen' ? 'Blank card. Catch a creature out in the wild first.' : 'Blank card. Earn a creature\'s trust first, then tap.'); emit(s, 'cardBlank', { cardId }); return { result: 'blank' }; }
  const record = { cardId, seed: c.seed, family: c.family, species: c.species, hue: c.hue, size: c.size,
    personality: c.personality, shiny: c.shiny, name: c.name, level: 1, caughtAt: Date.now(), where: 'card' };
  s.cards[cardId] = record;
  s.creatures.splice(s.creatures.indexOf(c), 1);
  say(s, `Caught ${c.name} the ${c.species}! Tap the card again to bring it out.`);
  emit(s, 'caught', { cardId, x: c.x, z: c.z, hue: c.hue });
  return { result: 'caught', record };
}

export function saveData(s) { return { v: 1, berries: s.berries, cards: s.cards }; }

export function toText(s) {
  return JSON.stringify({
    mode: s.mode, view: s.view, t: +s.t.toFixed(2), berries: s.berries, following: countOut(s, 'follow'), inPen: countOut(s, 'pen'),
    player: { x: +s.player.x.toFixed(1), z: +s.player.z.toFixed(1) },
    wild: s.creatures.length, ready: s.creatures.filter(c => c.trust >= 1).length,
    cards: Object.keys(s.cards).length, drops: s.drops.length, toast: s.toast,
  });
}
