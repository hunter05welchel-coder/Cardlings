// npm run check — build, rule tests, browser scenarios on 3 screen sizes. Exits non-zero on any failure.
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import * as SIM from '../src/sim/sim.js';
import { CFG } from '../src/config.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fails = 0;
const test = (name, fn) => { try { fn(); console.log('  ok  ' + name); } catch (e) { fails++; console.log('  FAIL ' + name + '\n       ' + e.message); } };
const run = (s, secs, input = { mx: 0, mz: 0 }) => { for (let i = 0; i < secs * 60; i++) SIM.update(s, 1 / 60, { ...input }); };
const lone = (s, over) => { const c = s.creatures[0]; s.creatures.length = 1; s.trees.length = 0; s.bushes.length = 0; Object.assign(c, { x: 4, z: 0, trust: 0, state: 'wander', timer: 99, moving: false }, over); s.player.x = 0; s.player.z = 0; return c; };

console.log('Rule tests');
const grant = (s, n) => { for (let i = 0; i < n; i++) { const t = SIM.makeTraits(500 + i * 91), id = 'g' + i; s.owned[id] = { ...t, id, cardId: 'G' + i, level: 1, caughtAt: i, where: 'card', active: false }; } };
const tap = (s, id) => SIM.tapCard(s, id).result;
test('a seed always makes the same creature', () => assert.deepEqual(SIM.makeTraits(777), SIM.makeTraits(777)));
test('different seeds give different creatures', () => { const set = new Set(); for (let i = 1; i < 60; i++) { const t = SIM.makeTraits(i * 7919); set.add(t.species + t.hue.toFixed(3) + t.size + t.name); } assert.ok(set.size > 55); });
test('full chain: berry -> walks over -> eats -> trust -> ready -> card catch -> card holds it', () => {
  const s = SIM.newGame(42); const c = lone(s, { personality: 'bold' }); s.berries = 5; const ev = [];
  const drain = () => { ev.push(...s.events.map(e => e.type)); s.events.length = 0; };
  assert.equal(tap(s, 'CARD-A'), 'blank', 'no trust yet, card stays empty');
  assert.equal(SIM.throwBerry(s), true); assert.equal(s.drops.length, 1); assert.equal(s.berries, 4);
  run(s, 0.2); assert.equal(c.state, 'toBerry'); run(s, 3); drain();
  assert.ok(ev.includes('eatStart') && ev.includes('ate'), 'ate the berry'); assert.ok(c.trust > 0.5 && c.trust < 1);
  SIM.throwBerry(s); run(s, 4); drain(); assert.equal(c.trust, 1); assert.ok(ev.includes('ready'));
  assert.equal(tap(s, 'CARD-A'), 'caught'); assert.equal(s.creatures.length, 0);
  const rec = SIM.onCard(s, 'CARD-A'); assert.equal(rec.seed, c.seed); assert.equal(rec.name, c.name); assert.equal(Object.keys(s.owned).length, 1);
});
test('running near a shy creature scares it and costs trust', () => {
  const s = SIM.newGame(3); const c = lone(s, { personality: 'shy', trust: 0.5, x: 5 });
  run(s, 0.3, { mx: 1, mz: 0 }); assert.equal(c.state, 'flee'); assert.ok(c.trust < 0.5); const d0 = c.x - s.player.x; run(s, 1, { mx: 0, mz: 0 }); assert.ok(c.x - s.player.x > d0);
});
test('creeping near a shy creature does not scare it', () => { const s = SIM.newGame(3); const c = lone(s, { personality: 'shy', x: 5 }); run(s, 1.5, { mx: 0.4, mz: 0 }); assert.notEqual(c.state, 'flee'); });
test('bold creatures are never scared', () => { const s = SIM.newGame(3); const c = lone(s, { personality: 'bold', x: 3 }); run(s, 0.3, { mx: 1, mz: 0 }); assert.notEqual(c.state, 'flee'); });
test('walking into a bush picks berries and it regrows', () => {
  const s = SIM.newGame(5); s.creatures.length = 0; s.berries = 0; const b = s.bushes[0]; s.player.x = b.x; s.player.z = b.z; run(s, 0.1);
  assert.equal(s.berries, CFG.berry.perBush); assert.equal(b.berries, 0); s.player.x += 20; run(s, CFG.berry.regrow + 1); assert.equal(b.berries, CFG.berry.perBush);
});
test('no berries means no throw', () => { const s = SIM.newGame(5); s.berries = 0; assert.equal(SIM.throwBerry(s), false); assert.equal(s.drops.length, 0); });
test('player cannot leave the world or walk through trees', () => { const s = SIM.newGame(11); s.creatures.length = 0; run(s, 20, { mx: 1, mz: 0 }); assert.ok(s.player.x <= CFG.world.size / 2 - 1 + 1e-6);
  for (const t of s.trees) assert.ok(Math.hypot(s.player.x - t.x, s.player.z - t.z) >= CFG.player.radius + t.r * 0.55 - 1e-6); });
