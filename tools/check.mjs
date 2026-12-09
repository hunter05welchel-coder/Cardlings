// npm run check — build, rule tests, browser scenarios on 3 screen sizes. Exits non-zero on any failure.
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import * as SIM from '../src/sim/sim.js';
import { CFG } from '../src/config.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fails = 0;
const test = (name, fn) => { try { fn(); console.log('  ok  ' + name); } catch (e) { fails++; console.log('  FAIL ' + name + '\n       ' + e.message); } };
const run = (s, secs, input = { mx: 0, mz: 0 }) => { for (let i = 0; i < secs * 60; i++) SIM.update(s, 1 / 60, { ...input }); };
const lone = (s, over) => { const c = s.creatures[0]; s.creatures.length = 1; s.trees.length = 0; s.bushes.length = 0; Object.assign(c, { x: 4, z: 0, trust: 0, state: 'wander', timer: 99, moving: false }, over); s.player.x = 0; s.player.z = 0; return c; };

console.log('Rule tests');
test('a seed always makes the same creature', () => assert.deepEqual(SIM.makeTraits(777), SIM.makeTraits(777)));
test('different seeds give different creatures', () => { const set = new Set(); for (let i = 1; i < 60; i++) { const t = SIM.makeTraits(i * 7919); set.add(t.species + t.hue.toFixed(3) + t.size + t.name); } assert.ok(set.size > 55); });
test('full chain: berry -> walks over -> eats -> trust -> ready -> card catch -> card remembers', () => {
  const s = SIM.newGame(42); const c = lone(s, { personality: 'bold' }); s.berries = 5; const ev = [];
  const drain = () => { ev.push(...s.events.map(e => e.type)); s.events.length = 0; };
  assert.equal(SIM.tapCard(s, 'CARD-A').result, 'blank', 'no trust yet, card stays blank');
  assert.equal(SIM.throwBerry(s), true); assert.equal(s.drops.length, 1); assert.equal(s.berries, 4);
  run(s, 0.2); assert.equal(c.state, 'toBerry'); run(s, 3); drain();
  assert.ok(ev.includes('eatStart') && ev.includes('ate'), 'ate the berry'); assert.ok(c.trust > 0.5 && c.trust < 1);
  SIM.throwBerry(s); run(s, 4); drain(); assert.equal(c.trust, 1); assert.ok(ev.includes('ready'));
  const r = SIM.tapCard(s, 'CARD-A'); assert.equal(r.result, 'caught'); assert.equal(s.creatures.length, 0);
  assert.equal(s.cards['CARD-A'].seed, c.seed); assert.equal(s.cards['CARD-A'].name, c.name);
  assert.equal(SIM.tapCard(s, 'CARD-A').result, 'follow', 'tapping it again brings the creature out'); assert.equal(Object.keys(s.cards).length, 1);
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
test('save keeps cards and berries', () => { const s = SIM.newGame(9); lone(s, { trust: 1, x: 2 }); SIM.tapCard(s, 'X1'); s.berries = 7;
  const s2 = SIM.newGame(10, JSON.parse(JSON.stringify(SIM.saveData(s)))); assert.equal(s2.berries, 7); assert.equal(s2.cards.X1.cardId, 'X1'); });
test('player cannot leave the world or walk through trees', () => { const s = SIM.newGame(11); s.creatures.length = 0; run(s, 20, { mx: 1, mz: 0 }); assert.ok(s.player.x <= CFG.world.size / 2 - 1 + 1e-6);
  for (const t of s.trees) assert.ok(Math.hypot(s.player.x - t.x, s.player.z - t.z) >= CFG.player.radius + t.r * 0.55 - 1e-6); });

const grant = (s, n) => { for (let i = 0; i < n; i++) { const t = SIM.makeTraits(500 + i * 91), id = 'G' + i; s.cards[id] = { ...t, cardId: id, level: 1, caughtAt: i, where: 'card' }; } };
test('held card in the wild: tap -> follows you, tap again -> back on card', () => {
  const s = SIM.newGame(21); s.creatures.length = 0; s.trees.length = 0; grant(s, 1);
  assert.equal(SIM.tapCard(s, 'G0').result, 'follow'); assert.equal(s.cards.G0.where, 'follow'); assert.equal(SIM.countOut(s, 'follow'), 1);
  run(s, 5, { mx: 1, mz: 0 }); const e = s.out[0]; assert.ok(s.player.x > 20); assert.ok(Math.hypot(e.x - s.player.x, e.z - s.player.z) < 3, 'follower kept up');
  assert.equal(SIM.tapCard(s, 'G0').result, 'in'); assert.equal(s.out.length, 0); assert.equal(s.cards.G0.where, 'card');
});
test('only 3 can follow at once', () => { const s = SIM.newGame(22); grant(s, 4); for (let i = 0; i < 3; i++) assert.equal(SIM.tapCard(s, 'G' + i).result, 'follow'); assert.equal(SIM.tapCard(s, 'G3').result, 'full'); assert.equal(s.cards.G3.where, 'card'); });
test('pen: tap in, tap out, follower moves into pen, pen creature can come follow, pen has a limit', () => {
  const s = SIM.newGame(23); grant(s, 8); SIM.tapCard(s, 'G0'); SIM.setView(s, 'pen');
  assert.equal(SIM.tapCard(s, 'G0').result, 'pen', 'follower goes into the pen'); assert.equal(SIM.countOut(s, 'follow'), 0);
  assert.equal(SIM.tapCard(s, 'G1').result, 'pen'); assert.equal(SIM.tapCard(s, 'G1').result, 'in'); assert.equal(s.cards.G1.where, 'card');
  assert.equal(SIM.tapCard(s, 'NEW').result, 'blank', 'blank card cannot catch in the pen');
  for (let i = 1; i < 6; i++) assert.equal(SIM.tapCard(s, 'G' + i).result, 'pen'); assert.equal(SIM.tapCard(s, 'G6').result, 'full');
  SIM.setView(s, 'world'); assert.equal(SIM.tapCard(s, 'G0').result, 'follow'); assert.equal(SIM.countOut(s, 'pen'), 5); assert.equal(s.out.filter(e => e.cardId === 'G0').length, 1);
});
test('pen life: 6 creatures for 3 minutes stay inside, never break, and actually interact', () => {
  const s = SIM.newGame(24); grant(s, 6); SIM.setView(s, 'pen'); for (let i = 0; i < 6; i++) SIM.tapCard(s, 'G' + i); const seen = new Set(), states = new Set();
  for (let i = 0; i < 180 * 60; i++) { SIM.update(s, 1 / 60, { mx: 0, mz: 0 }); for (const e of s.events) seen.add(e.type); s.events.length = 0;
    for (const e of s.out) { states.add(e.state); if (!(Math.hypot(e.x, e.z) <= CFG.pen.radius)) throw new Error('left the pen or NaN: ' + e.x + ',' + e.z); } }
  assert.ok(seen.has('greet'), 'a visit happened'); assert.ok(states.has('nap') && states.has('walk'), 'napped and walked');
  if (s.out.some(e => e.personality === 'bold')) assert.ok(seen.has('tag') || states.has('chase'), 'a chase happened');
});
test('the wild is frozen while you are in the pen', () => { const s = SIM.newGame(25); const before = JSON.stringify(s.creatures.map(c => [c.x, c.z, c.trust])); SIM.setView(s, 'pen'); run(s, 20); assert.equal(JSON.stringify(s.creatures.map(c => [c.x, c.z, c.trust])), before); });
test('petting wakes a napper and shows a heart', () => { const s = SIM.newGame(26); grant(s, 1); SIM.setView(s, 'pen'); SIM.tapCard(s, 'G0'); const e = s.out[0]; e.state = 'nap'; e.timer = 9; e.emote = 'z';
  assert.equal(SIM.pet(s, 'G0'), true); assert.equal(e.state, 'idle'); assert.equal(e.emote, 'heart'); run(s, 2); assert.equal(e.emote, null); });
test('save remembers who is following and who is in the pen', () => { const s = SIM.newGame(27); grant(s, 3); SIM.tapCard(s, 'G0'); SIM.setView(s, 'pen'); SIM.tapCard(s, 'G1');
  const s2 = SIM.newGame(28, JSON.parse(JSON.stringify(SIM.saveData(s)))); assert.equal(SIM.countOut(s2, 'follow'), 1); assert.equal(SIM.countOut(s2, 'pen'), 1); assert.equal(s2.cards.G2.where, 'card'); });

console.log('Build'); execSync('npx vite build', { cwd: root, stdio: 'pipe' });

console.log('Browser scenarios');
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const url = pathToFileURL(path.join(root, 'dist/index.html')).href;
for (const vp of [{ n: 'chromebook', w: 1366, h: 768 }, { n: 'phone-app', w: 590, h: 262, t: true }, { n: 'phone-portrait', w: 412, h: 915, t: true }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, hasTouch: !!vp.t, isMobile: !!vp.t });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const txt = async () => JSON.parse(await page.evaluate(() => render_game_to_text()));
  const press = async sel => vp.t ? page.locator(sel).tap({ force: true }) : page.locator(sel).click({ force: true });
  try {
    await page.goto(url + '?test'); await page.evaluate(() => advanceTime(100));
    await page.screenshot({ path: `${root}/shots/${vp.n}-1-start.png` });
    const fits = await page.evaluate(() => { const r = document.getElementById('btnPlay').getBoundingClientRect(); return r.bottom <= innerHeight && r.top >= 0; });
    assert.ok(fits, 'Play button is on screen');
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
    await page.evaluate(() => advanceTime(1700)); await page.screenshot({ path: `${root}/shots/${vp.n}-2-feeding.png` });
    await page.evaluate(() => advanceTime(1500)); await press('#btnBerry'); await page.evaluate(() => advanceTime(3500));
    const e = await txt(); assert.equal(e.ready, 1, 'creature is ready after two berries'); assert.ok(/Tap a card/.test(e.toast || ''), 'ready message shows');
    await page.evaluate(() => advanceTime(600)); await page.screenshot({ path: `${root}/shots/${vp.n}-3-ready.png` });
    const wild = e.wild; await press('#btnCard'); await page.evaluate(() => advanceTime(200));
    const f = await txt(); assert.equal(f.cards, 1, 'card caught it'); assert.equal(f.wild, wild - 1); assert.ok(/Caught/.test(f.toast || ''));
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
    await page.evaluate(() => { __test.grant(5); const id = Object.keys(__test.state.cards).find(k => __test.state.cards[k].where === 'follow'); __test.tapCard(id); for (let i = 0; i < 5; i++) __test.tapCard('grant-' + i); });
    await page.evaluate(() => advanceTime(9000)); g = await txt(); assert.equal(g.inPen, 6); assert.equal(g.following, 0);
    // pet one by really touching it on screen
    const spot = await page.evaluate(() => { const s = __test.state, e = s.out[0]; e.state = 'nap'; e.timer = 30; e.emote = 'z'; advanceTime(16);
      for (let y = 40; y < innerHeight - 20; y += 6) for (let x = 10; x < innerWidth - 10; x += 6) if (__test.pick(x, y) === e.cardId && document.elementFromPoint(x, y)?.id === 'c') return { x, y, id: e.cardId }; return null; });
    assert.ok(spot, 'found the creature on screen'); await page.screenshot({ path: `${root}/shots/${vp.n}-7-pen.png` });
    if (vp.t) await page.touchscreen.tap(spot.x, spot.y); else await page.mouse.click(spot.x, spot.y);
    await page.evaluate(() => advanceTime(100));
    const petted = await page.evaluate(id => { const e = __test.state.out.find(x => x.cardId === id); return { st: e.state, em: e.emote }; }, spot.id);
    assert.equal(petted.em, 'heart', 'touching a creature pets it'); assert.notEqual(petted.st, 'nap');
    await page.screenshot({ path: `${root}/shots/${vp.n}-8-pet.png` });
    await press('#btnPen'); await page.evaluate(() => advanceTime(50)); g = await txt(); assert.equal(g.view, 'world'); assert.equal(await page.locator('#btnBerry').isVisible(), true);
    if (errors.length) throw new Error('console: ' + errors.join(' | '));
    console.log('  ok  ' + vp.n);
  } catch (err) { fails++; console.log('  FAIL ' + vp.n + '\n       ' + err.message.split('\n')[0]); await page.screenshot({ path: `${root}/shots/${vp.n}-FAIL.png` }).catch(() => {}); }
  await ctx.close();
}
// frame time sample (software rendering here, so this is a floor check, not real phone speed)
{ const ctx = await browser.newContext({ viewport: { width: 412, height: 915 } }); const page = await ctx.newPage(); await page.goto(url); await page.locator('#btnPlay').click();
  const r = await page.evaluate(() => new Promise(res => { const ts = []; let l = performance.now(); const f = n => { ts.push(n - l); l = n; ts.length < 180 ? requestAnimationFrame(f) : res(ts); }; requestAnimationFrame(f); }));
  r.sort((x, y) => x - y); console.log(`  frame time (software GPU): avg ${(r.reduce((x, y) => x + y) / r.length).toFixed(1)} ms, p95 ${r[Math.floor(r.length * 0.95)].toFixed(1)} ms`); await ctx.close(); }
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL CHECKS PASSED'); process.exit(fails ? 1 : 0);
