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
    owned: migrate(save),                // creatureId -> record. A card only holds a creature while where === 'card'.
    selected: null, selT: 0, ownSeq: 1,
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
  let shown = 0;
  for (const rec of Object.values(s.owned)) { if (rec.where === 'follow') addOut(s, rec, 'follow'); else if (rec.where === 'pen') { if (shown++ < CFG.pen.active) addOut(s, rec, 'pen'); else rec.active = false; } }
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
  if (s.selT > 0) { s.selT -= dt; if (s.selT <= 0) s.selected = null; }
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
      emit(s, 'pick', { n: take, x: b.x, z: b.z }); say(s, `Picked ${take} berr${take > 1 ? 'ies' : 'y'}`);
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
      emit(s, 'scare', { id: c.id, x: c.x, z: c.z });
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
        emit(s, 'ate', { id: c.id, x: c.x, z: c.z, size: c.size });
        if (was < 1 && c.trust >= 1) { emit(s, 'ready', { id: c.id, x: c.x, z: c.z, size: c.size }); say(s, `${c.species} trusts you. Tap a card to catch it!`); }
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
      if (bd < 0.5) { s.drops.splice(s.drops.indexOf(b), 1); c.target = null; c.state = 'eat'; c.timer = C.eatTime; emit(s, 'eatStart', { id: c.id, x: c.x, z: c.z }); }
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

// ---------- creatures and cards ----------
// A creature is on a card, following you, or in the pen. A card is only "full" while a creature is on it,
// so once a creature is out, that card is empty again and can catch or carry another.
function migrate(save) {
  if (!save || typeof save !== 'object') return {};
  let owned = {};
  if (save.owned && typeof save.owned === 'object') owned = save.owned;
  else { let i = 0;                          // v1 saves were keyed by card
    for (const rec of Object.values(save.cards || {})) { const id = 'k' + (++i), where = rec.where || 'card'; owned[id] = { ...rec, id, where, cardId: where === 'card' ? rec.cardId : null }; } }
  return repair(owned);
}
// Never lose a creature to bad data: fix what can be fixed, and anything that can't keep its card goes to the pen.
export function repair(owned) {
  const out = {}, usedCards = new Set(); let n = 0;
  for (const [key, r] of Object.entries(owned)) {
    if (!r || typeof r !== 'object' || !Number.isFinite(r.seed)) continue;      // not a creature at all
    const t = makeTraits(r.seed), rec = { ...t, level: 1, caughtAt: 0, ...r, id: key };
    for (const k of ['hue', 'size']) if (!Number.isFinite(rec[k])) rec[k] = t[k];
    if (!CFG.personality[rec.personality]) rec.personality = t.personality;
    if (!CFG.families[rec.family]) { rec.family = t.family; rec.species = t.species; }
    if (!['card', 'follow', 'pen'].includes(rec.where)) rec.where = 'pen';
    if (rec.where === 'card') { if (!rec.cardId || usedCards.has(rec.cardId)) { rec.where = 'pen'; rec.cardId = null; } else usedCards.add(rec.cardId); } else rec.cardId = null;
    if (rec.where === 'follow' && ++n > CFG.pen.followMax) rec.where = 'pen';
    rec.active = false; out[key] = rec;
  }
  return out;
}
// Used by the tests after every random action, and by the in-game error report.
export function problems(s) {
  const bad = [], ids = s.out.map(e => e.id), cards = new Set();
  if (new Set(ids).size !== ids.length) bad.push('same creature is out twice');
  for (const e of s.out) { const r = s.owned[e.id]; if (!r) bad.push('out creature not owned: ' + e.id); else if (r.where !== e.place) bad.push(`${e.id} is shown as ${e.place} but saved as ${r.where}`);
    if (!Number.isFinite(e.x) || !Number.isFinite(e.z)) bad.push(e.id + ' has a broken position'); }
  for (const r of Object.values(s.owned)) {
    const shown = ids.includes(r.id);
    if (r.where === 'card') { if (!r.cardId) bad.push(r.id + ' is on a card with no ID'); if (cards.has(r.cardId)) bad.push('two creatures on card ' + r.cardId); cards.add(r.cardId); if (shown) bad.push(r.id + ' is on a card but also out'); }
    else { if (r.cardId) bad.push(r.id + ' is out but still holds card ' + r.cardId); if (r.where === 'follow' && !shown) bad.push(r.id + ' follows but is missing');
      if (r.where === 'pen' && !!r.active !== shown) bad.push(r.id + ' pen shown/resting mismatch'); }
  }
  if (countOut(s, 'pen') > CFG.pen.active) bad.push('too many walking in the pen'); if (countOut(s, 'follow') > CFG.pen.followMax) bad.push('too many followers');
  if (resting(s).length && countOut(s, 'pen') < CFG.pen.active) bad.push('creatures resting while there is room');
  if (s.selected && !s.owned[s.selected]) bad.push('selected creature does not exist');
  return bad;
}
const newId = s => { while (s.owned['k' + s.ownSeq]) s.ownSeq++; return 'k' + s.ownSeq; };
export const onCard = (s, cardId) => Object.values(s.owned).find(r => r.where === 'card' && r.cardId === cardId) || null;
export const count = (s, where) => Object.values(s.owned).filter(r => r.where === where).length;
export const countOut = (s, place) => s.out.filter(e => e.place === place).length;
export const resting = s => Object.values(s.owned).filter(r => r.where === 'pen' && !r.active);