test('follower: full card tap -> follows and keeps up; its card is now empty; any empty card picks it back up', () => {
  const s = SIM.newGame(21); s.creatures.length = 0; s.trees.length = 0; grant(s, 1);
  assert.equal(tap(s, 'G0'), 'follow'); assert.equal(s.owned.g0.where, 'follow'); assert.equal(s.owned.g0.cardId, null); assert.equal(SIM.onCard(s, 'G0'), null, 'card is empty');
  run(s, 5, { mx: 1, mz: 0 }); const e = s.out[0]; assert.ok(s.player.x > 20); assert.ok(Math.hypot(e.x - s.player.x, e.z - s.player.z) < 3.2, 'follower kept up');
  assert.equal(tap(s, 'OTHER'), 'in', 'a different empty card carries it'); assert.equal(s.out.length, 0); assert.equal(SIM.onCard(s, 'OTHER').id, 'g0');
});
test('the emptied card can catch another creature while the first one follows', () => {
  const s = SIM.newGame(31); grant(s, 1); tap(s, 'G0'); lone(s, { trust: 1, x: 2 });
  assert.equal(tap(s, 'G0'), 'caught', 'catching beats picking the follower up'); assert.equal(Object.keys(s.owned).length, 2); assert.equal(SIM.countOut(s, 'follow'), 1);
  assert.notEqual(SIM.onCard(s, 'G0').id, 'g0'); assert.equal(tap(s, 'G0'), 'full' === 'x' ? '' : 'follow', 'full card releases the new one too');
});
test('a touched follower is the one an empty card picks up', () => { const s = SIM.newGame(32); grant(s, 3); for (let i = 0; i < 3; i++) tap(s, 'G' + i);
  assert.equal(tap(s, 'G9'), 'full' === 'x' ? '' : 'in'); assert.equal(SIM.onCard(s, 'G9').id, 'g0', 'front of the line by default'); SIM.pet(s, 'g2'); assert.equal(tap(s, 'E2'), 'in'); assert.equal(SIM.onCard(s, 'E2').id, 'g2'); });
test('only 3 can follow at once', () => { const s = SIM.newGame(22); grant(s, 4); for (let i = 0; i < 3; i++) assert.equal(tap(s, 'G' + i), 'follow'); assert.equal(tap(s, 'G3'), 'full'); assert.equal(s.owned.g3.where, 'card'); });
test('pen: full card drops its creature in and is empty; empty card needs a touch first; touched + empty card takes it out', () => {
  const s = SIM.newGame(23); grant(s, 2); SIM.setView(s, 'pen');
  assert.equal(tap(s, 'G0'), 'pen'); assert.equal(SIM.onCard(s, 'G0'), null); assert.equal(s.owned.g0.where, 'pen');
  assert.equal(tap(s, 'G0'), 'blank', 'empty card with nothing touched does nothing'); assert.equal(s.owned.g0.where, 'pen');
  SIM.pet(s, 'g0'); assert.equal(s.selected, 'g0'); assert.equal(tap(s, 'ANY'), 'in'); assert.equal(SIM.onCard(s, 'ANY').id, 'g0'); assert.equal(SIM.countOut(s, 'pen'), 0); assert.equal(s.selected, null);
});
test('pen swap: touched creature + full card trade places', () => { const s = SIM.newGame(33); grant(s, 2); SIM.setView(s, 'pen'); tap(s, 'G0'); SIM.pet(s, 'g0'); const at = { x: s.out[0].x, z: s.out[0].z };
  assert.equal(tap(s, 'G1'), 'swap'); assert.equal(SIM.onCard(s, 'G1').id, 'g0'); assert.equal(s.owned.g1.where, 'pen'); assert.equal(s.out.length, 1); assert.equal(s.out[0].id, 'g1'); assert.deepEqual({ x: s.out[0].x, z: s.out[0].z }, at); });