function addOut(s, rec, place, at = null) {
  const a = s.r() * 6.283, rr = Math.sqrt(s.r()) * (CFG.pen.radius - 1.5);
  const e = { id: rec.id, place, family: rec.family, species: rec.species, hue: rec.hue, size: rec.size, personality: rec.personality,
    shiny: rec.shiny, name: rec.name, seed: rec.seed, dir: a, state: 'idle', timer: 0.5 + s.r() * 2, emote: null, emoteT: 0, hopT: 0, moving: false, other: null,
    x: at ? at.x : place === 'pen' ? Math.cos(a) * rr : s.player.x - Math.sin(s.player.dir) * 1.5, z: at ? at.z : place === 'pen' ? Math.sin(a) * rr : s.player.z - Math.cos(s.player.dir) * 1.5 };
  s.out.push(e); rec.where = place; rec.cardId = null; rec.active = place === 'pen';
  if (place === 'pen') while (countOut(s, 'pen') > CFG.pen.active) { // newest is always visible; the one out longest goes to rest in the hut
    const old = s.out.find(x => x.place === 'pen' && x !== e && x.id !== s.selected); if (!old) break; dropEntity(s, old); s.owned[old.id].active = false; }
  return e;
}
function dropEntity(s, e) { s.out.splice(s.out.indexOf(e), 1); for (const o of s.out) if (o.other === e) { o.other = null; o.state = 'idle'; o.timer = 0.5; } }
function putOnCard(s, rec, cardId) {
  const e = s.out.find(x => x.id === rec.id), wasPen = rec.where === 'pen'; if (e) dropEntity(s, e);
  rec.where = 'card'; rec.cardId = cardId; rec.active = false; if (s.selected === rec.id) s.selected = null;
  if (wasPen) { const r = resting(s)[0]; if (r && countOut(s, 'pen') < CFG.pen.active) addOut(s, r, 'pen'); }
}
// Touch the hut: creatures resting inside trade places with the ones that have been out longest.
export function rotatePen(s) {
  if (s.mode !== 'play') return 0; const rest = resting(s), n = Math.min(rest.length, CFG.pen.active); if (!n) { say(s, 'Nobody is resting in the hut.'); return 0; }
  for (let i = 0; i < n; i++) addOut(s, rest[i], 'pen', { x: CFG.pen.hut.x - 1.2, z: CFG.pen.hut.z + 1.2 });
  emit(s, 'rotate'); say(s, `${n} came out of the hut.`); return n;
}
function tickEmote(e, dt) { if (e.hopT > 0) e.hopT -= dt; if (e.emoteT > 0) { e.emoteT -= dt; if (e.emoteT <= 0 && e.state !== 'nap') e.emote = null; } }
const setEmote = (e, m, t = 1.6) => { e.emote = m; e.emoteT = t; };

export function setView(s, view) { if (s.mode !== 'play' || s.view === view) return; s.view = view; s.selected = null; emit(s, 'view', { view }); }