test('selection wears off, and a pen pick does not carry into the wild', () => { const s = SIM.newGame(34); grant(s, 1); SIM.setView(s, 'pen'); tap(s, 'G0'); SIM.pet(s, 'g0'); run(s, CFG.pen.selectTime + 0.5); assert.equal(s.selected, null);
  SIM.pet(s, 'g0'); SIM.setView(s, 'world'); assert.equal(tap(s, 'E'), 'blank'); assert.equal(s.owned.g0.where, 'pen'); });
test('pen has no limit: 20 creatures all live there, 14 walk around, the rest wait in the hut and rotate out', () => {
  const s = SIM.newGame(35); grant(s, 20); SIM.setView(s, 'pen'); for (let i = 0; i < 20; i++) assert.equal(tap(s, 'G' + i), 'pen');
  assert.equal(SIM.count(s, 'pen'), 20); assert.equal(SIM.countOut(s, 'pen'), CFG.pen.active); assert.equal(SIM.resting(s).length, 6); assert.ok(s.out.some(e => e.id === 'g19'), 'newest is visible');
  const hidden = SIM.resting(s).map(r => r.id); assert.equal(SIM.rotatePen(s), 6); assert.equal(SIM.countOut(s, 'pen'), CFG.pen.active); for (const id of hidden) assert.ok(s.out.some(e => e.id === id), id + ' came out');
  assert.equal(new Set(s.out.map(e => e.id)).size, s.out.length, 'no duplicates'); SIM.pet(s, s.out[0].id); tap(s, 'E'); assert.equal(SIM.countOut(s, 'pen'), CFG.pen.active, 'a rester fills the gap'); assert.equal(SIM.count(s, 'pen'), 19);
});
test('pen life: 14 creatures for 3 minutes stay inside, never break, and actually interact', () => {
  const s = SIM.newGame(24); grant(s, 14); SIM.setView(s, 'pen'); for (let i = 0; i < 14; i++) tap(s, 'G' + i); const seen = new Set(), states = new Set();
  for (let i = 0; i < 180 * 60; i++) { SIM.update(s, 1 / 60, { mx: 0, mz: 0 }); for (const e of s.events) seen.add(e.type); s.events.length = 0;
    for (const e of s.out) { states.add(e.state); if (!(Math.hypot(e.x, e.z) <= CFG.pen.radius)) throw new Error('left the pen or NaN: ' + e.x + ',' + e.z); } }
  assert.ok(seen.has('greet'), 'a visit happened'); assert.ok(states.has('nap') && states.has('walk'), 'napped and walked'); assert.ok(seen.has('tag') || states.has('chase'), 'a chase happened');
});
test('the wild is frozen while you are in the pen', () => { const s = SIM.newGame(25); const before = JSON.stringify(s.creatures.map(c => [c.x, c.z, c.trust])); SIM.setView(s, 'pen'); run(s, 20); assert.equal(JSON.stringify(s.creatures.map(c => [c.x, c.z, c.trust])), before); });
test('petting wakes a napper and shows a heart', () => { const s = SIM.newGame(26); grant(s, 1); SIM.setView(s, 'pen'); tap(s, 'G0'); const e = s.out[0]; e.state = 'nap'; e.timer = 9; e.emote = 'z';
  assert.equal(SIM.pet(s, 'g0'), true); assert.equal(e.state, 'idle'); assert.equal(e.emote, 'heart'); run(s, 2); assert.equal(e.emote, null); });
test('save remembers cards, followers and the pen (and old saves still load)', () => { const s = SIM.newGame(27); grant(s, 3); tap(s, 'G0'); SIM.setView(s, 'pen'); tap(s, 'G1'); s.berries = 7;
  const s2 = SIM.newGame(28, JSON.parse(JSON.stringify(SIM.saveData(s)))); assert.equal(s2.berries, 7); assert.equal(SIM.countOut(s2, 'follow'), 1); assert.equal(SIM.countOut(s2, 'pen'), 1); assert.equal(SIM.onCard(s2, 'G2').id, 'g2');
  const old = { v: 1, berries: 2, cards: { A: { ...SIM.makeTraits(5), cardId: 'A', where: 'card', caughtAt: 1 }, B: { ...SIM.makeTraits(6), cardId: 'B', where: 'pen', caughtAt: 2 } } };
  const s3 = SIM.newGame(29, old); assert.equal(Object.keys(s3.owned).length, 2); assert.ok(SIM.onCard(s3, 'A')); assert.equal(SIM.onCard(s3, 'B'), null); assert.equal(SIM.count(s3, 'pen'), 1); });

test('every old save file still loads with no creature lost (one fixture per save version, never deleted)', () => {
  const dir = path.join(root, 'tools/fixtures'), files = readdirSync(dir).filter(f => f.endsWith('.json')); assert.ok(files.length >= 2);
  for (const f of files) { const data = JSON.parse(readFileSync(path.join(dir, f))), want = Object.keys(data.owned || data.cards).length;
    const s = SIM.newGame(1, data); assert.equal(Object.keys(s.owned).length, want, f + ' lost a creature'); assert.deepEqual(SIM.problems(s), [], f); assert.equal(s.berries, data.berries);
    const again = SIM.newGame(2, JSON.parse(JSON.stringify(SIM.saveData(s)))); assert.equal(Object.keys(again.owned).length, want); assert.deepEqual(SIM.problems(again), []); }
});
test('damaged saves are repaired, not wiped: junk fields fixed, two creatures on one card both survive', () => {
  const t = SIM.makeTraits(9), bad = { v: 2, berries: 3, owned: { a: { ...t, id: 'a', where: 'card', cardId: 'X' }, b: { ...SIM.makeTraits(8), id: 'zzz', where: 'card', cardId: 'X' },
    c: { seed: 44, where: 'moon', hue: 'red', personality: 'angry', family: 'robot' }, d: null, e: { name: 'no seed' }, f: { ...t, where: 'card' },
    g: { ...t, where: 'follow' }, h: { ...t, where: 'follow' }, i: { ...t, where: 'follow' }, j: { ...t, where: 'follow', cardId: 'Q' } } };
  const s = SIM.newGame(1, bad); assert.deepEqual(Object.keys(s.owned).sort(), ['a', 'b', 'c', 'f', 'g', 'h', 'i', 'j']); assert.deepEqual(SIM.problems(s), []);
  assert.equal(SIM.onCard(s, 'X').id, 'a'); assert.equal(s.owned.b.where, 'pen'); assert.equal(s.owned.c.where, 'pen'); assert.ok(Number.isFinite(s.owned.c.hue)); assert.equal(SIM.countOut(s, 'follow'), 3);
  for (const junk of [null, 5, 'x', [], { owned: 7 }, { cards: null }]) assert.deepEqual(SIM.problems(SIM.newGame(1, junk)), []);
});
test('backup code: copy out, paste in, nothing lost; damaged or wrong codes are refused', () => {
  const s = SIM.newGame(41); grant(s, 6); tap(s, 'G0'); SIM.setView(s, 'pen'); tap(s, 'G1'); s.berries = 9; s.owned.g2.name = 'Zoë ★';
  const code = SIM.exportCode(s); assert.match(code, /^CARDLINGS1\.[A-Za-z0-9_-]+\.[a-z0-9]+$/);
  const r = SIM.importCode('  ' + code.slice(0, 30) + '\n' + code.slice(30) + '  '); assert.equal(r.ok, true); assert.equal(r.creatures, 6); assert.equal(r.berries, 9);
  const s2 = SIM.newGame(42, r.data); assert.equal(Object.keys(s2.owned).length, 6); assert.equal(s2.owned.g2.name, 'Zoë ★'); assert.equal(SIM.onCard(s2, 'G3').id, 'g3'); assert.equal(SIM.count(s2, 'pen'), 1); assert.deepEqual(SIM.problems(s2), []);
  assert.equal(SIM.importCode(code.slice(0, -8)).ok, false); assert.equal(SIM.importCode(code.replace(/\.(.)/, (m, c) => '.' + (c === 'A' ? 'B' : 'A'))).ok, false);
  for (const junk of ['', 'hello', 'CARDLINGS1..', null, 'CARDLINGS1.e30.' ]) assert.equal(SIM.importCode(junk).ok, false, String(junk));
});
test('effects get told where things happen (every visible event carries a position)', () => {
  const s = SIM.newGame(43); const c = lone(s, { personality: 'shy', trust: 0.9, x: 3 }); s.berries = 3; const seen = {};
  const drain = () => { for (const e of s.events) seen[e.type] = e; s.events.length = 0; };
  SIM.throwBerry(s); run(s, 4); drain(); SIM.tapCard(s, 'A'); drain(); SIM.tapCard(s, 'A'); drain(); SIM.pet(s, s.out[0].id); drain(); SIM.tapCard(s, 'B'); drain();
  for (const t of ['eatStart', 'ate', 'ready', 'caught', 'cardOut', 'pet', 'cardIn']) { assert.ok(seen[t], t + ' fired'); assert.ok(Number.isFinite(seen[t].x) && Number.isFinite(seen[t].z), t + ' has a position'); }
  assert.equal(seen.caught.name, c.name); assert.ok(seen.cardOut.name && seen.cardIn.name);
});
test('chaos: 5 x 20,000 random taps, touches, screen switches, catches and save/loads never break a rule or lose a creature', () => {
  for (let seed = 1; seed <= 5; seed++) { let s = SIM.newGame(seed); const r = SIM.rng(seed * 99), cards = Array.from({ length: 9 }, (_, i) => 'C' + i); let owned = 0;
    for (let i = 0; i < 20000; i++) { const k = r();
      if (k < 0.34) SIM.tapCard(s, cards[Math.floor(r() * cards.length)]);
      else if (k < 0.46) { const e = s.out[Math.floor(r() * s.out.length)]; if (e) SIM.pet(s, e.id); }
      else if (k < 0.54) SIM.setView(s, s.view === 'pen' ? 'world' : 'pen');
      else if (k < 0.58) SIM.rotatePen(s);
      else if (k < 0.70 && s.creatures.length) { const c = s.creatures[0]; c.trust = 1; c.x = s.player.x + 1; c.z = s.player.z; }
      else if (k < 0.72) s = SIM.newGame(seed + i, JSON.parse(JSON.stringify(SIM.saveData(s))));
      else if (k < 0.75) SIM.throwBerry(s);
      else for (let j = 0; j < 20; j++) SIM.update(s, 1 / 60, { mx: r() * 2 - 1, mz: r() * 2 - 1 });
      s.events.length = 0; const bad = SIM.problems(s); if (bad.length) throw new Error(`seed ${seed} step ${i}: ${bad[0]}`);
      const n = Object.keys(s.owned).length; if (n < owned) throw new Error(`seed ${seed} step ${i}: a creature vanished`); owned = n; }
    assert.ok(owned > 15, 'chaos actually caught creatures: ' + owned); }
});