// The pen: nothing to manage, they just live. Bold ones start chases, curious ones visit, shy ones hang back.
function updatePen(s, dt) {
  const P = CFG.pen, pen = s.out.filter(e => e.place === 'pen');
  const go = (e, tx, tz, sp) => { const d = Math.hypot(tx - e.x, tz - e.z); if (d < 0.05) return d; e.dir = Math.atan2(tx - e.x, tz - e.z);
    const st = Math.min(d, sp * dt); e.x += Math.sin(e.dir) * st; e.z += Math.cos(e.dir) * st; e.moving = true; return d; };
  const roam = e => { const a = s.r() * 6.283, rr = Math.sqrt(s.r()) * (P.radius - 1); e.tx = Math.cos(a) * rr; e.tz = Math.sin(a) * rr; e.state = 'walk'; e.timer = 5; e.other = null; };
  for (const e of pen) {
    tickEmote(e, dt); e.timer -= dt; e.moving = false;
    const o = e.other;
    if (e.state === 'idle') {
      if (e.timer <= 0) {
        const r = s.r(), others = pen.filter(x => x !== e && x.state !== 'nap');
        const social = { bold: 0.5, curious: 0.45, shy: 0.15 }[e.personality] * Math.min(1, 4 / (others.length || 1)); // big groups spread out instead of clumping
        if (r < 0.1) { e.state = 'nap'; e.timer = 4 + s.r() * 4; e.emote = 'z'; e.emoteT = 99; }
        else if (others.length && r < 0.1 + social) { e.other = others[Math.floor(s.r() * others.length)]; e.state = e.personality === 'bold' ? 'chase' : 'visit'; e.timer = 5; }
        else { roam(e); }
      }
    } else if (e.state === 'walk') { if (go(e, e.tx, e.tz, P.walkSpeed) < 0.15 || e.timer <= 0) { e.state = 'idle'; e.timer = 1 + s.r() * 2.5; }
    } else if (e.state === 'visit') {
      if (!o || e.timer <= 0) { e.state = 'idle'; e.timer = 1; e.other = null; }
      else if (go(e, o.x, o.z, P.walkSpeed * 1.4) < 1.3) { setEmote(e, 'heart'); if (o.state !== 'nap') setEmote(o, 'heart'); e.hopT = 0.5; emit(s, 'greet', { x: (e.x + o.x) / 2, z: (e.z + o.z) / 2 });
        roam(e); e.timer = 6; }
    } else if (e.state === 'chase') {
      if (!o || e.timer <= 0) { e.state = 'idle'; e.timer = 1.5; e.other = null; }
      else { const d = go(e, o.x, o.z, P.chaseSpeed);
        if (d < 3.2 && o.state !== 'run' && o.state !== 'nap') { o.state = 'run'; o.other = e; o.timer = 2.2; setEmote(o, 'bang', 0.9); }
        if (d < 1.0) { setEmote(e, 'note'); setEmote(o, 'note'); e.hopT = o.hopT = 0.5; emit(s, 'tag', { x: o.x, z: o.z }); roam(e);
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
  for (const e of pen) { const rc = Math.hypot(e.x, e.z), max = P.radius - 0.6; if (rc > max) { e.x *= max / rc; e.z *= max / rc; } }
}

// Touching a creature pets it and picks it as the one your next empty card will carry.
export function pet(s, id) {
  const e = s.out.find(x => x.id === id); if (!e || s.mode !== 'play') return false;
  if (e.state === 'nap') { e.state = 'idle'; e.timer = 1.5; }
  setEmote(e, 'heart', 1.4); e.hopT = 0.6; s.selected = id; s.selT = CFG.pen.selectTime; emit(s, 'pet', { x: e.x, z: e.z, size: e.size }); return true;
}

// A card was tapped. The card gives us only its ID; everything else lives in the game.
export function tapCard(s, cardId) {
  cardId = String(cardId || '').trim();
  if (!cardId || s.mode !== 'play') return { result: 'bad' };
  const rec = onCard(s, cardId), place = s.view === 'pen' ? 'pen' : 'follow';
  const selRec = s.selected && s.owned[s.selected]?.where === place ? s.owned[s.selected] : null;
  const pop = (type, e, hue) => emit(s, type, { cardId, x: e.x, z: e.z, hue, name: e.name, species: e.species, size: e.size });
  const pickUp = r => { const e = s.out.find(x => x.id === r.id); pop('cardIn', e, r.hue); putOnCard(s, r, cardId); };
  if (s.view === 'pen') {
    if (rec && selRec) { const e = s.out.find(x => x.id === selRec.id), at = { x: e.x, z: e.z }; pop('cardIn', e, selRec.hue);
      addOut(s, rec, 'pen', at); putOnCard(s, selRec, cardId); say(s, `Swapped: ${rec.name} is in the pen, ${selRec.name} is on the card.`); return { result: 'swap', record: selRec }; }
    if (rec) { const n = addOut(s, rec, 'pen'); pop('cardOut', n, rec.hue); say(s, `${rec.name} the ${rec.species} hops into the pen. This card is empty now.`); return { result: 'pen', record: rec }; }
    if (selRec) { pickUp(selRec); say(s, `${selRec.name} is on this card now.`); return { result: 'in', record: selRec }; }
    say(s, count(s, 'pen') ? 'Empty card. Touch a creature first, then tap the card to pick it up.' : 'Empty card. Catch a creature out in the wild first.'); emit(s, 'cardBlank', { cardId }); return { result: 'blank' };
  }
  if (rec) {
    if (countOut(s, 'follow') >= CFG.pen.followMax) { say(s, `Only ${CFG.pen.followMax} can follow you at once.`); emit(s, 'deny'); return { result: 'full', record: rec }; }
    const n = addOut(s, rec, 'follow'); pop('cardOut', n, rec.hue); say(s, `${rec.name} the ${rec.species} comes out to follow you. This card is empty now.`); return { result: 'follow', record: rec };
  }
  const c = nearestReady(s);
  if (c) {
    const id = newId(s), record = { id, cardId, seed: c.seed, family: c.family, species: c.species, hue: c.hue, size: c.size,
      personality: c.personality, shiny: c.shiny, name: c.name, level: 1, caughtAt: Date.now(), where: 'card', active: false };
    s.owned[id] = record; s.creatures.splice(s.creatures.indexOf(c), 1);
    say(s, `Caught ${c.name} the ${c.species}! Tap the card again to bring it out.`); emit(s, 'caught', { cardId, x: c.x, z: c.z, hue: c.hue, size: c.size, name: c.name, species: c.species, shiny: c.shiny });
    return { result: 'caught', record };
  }
  const back = selRec || s.owned[s.out.find(e => e.place === 'follow')?.id];
  if (back) { pickUp(back); say(s, `${back.name} is on this card now.`); return { result: 'in', record: back }; }
  say(s, 'Empty card. Earn a creature\'s trust first, then tap.'); emit(s, 'cardBlank', { cardId }); return { result: 'blank' };
}

// ---------- backup codes: the whole save as text Hunter can keep anywhere ----------
const hash = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
export function exportCode(s) { const body = btoa(unescape(encodeURIComponent(JSON.stringify(saveData(s))))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); return `CARDLINGS1.${body}.${hash(body)}`; }
export function importCode(text) {
  const m = String(text || '').replace(/\s+/g, '').match(/CARDLINGS1\.([A-Za-z0-9_-]+)\.([a-z0-9]+)/);
  if (!m) return { ok: false, error: 'That is not a Cardlings backup code.' };
  if (hash(m[1]) !== m[2]) return { ok: false, error: 'That code is damaged or cut short. Copy the whole thing again.' };
  try { const data = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')))));
    const n = Object.keys(repair(data.owned && typeof data.owned === 'object' ? data.owned : {})).length;
    return { ok: true, data, creatures: n, berries: data.berries ?? 0 }; }
  catch { return { ok: false, error: 'That code could not be read.' }; }
}

export function saveData(s) { return { v: 2, berries: s.berries, owned: s.owned }; }

export function toText(s) {
  return JSON.stringify({
    mode: s.mode, view: s.view, t: +s.t.toFixed(2), berries: s.berries, following: countOut(s, 'follow'), inPen: count(s, 'pen'), penShown: countOut(s, 'pen'), selected: s.selected,
    player: { x: +s.player.x.toFixed(1), z: +s.player.z.toFixed(1) },
    wild: s.creatures.length, ready: s.creatures.filter(c => c.trust >= 1).length,
    cards: count(s, 'card'), owned: Object.keys(s.owned).length, drops: s.drops.length, toast: s.toast,
  });
}