console.log('Build'); execSync('npx vite build', { cwd: root, stdio: 'pipe' });

{ const kb = statSync(path.join(root, 'dist/index.html')).size / 1024; test(`game file is ${kb.toFixed(0)} KB (limit 8000 so it stays quick to load on the phone)`, () => assert.ok(kb < 8000)); }
console.log('Browser scenarios');
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const url = pathToFileURL(path.join(root, 'dist/index.html')).href;
for (const vp of [{ n: 'chromebook', w: 1366, h: 768 }, { n: 'phone-app', w: 590, h: 262, t: true }, { n: 'phone-portrait', w: 412, h: 915, t: true }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, hasTouch: !!vp.t, isMobile: !!vp.t });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const txt = async () => JSON.parse(await page.evaluate(() => render_game_to_text()));
  const frames = n => page.evaluate(k => { for (let i = 0; i < k; i++) advanceTime(16.7); }, n); // draw every frame so effects really animate
  const press = async sel => vp.t ? page.locator(sel).tap({ force: true }) : page.locator(sel).click({ force: true });
  try {
    await page.goto(url + '?test'); await page.evaluate(() => advanceTime(100));
    await page.screenshot({ path: `${root}/shots/${vp.n}-1-start.png` });
    const fits = await page.evaluate(() => { const r = document.getElementById('btnPlay').getBoundingClientRect(); return r.bottom <= innerHeight && r.top >= 0; });
    assert.ok(fits, 'Play button is on screen');
    assert.match(await page.locator('#ver').textContent(), /^v\d+\.\d+\.\d+$/, 'version number shows'); assert.equal(await page.locator('#err').isVisible(), false);
    await press('#btnPlay'); await page.evaluate(() => { __test.newGame(42); });
    // move with real input: keyboard, then a drag
    const a = await txt(); await page.keyboard.down('ArrowRight'); await page.evaluate(() => advanceTime(500)); await page.keyboard.up('ArrowRight');
    const b = await txt(); assert.ok(b.player.x > a.player.x + 2, 'arrow key moves the player');
    await page.mouse.move(120, vp.h / 2); await page.mouse.down(); await page.mouse.move(120, vp.h / 2 - 60, { steps: 3 });
    await page.evaluate(() => advanceTime(400)); const c = await txt(); await page.mouse.up(); assert.ok(c.player.z < b.player.z - 1, 'dragging up moves the player up');
    // bring a bold creature close, then feed it with the real button until it trusts
    await page.evaluate(() => { const s = __test.state, k = __test.nearest(); k.personality = 'bold'; k.x = s.player.x + 2.5; k.z = s.player.z - 2.5; k.trust = 0; k.state = 'wander'; k.timer = 99; k.moving = false; s.berries = 4; });
    await press('#btnCard'); await page.evaluate(() => advanceTime(50)); assert.equal((await txt()).cards, 0, 'card does nothing before trust');
    await press('#btnBerry'); await page.evaluate(() => advanceTime(300)); const d = await txt(); assert.equal(d.drops, 1); assert.equal(d.berries, 3);
    await frames(100); await page.screenshot({ path: `${root}/shots/${vp.n}-2-feeding.png` }); assert.ok(await page.evaluate(() => __test.fx()) > 0, 'eating throws crumbs');
    await page.evaluate(() => advanceTime(1500)); await press('#btnBerry'); await page.evaluate(() => advanceTime(3300)); await frames(12);
    const e = await txt(); assert.equal(e.ready, 1, 'creature is ready after two berries'); assert.ok(/Tap a card/.test(e.toast || ''), 'ready message shows');
    await page.evaluate(() => advanceTime(600)); await page.screenshot({ path: `${root}/shots/${vp.n}-3-ready.png` });
    const wild = e.wild; await press('#btnCard'); await frames(14);
    assert.ok(await page.evaluate(() => __test.fx()) > 20, 'catch throws confetti'); assert.match(await page.locator('#cardPop').textContent(), /CAUGHT/, 'card pop-up names the catch');
    const f = await txt(); assert.equal(f.owned, 1, 'card caught it'); assert.equal(f.wild, wild - 1); assert.ok(/Caught/.test(f.toast || ''));
    await page.screenshot({ path: `${root}/shots/${vp.n}-4-caught.png` });
    await press('#btnCol'); await page.evaluate(() => advanceTime(50));
    assert.equal(await page.locator('#colList .row').count(), 1, 'collection lists the creature'); await page.screenshot({ path: `${root}/shots/${vp.n}-5-cards.png` });
    // bring it out with a (pretend) tap of its card: it follows
    await page.locator('#colList .tapbtn').first().click({ force: true }); await page.evaluate(() => advanceTime(300));
    let g = await txt(); assert.equal(g.following, 1, 'tapping the held card brings it out'); assert.equal(g.mode, 'play');
    await page.keyboard.down('ArrowRight'); await page.evaluate(() => advanceTime(900)); await page.keyboard.up('ArrowRight'); await page.evaluate(() => advanceTime(300));
    await page.screenshot({ path: `${root}/shots/${vp.n}-6-follower.png` });
    // the pen screen
    await press('#btnPen'); await page.evaluate(() => advanceTime(50)); g = await txt(); assert.equal(g.view, 'pen');
    assert.equal(await page.locator('#btnBerry').isVisible(), false, 'berry button hidden in pen');
    await press('#btnPen'); await page.evaluate(() => advanceTime(50)); // back to the wild: an empty (pretend) card picks the follower up
    await press('#btnCard'); await page.evaluate(() => advanceTime(100)); g = await txt(); assert.equal(g.following, 0, 'empty card picked the follower up'); assert.equal(g.cards, 1);
    await press('#btnPen'); await page.evaluate(() => advanceTime(50));
    await press('#btnCol'); await page.locator('#colList .tapbtn').first().click({ force: true }); await page.evaluate(() => advanceTime(100));
    g = await txt(); assert.equal(g.inPen, 1, 'full card dropped its creature into the pen'); assert.equal(g.cards, 0, 'that card is empty now');
    await page.evaluate(() => { __test.grant(16); for (let i = 0; i < 16; i++) __test.tapCard('grant-' + i); });
    await page.evaluate(() => advanceTime(9000)); g = await txt(); assert.equal(g.inPen, 17); assert.equal(g.penShown, 14); assert.equal(g.following, 0);
    // touch one on screen: pets + selects it
    const spot = await page.evaluate(() => { const s = __test.state, e = s.out[s.out.length - 1]; e.state = 'nap'; e.timer = 30; e.emote = 'z'; advanceTime(16);
      for (let y = 40; y < innerHeight - 20; y += 4) for (let x = 10; x < innerWidth - 10; x += 4) if (__test.pick(x, y) === e.id && document.elementFromPoint(x, y)?.id === 'c') return { x, y, id: e.id }; return null; });
    assert.ok(spot, 'found the creature on screen'); await page.screenshot({ path: `${root}/shots/${vp.n}-7-pen.png` });
    if (vp.t) await page.touchscreen.tap(spot.x, spot.y); else await page.mouse.click(spot.x, spot.y);
    await page.evaluate(() => advanceTime(100));
    const petted = await page.evaluate(id => { const e = __test.state.out.find(x => x.id === id); return { st: e.state, em: e.emote, sel: __test.state.selected }; }, spot.id);
    assert.equal(petted.em, 'heart', 'touching a creature pets it'); assert.notEqual(petted.st, 'nap'); assert.equal(petted.sel, spot.id, 'and selects it');
    await page.screenshot({ path: `${root}/shots/${vp.n}-8-pet.png` });
    await press('#btnCard'); await page.evaluate(() => advanceTime(100)); g = await txt(); assert.equal(g.inPen, 16, 'empty card took the touched creature out'); assert.equal(g.cards, 1); assert.equal(g.penShown, 14);
    // the hut rotates resting creatures out
    const hut = await page.evaluate(() => { for (let y = 40; y < innerHeight - 20; y += 4) for (let x = 10; x < innerWidth - 10; x += 4) if (__test.pick(x, y) === 'hut' && document.elementFromPoint(x, y)?.id === 'c') return { x, y }; return null; });
    assert.ok(hut, 'hut can be touched'); const before = await page.evaluate(() => __test.state.out.map(e => e.id).join());
    if (vp.t) await page.touchscreen.tap(hut.x, hut.y); else await page.mouse.click(hut.x, hut.y);
    await page.evaluate(() => advanceTime(100)); assert.notEqual(await page.evaluate(() => __test.state.out.map(e => e.id).join()), before, 'hut swapped who is out');
    assert.deepEqual(await page.evaluate(() => __test.problems()), [], 'no broken rules after the whole run');
    await press('#btnPen'); await page.evaluate(() => advanceTime(50)); g = await txt(); assert.equal(g.view, 'world'); assert.equal(await page.locator('#btnBerry').isVisible(), true);
    // settings: effects toggle, backup code out, restore in
    await press('#btnSet'); assert.equal((await txt()).mode, 'paused'); await page.screenshot({ path: `${root}/shots/${vp.n}-9-settings.png` });
    await press('#btnFx'); assert.equal(await page.evaluate(() => __test.settings.fx), 'reduced'); await press('#btnFx'); assert.equal(await page.evaluate(() => __test.settings.fx), 'full');
    await press('#btnBkCopy'); const code = await page.locator('#bkOut').inputValue(); assert.match(code, /^CARDLINGS1\./, 'backup code shown');
    const had = (await txt()).owned; await page.evaluate(() => { const s = __test.state; for (const k of Object.keys(s.owned).slice(3)) delete s.owned[k]; s.out = s.out.filter(e => s.owned[e.id]); });
    await page.locator('#bkIn').fill('not a code'); await press('#btnBkRestore'); assert.match(await page.locator('#bkMsg').textContent(), /not a Cardlings/);
    await page.locator('#bkIn').fill(code); await press('#btnBkRestore'); assert.match(await page.locator('#bkMsg').textContent(), /replace/); assert.equal((await txt()).owned, 3, 'nothing replaced before confirming');
    await press('#btnBkRestore'); assert.equal((await txt()).owned, had, 'restore brought every creature back'); assert.deepEqual(await page.evaluate(() => __test.problems()), []);
    await press('#btnSetClose'); assert.equal((await txt()).mode, 'play');
    if (errors.length) throw new Error('console: ' + errors.join(' | '));
    console.log('  ok  ' + vp.n);
  } catch (err) { fails++; console.log('  FAIL ' + vp.n + '\n       ' + err.message.split('\n')[0]); await page.screenshot({ path: `${root}/shots/${vp.n}-FAIL.png` }).catch(() => {}); }
  await ctx.close();
}
// frame time sample (software rendering here, so this is a floor check, not real phone speed)
{ const ctx = await browser.newContext({ viewport: { width: 412, height: 915 } }); const page = await ctx.newPage(); await page.goto(url); await page.locator('#btnPlay').click();
  const r = await page.evaluate(() => new Promise(res => { const ts = []; let l = performance.now(); const f = n => { ts.push(n - l); l = n; ts.length < 180 ? requestAnimationFrame(f) : res(ts); }; requestAnimationFrame(f); }));
  r.sort((x, y) => x - y); console.log(`  frame time (software GPU): avg ${(r.reduce((x, y) => x + y) / r.length).toFixed(1)} ms, p95 ${r[Math.floor(r.length * 0.95)].toFixed(1)} ms`); await ctx.close(); }
// the error report bar really appears when something breaks, and save safety really works in a browser
{ const ctx = await browser.newContext({ viewport: { width: 412, height: 915 } }); const page = await ctx.newPage();
  try { await page.goto(url); await page.evaluate(() => setTimeout(() => { throw new Error('test boom'); }, 0)); await page.waitForTimeout(200);
    assert.equal(await page.locator('#err').isVisible(), true, 'error bar shows'); assert.match(await page.locator('#err').textContent(), /Something broke/);
    // plant saves before the game's own code runs (the game saves when a page closes, so they can't be planted on a live page)
    const plant = async v => { const pg = await ctx.newPage(); await pg.addInitScript(val => { if (!sessionStorage.planted) { sessionStorage.planted = 1; localStorage.setItem('cardlings-save-v1', val); } }, v); await pg.goto(url); return pg; };
    const p2 = await plant('{not json');
    assert.equal(await p2.evaluate(() => localStorage.getItem('cardlings-save-v1-unreadable')), '{not json', 'unreadable save is kept aside, not destroyed'); await p2.close();
    const fx = readFileSync(path.join(root, 'tools/fixtures/save-v2.json'), 'utf8'); const page3 = await plant(fx);
    assert.equal(await page3.evaluate(() => localStorage.getItem('cardlings-save-v1-prev')), fx, 'backup copy made at start of session');
    assert.equal(await page3.evaluate(() => Object.keys(__test.state.owned).length), 5, 'real save loads in the browser'); console.log('  ok  error report + save safety');
  } catch (err) { fails++; console.log('  FAIL error report + save safety\n       ' + err.message.split('\n')[0]); }
  await ctx.close(); }
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL CHECKS PASSED'); process.exit(fails ? 1 : 0);
